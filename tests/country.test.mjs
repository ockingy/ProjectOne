// Who can buy Pro: the licence Worker's billing-country check on Paddle webhooks (worker/src/index.js countryGate).
// Runs the real Worker against an in-memory SQLite copy of worker/schema.sql and a fake Paddle API.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';

// Cloudflare-only API the webhook signature check uses
crypto.subtle.timingSafeEqual ??= (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const worker = (await import('../worker/src/index.js')).default;
const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
const SECRET = 'pdl_ntfset_test';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({results: db.prepare(sql).all(...args)}),
    run: async () => { const r = db.prepare(sql).run(...args); return {meta: {changes: Number(r.changes)}}; }
  });
  return {prepare: sql => stmt(sql), raw: db};
}

let env, calls, mails, countries;
beforeEach(() => {
  const DB = d1();
  DB.raw.exec("INSERT INTO accounts (id, email, created) VALUES ('acc_1', 'sailor@example.com', 0)");
  env = {DB, PADDLE_API: 'https://sandbox-api.paddle.com', PADDLE_API_KEY: 'k', PADDLE_WEBHOOK_SECRET: SECRET, RESEND_API_KEY: 'r',
    ALLOWED_COUNTRIES: 'GB,JE,GG,IM,IE,FR'};
  calls = []; mails = []; countries = {add_gb: 'GB', add_ie: 'IE', add_us: 'US', add_je: 'JE'};
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.startsWith('https://api.resend.com')) { mails.push(body); return new Response('{}'); }
    const path = url.replace(env.PADDLE_API, '');
    calls.push([init.method, path, body]);
    const m = path.match(/^\/customers\/[^/]+\/addresses\/([^/]+)$/);
    if (m) return new Response(JSON.stringify({data: {id: m[1], country_code: countries[m[1]]}}));
    return new Response(JSON.stringify({data: {}}));
  };
});

async function hook(event_type, data) {
  const raw = JSON.stringify({event_type, occurred_at: new Date().toISOString(), data});
  const ts = Math.floor(Date.now() / 1000);
  const h1 = createHmac('sha256', SECRET).update(ts + ':' + raw).digest('hex');
  return worker.fetch(new Request('https://api.sailhack.com/webhook/paddle', {method: 'POST', body: raw,
    headers: {'paddle-signature': `ts=${ts};h1=${h1}`}}), env);
}
const sub = (address_id, status = 'trialing') => ({id: 'sub_1', status, customer_id: 'ctm_1', address_id,
  custom_data: {account_id: 'acc_1'}, current_billing_period: {ends_at: new Date(Date.now() + 7 * 864e5).toISOString()},
  items: [{price: {billing_cycle: {interval: 'year'}}}]});
const subRow = () => env.DB.raw.prepare('SELECT status FROM subs WHERE id = ?').get('sub_1');

test('a UK buyer gets Pro and nothing is cancelled', async () => {
  assert.equal((await hook('subscription.created', sub('add_gb'))).status, 200);
  assert.equal(subRow().status, 'trialing');
  assert.equal(calls.filter(c => c[0] === 'POST').length, 0);
});

test('Ireland, Jersey and an allowed EU country are all fine', async () => {
  for (const a of ['add_ie', 'add_je']) { await hook('subscription.created', sub(a)); assert.equal(subRow().status, 'trialing'); }
  countries.add_fr = 'FR'; await hook('subscription.created', sub('add_fr')); assert.equal(subRow().status, 'trialing');
});

test('a US buyer is cancelled at once, never gets Pro, and is emailed once', async () => {
  await hook('subscription.created', sub('add_us'));
  assert.equal(subRow().status, 'ended');
  assert.deepEqual(calls.find(c => c[0] === 'POST'), ['POST', '/subscriptions/sub_1/cancel', {effective_from: 'immediately'}]);
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /billing address in US has been cancelled/);
  // Paddle then sends the cancellation and a later update: no second cancel or email, still no Pro
  await hook('subscription.canceled', sub('add_us', 'canceled'));
  await hook('subscription.updated', sub('add_us', 'canceled'));
  assert.equal(subRow().status, 'ended');
  assert.equal(calls.filter(c => c[1].endsWith('/cancel')).length, 1);
  assert.equal(mails.length, 1);
  const log = env.DB.raw.prepare('SELECT country, action, account_id FROM country_blocks').all();
  assert.deepEqual(log.map(r => ({...r})), [{country: 'US', action: 'cancelled', account_id: 'acc_1'}]);
});

test('a paid order from outside is refunded in full; a free trial start is not', async () => {
  const tx = (total, id) => ({id, status: 'completed', customer_id: 'ctm_1', address_id: 'add_us', custom_data: {account_id: 'acc_1'},
    details: {totals: {grand_total: total}}});
  await hook('transaction.completed', tx('0', 'txn_trial'));
  assert.equal(calls.filter(c => c[1] === '/adjustments').length, 0);
  await hook('transaction.completed', tx('2199', 'txn_paid'));
  const refunds = calls.filter(c => c[1] === '/adjustments');
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0][2].type, 'full');
  assert.equal(refunds[0][2].transaction_id, 'txn_paid');
  await hook('transaction.completed', tx('2199', 'txn_paid'));   // Paddle resends: refund only once
  assert.equal(calls.filter(c => c[1] === '/adjustments').length, 1);
});

test('the address country is looked up once and cached', async () => {
  await hook('subscription.created', sub('add_gb'));
  await hook('subscription.updated', sub('add_gb', 'active'));
  assert.equal(calls.filter(c => c[1].includes('/addresses/')).length, 1);
});

test('a Paddle error answers 500 so Paddle retries', async () => {
  globalThis.fetch = async () => new Response('boom', {status: 503});
  assert.equal((await hook('subscription.created', sub('add_us'))).status, 500);
});

test('checkout config sends the allowed list; the default is the UK, Crown Dependencies and EU 27', async () => {
  const cfg = async e => (await worker.fetch(new Request('https://api.sailhack.com/checkout/config'), e)).json();
  assert.deepEqual((await cfg(env)).countries, ['GB', 'JE', 'GG', 'IM', 'IE', 'FR']);
  const def = (await cfg({...env, ALLOWED_COUNTRIES: undefined})).countries;
  assert.equal(def.length, 31);
  for (const c of ['GB', 'JE', 'GG', 'IM', 'IE', 'DE', 'ES']) assert.ok(def.includes(c), c);
  for (const c of ['US', 'AU', 'CH', 'NO']) assert.ok(!def.includes(c), c);
});
