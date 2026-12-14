/* SailHack licence Worker (api.sailhack.com)
   DRAFT for the paywall plan: not deployed, not wired into the app yet.

   Routes
     POST /signup, /confirm, /signin, /reset/start, /reset/finish, /password, /signout, /account/delete, /devices
                                                            -> email + password accounts (see auth.js); required to use the app
     POST /promo           {code}                           -> what the code gives, for the upgrade sheet
     POST /checkout        {session, plan:'year'|'month', code?} -> {url}  Paddle checkout for the signed-in account
     GET  /checkout/config                                  -> {token, sandbox, countries}  Paddle.js client token and allowed billing countries for checkout.html
     POST /plan            {session}                        -> what the account has: plan, source, dates, trial left
     POST /billing         {session}                        -> {url}  Paddle customer portal (manage, change card, cancel)
     POST /webhook/paddle  Paddle Billing webhook (signed)  -> 200
     POST /admin/codes     {session, action:'list'|'make'|'off', code?} -> one-time tester codes (ADMIN_EMAILS only)
     POST /licence         {session, device}                -> {token} refresh (called by the app at each launch when online)
     POST /trial           (retired: the 7-day trial now starts at checkout, card first; old no-card trials still count)
     POST /redeem          {code, session}                  -> {session, token}  free (comp) codes, no payment, signed-in only
     (The old passwordless /login and /verify are gone: every account signs in with a password.)
     GET  /data/stream/index.json                           -> which venues have tide files (public)
     GET  /data/stream/<venue>/latest.json                  -> 7 days of tidal stream + HW (Pro: Authorization: Bearer <licence token>)
     GET  /data/adm/<venue>/latest.json                     -> ADMIRALTY tide times and stream stations, today and tomorrow (Pro)
     GET  /data/coast/index.json, /data/coast/<i>_<j>.json   -> free UK and Ireland coast map squares (.github/workflows/coast.yml)
     GET  /data/bathymetry/<venue>/latest.json, /data/bathymetry/<venue>/<64 hex>/(manifest.json|elevation.i16.gz|contours.json.gz)
                                                            -> free experimental EMODnet seabed preview (.github/workflows/seabed-release.yml)

   Bindings: DB (D1), DATA (R2 bucket sailhack-data, filled daily by .github/workflows/stream.yml),
     LIMIT_AUTH and LIMIT_EMAIL (Workers rate limiting, per IP address: see wrangler.toml)
   Secrets (wrangler secret put ...): PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, SIGNING_JWK (ECDSA P-256 private JWK), RESEND_API_KEY,
     ADMIN_EMAILS (comma-separated emails that may make tester codes; a secret because the repo is public)
   Vars (wrangler.toml): PADDLE_API, PADDLE_CLIENT_TOKEN, PRICE_YEAR, PRICE_MONTH, PRICE_MONTH_TRIAL, APP_URL, GRACE_DAYS, MAX_DEVICES, TRIAL_DAYS, PBKDF2_ITER, ALLOWED_COUNTRIES
*/

import {makeAuth, SESSION_DAYS} from './auth.js';
import {isOverturePath, overtureResponse} from './overture.js';

const DAY = 86400000;
const json = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {'content-type': 'application/json', ...cors}});
const cors = {'access-control-allow-origin': 'https://sailhack.com', 'access-control-allow-headers': 'content-type, authorization'};
const iso = t => new Date(t).toISOString().slice(0, 10);
const rid = (p, n = 10) => p + [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const normEmail = e => String(e || '').trim().toLowerCase();

async function sendMail(env, to, subject, text) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: {authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json'},
    body: JSON.stringify({from: 'SailHack <hello@sailhack.com>', to, subject, text})
  });
  if (!r.ok) console.error('email', r.status, await r.text());
}
let authApi;
const auth = () => authApi || (authApi = makeAuth({json, cors, accountFor, addDevice, tokenFor, normEmail, rid, sendMail, beforeRemove: cancelSubs}));

/* Per-IP rate limits, so one person or bot can't flood strangers with code emails, guess passwords across many
   accounts, or keep a sailor locked out. Per-account limits (3 live codes, 10 wrong passwords) still apply on top. */
const EMAIL_PATHS = new Set(['/signup', '/reset/start']);
const AUTH_PATHS = new Set(['/signin', '/confirm', '/reset/finish', '/password', '/account/delete', '/promo', '/redeem', '/admin/codes', '/trial', '/devices']);
async function limited(req, env, pathname) {
  const lim = EMAIL_PATHS.has(pathname) ? env.LIMIT_EMAIL : AUTH_PATHS.has(pathname) ? env.LIMIT_AUTH : null;
  if (!lim) return false;
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  try { return !(await lim.limit({key: ip})).success; } catch (e) { console.error('ratelimit', e.message); return false; }
}

export default {
  async fetch(req, env) {
    const {pathname} = new URL(req.url);
    try {
      if(isOverturePath(pathname))return await overtureResponse(req,env,pathname);
      if (req.method === 'OPTIONS') return new Response(null, {headers: {...cors, 'access-control-allow-methods': 'GET,POST'}});
      if (req.method === 'POST' && await limited(req, env, pathname)) return json({error: 'slow down'}, 429);
      if (req.method === 'POST' && pathname === '/signup') return auth().signup(req, env);
      if (req.method === 'POST' && pathname === '/confirm') return auth().confirm(req, env);
      if (req.method === 'POST' && pathname === '/signin') return auth().signin(req, env);
      if (req.method === 'POST' && pathname === '/reset/start') return auth().resetStart(req, env);
      if (req.method === 'POST' && pathname === '/reset/finish') return auth().resetFinish(req, env);
      if (req.method === 'POST' && pathname === '/password') return auth().password(req, env);
      if (req.method === 'POST' && pathname === '/signout') return auth().signout(req, env);
      if (req.method === 'POST' && pathname === '/account/delete') return auth().remove(req, env);
      if (req.method === 'POST' && pathname === '/devices') return auth().devices(req, env);
      if (req.method === 'POST' && pathname === '/promo') return promoInfo(req, env);
      if (req.method === 'POST' && pathname === '/checkout') return checkout(req, env);
      if (req.method === 'GET' && pathname === '/checkout/config') return json({token: env.PADDLE_CLIENT_TOKEN || '', sandbox: /sandbox/.test(env.PADDLE_API), countries: allowedCountries(env)});
      if (req.method === 'POST' && pathname === '/plan') return planInfo(req, env);
      if (req.method === 'POST' && pathname === '/billing') return billing(req, env);
      if (req.method === 'POST' && pathname === '/admin/codes') return adminCodes(req, env);
      if (req.method === 'POST' && pathname === '/webhook/paddle') return await paddleWebhook(req, env);   // await, so a Paddle API error is caught below and answers 500 (Paddle retries)
      if (req.method === 'POST' && pathname === '/licence') return licence(req, env);
      if (req.method === 'POST' && pathname === '/trial') return json({error: 'gone', why: 'the free trial is now taken at checkout'}, 410);
      if (req.method === 'POST' && pathname === '/redeem') return redeem(req, env);
      if (req.method === 'GET' && pathname.startsWith('/data/')) return data(req, env, pathname.slice(6));
      return json({error: 'not found'}, 404);
    } catch (e) {
      console.error(e);
      return json({error: 'server'}, 500);
    }
  }
};

/* ---------- accounts ---------- */
async function accountFor(env, email) {
  email = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('bad email');
  let a = await env.DB.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
  if (!a) {
    a = {id: rid('acc_'), email, created: Date.now()};
    await env.DB.prepare('INSERT INTO accounts (id, email, created) VALUES (?, ?, ?)').bind(a.id, a.email, a.created).run();
  }
  return a;
}

/* ---------- promo codes ----------
   One table (promos) holds every code, so there is one place to manage them:
     kind 'discount' -> a Paddle discount (e.g. 20% or 50% off the first year, 50% off the first month)
     kind 'trial'    -> kept for old codes; every first subscription now gets the 7-day trial anyway
     kind 'comp'     -> free Pro for testers and friends, no payment; lasts until you revoke it */
async function findPromo(env, code) {
  const p = await env.DB.prepare('SELECT * FROM promos WHERE code = ?').bind(String(code || '').trim().toUpperCase()).first();
  if (!p || !p.active || (p.expires && p.expires < Date.now()) || (p.max_uses && p.uses >= p.max_uses)) return null;
  return p;
}
const usePromo = (env, p) => env.DB.prepare('UPDATE promos SET uses = uses + 1 WHERE code = ?').bind(p.code).run();

async function promoInfo(req, env) {
  const p = await findPromo(env, (await req.json()).code);
  return p ? json({kind: p.kind, plan: p.plan, label: p.label}) : json({error: 'code'}, 404);
}

/* Free (comp) codes: grant Pro with no payment. Signed-in accounts only: the account's email and password were
   proven first, so a code can't be used to get into (or pre-claim) an email the person doesn't own. */
async function redeem(req, env) {
  const {code, session: sess} = await req.json();
  const accId = await auth().sessionAcc(env, sess);
  if (!accId) return json({error: 'signed out'}, 401);
  const p = await findPromo(env, code);
  if (!p || p.kind !== 'comp') return json({error: 'code'}, 404);
  if (!await env.DB.prepare('SELECT 1 FROM grants WHERE account_id = ? AND promo = ?').bind(accId, p.code).first()) {
    await env.DB.prepare('INSERT INTO grants (account_id, promo, until, created) VALUES (?, ?, ?, ?)')
      .bind(accId, p.code, p.grant_days ? Date.now() + p.grant_days * DAY : null, Date.now()).run();
    await usePromo(env, p);
  }
  return json({session: sess, token: await tokenFor(env, accId)});
}

/* ---------- checkout: a Paddle transaction for the signed-in account ----------
   The app sends the sailor to tx.checkout.url, which is Paddle's "default payment link" (checkout.html on
   sailhack.com, where Paddle.js opens the payment form). Paddle then sends subscription.* webhooks with our
   account id in custom_data, and the app picks up Pro on its next /licence refresh. */
async function checkout(req, env) {
  const {session, plan, code} = await req.json();
  const accId = await auth().sessionAcc(env, session);
  if (!accId) return json({error: 'signed out'}, 401);
  if (plan !== 'year' && plan !== 'month') return json({error: 'plan'}, 400);
  if (await env.DB.prepare("SELECT 1 FROM subs WHERE account_id = ? AND status != 'ended' AND paid_until > ?").bind(accId, Date.now()).first())
    return json({error: 'active'}, 409);                     // already subscribed: manage it in the Paddle portal instead
  const promo = code ? await findPromo(env, code) : null;
  if (code && (!promo || promo.kind === 'comp' || (promo.plan && promo.plan !== plan))) return json({error: 'code'}, 400);
  // 7 days free, card first: a first subscription uses the trial price for its plan (Paddle takes the card,
  // charges nothing today, and the first payment is after the trial unless they cancel). One trial per account.
  const trialOk = await canTrial(env, accId);
  let price = plan === 'month' ? env.PRICE_MONTH : env.PRICE_YEAR;
  const trialPrice = plan === 'month' ? env.PRICE_MONTH_TRIAL : env.PRICE_YEAR_TRIAL;
  if (trialOk && env.PRICE_MONTH_TRIAL && env.PRICE_YEAR_TRIAL) price = trialPrice;   // both set, so the app and checkout agree
  const tx = await paddle(env, 'POST', '/transactions', {
    items: [{price_id: price, quantity: 1}],
    customer_id: await paddleCustomer(env, accId),
    ...(promo && promo.kind === 'discount' ? {discount_id: promo.paddle_discount_id} : {}),
    custom_data: {account_id: accId, promo: promo ? promo.code : null}
  });
  return json({url: tx.data.checkout && tx.data.checkout.url});
}

/* A first subscription gets the free trial; any earlier subscription (even a cancelled trial) uses it up. */
const canTrial = async (env, accId) => !await env.DB.prepare('SELECT 1 FROM subs WHERE account_id = ?').bind(accId).first();

/* The account's Paddle customer, made on first checkout (so the email is filled in and receipts go to it). */
async function paddleCustomer(env, accId) {
  const have = await env.DB.prepare('SELECT customer_id FROM paddle_customers WHERE account_id = ?').bind(accId).first();
  if (have) return have.customer_id;
  const acc = await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(accId).first();
  let id;
  const found = await paddle(env, 'GET', '/customers?email=' + encodeURIComponent(acc.email));
  if (found.data && found.data.length) id = found.data[0].id;
  else id = (await paddle(env, 'POST', '/customers', {email: acc.email, custom_data: {account_id: accId}})).data.id;
  await env.DB.prepare('INSERT OR REPLACE INTO paddle_customers (account_id, customer_id) VALUES (?, ?)').bind(accId, id).run();
  return id;
}

/* ---------- what the account has, for the upgrade sheet and SETTINGS ---------- */
async function planInfo(req, env) {
  const accId = await auth().sessionAcc(env, (await req.json()).session);
  if (!accId) return json({error: 'signed out'}, 401);
  const now = Date.now();
  const sub = await env.DB.prepare("SELECT s.*, p.interval, p.renews FROM subs s LEFT JOIN paddle_subs p ON p.sub_id = s.id WHERE s.account_id = ? AND s.status != 'ended' ORDER BY s.paid_until DESC LIMIT 1").bind(accId).first();
  const tr = await env.DB.prepare('SELECT started FROM trials WHERE account_id = ?').bind(accId).first();
  const grant = await env.DB.prepare("SELECT g.until, p.label FROM grants g JOIN promos p ON p.code = g.promo WHERE g.account_id = ? AND g.revoked = 0 AND p.active = 1 ORDER BY g.until IS NULL DESC, g.until DESC LIMIT 1").bind(accId).first();
  const trialEnd = tr ? tr.started + (+env.TRIAL_DAYS || 7) * DAY : 0;
  const cust = await env.DB.prepare('SELECT 1 FROM paddle_customers WHERE account_id = ?').bind(accId).first();
  return json({
    sub: sub ? {status: sub.status, until: iso(sub.paid_until), interval: sub.interval || null, renews: !!sub.renews} : null,
    comp: grant ? {until: grant.until ? iso(grant.until) : null, label: grant.label} : null,
    trial: tr ? {ends: iso(trialEnd), active: trialEnd > now} : null,
    canTrial: !!(env.PRICE_MONTH_TRIAL && env.PRICE_YEAR_TRIAL) && await canTrial(env, accId),
    manage: !!cust,
    admin: await isAdmin(env, accId),
    trialDays: +env.TRIAL_DAYS || 7
  });
}

/* ---------- tester codes: free Pro that never ends, each usable by one account ----------
   Made from SETTINGS by an admin account (ADMIN_EMAILS), so codes never appear in the public repo or its logs. */
async function isAdmin(env, accId) {
  const list = String(env.ADMIN_EMAILS || '').split(',').map(normEmail).filter(Boolean);
  if (!list.length) return false;
  // Only an account whose email was confirmed with a code and that has a password counts.
  const a = await env.DB.prepare('SELECT a.email FROM accounts a JOIN passwords p ON p.account_id = a.id WHERE a.id = ? AND p.verified = 1').bind(accId).first();
  return !!a && list.includes(a.email);
}
async function adminCodes(req, env) {
  const {session, action, code, label} = await req.json();
  const accId = await auth().sessionAcc(env, session);
  if (!accId || !await isAdmin(env, accId)) return json({error: 'forbidden'}, 403);
  if (action === 'make') {
    const c = 'TEST-' + rid('', 4).toUpperCase() + '-' + rid('', 4).toUpperCase();
    await env.DB.prepare("INSERT INTO promos (code, kind, label, max_uses) VALUES (?, 'comp', ?, 1)")
      .bind(c, String(label || 'SailHack Pro tester').slice(0, 60)).run();
  } else if (action === 'off' && code) {
    // turns the code off and ends free Pro for whoever used it (their token lapses at its expiry, within a year;
    // sooner when the phone next refreshes online)
    await env.DB.prepare("UPDATE promos SET active = 0 WHERE code = ? AND kind = 'comp'").bind(String(code).toUpperCase()).run();
  }
  const rows = (await env.DB.prepare(
    `SELECT p.code, p.label, p.uses, p.max_uses, p.active, a.email AS used_by, g.created AS used_at
       FROM promos p LEFT JOIN grants g ON g.promo = p.code LEFT JOIN accounts a ON a.id = g.account_id
      WHERE p.kind = 'comp' ORDER BY p.rowid DESC LIMIT 100`).all()).results;
  return json({codes: rows});
}

/* ---------- Paddle customer portal: manage, update card, cancel ---------- */
async function billing(req, env) {
  const accId = await auth().sessionAcc(env, (await req.json()).session);
  if (!accId) return json({error: 'signed out'}, 401);
  const c = await env.DB.prepare('SELECT customer_id FROM paddle_customers WHERE account_id = ?').bind(accId).first();
  if (!c) return json({error: 'none'}, 404);
  const subs = (await env.DB.prepare("SELECT id FROM subs WHERE account_id = ? AND status != 'ended'").bind(accId).all()).results.map(r => r.id);
  const r = await paddle(env, 'POST', '/customers/' + c.customer_id + '/portal-sessions', subs.length ? {subscription_ids: subs} : {});
  return json({url: r.data.urls.general.overview});
}

/* Deleting an account stops its Paddle subscriptions at the end of the paid period, so no further charges.
   Throws if any can't be cancelled: auth.js then keeps the account and tells the sailor to try again. */
async function cancelSubs(env, accId) {
  const subs = (await env.DB.prepare("SELECT id FROM subs WHERE account_id = ? AND status != 'ended'").bind(accId).all()).results;
  if (subs.length && !env.PADDLE_API_KEY) throw new Error('no PADDLE_API_KEY');
  for (const {id} of subs) {
    try { await paddle(env, 'POST', '/subscriptions/' + id + '/cancel', {effective_from: 'next_billing_period'}); }
    catch (e) {
      if (/subscription_locked_pending_changes|subscription_is_canceled|already/.test(e.message)) continue;   // already stopping
      throw e;
    }
  }
  await env.DB.prepare('DELETE FROM paddle_customers WHERE account_id = ?').bind(accId).run();
  await env.DB.prepare('DELETE FROM paddle_subs WHERE account_id = ?').bind(accId).run();
  await env.DB.prepare('DELETE FROM country_blocks WHERE account_id = ?').bind(accId).run();
}

async function paddle(env, method, path, body) {
  const r = await fetch(env.PADDLE_API + path, {
    method, headers: {authorization: 'Bearer ' + env.PADDLE_API_KEY, 'content-type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error('paddle ' + r.status + ' ' + await r.text());
  return r.json();
}

/* ---------- Paddle webhook: verify signature, store the paid-through date ----------
   Events can arrive out of order or twice, so a row only changes for a newer occurred_at. */
async function paddleWebhook(req, env) {
  const raw = await req.text();
  const why = await paddleSigWhy(req.headers.get('paddle-signature'), raw, env.PADDLE_WEBHOOK_SECRET);
  if (why) {
    // Only the reason (noheader, skew, mismatch...), never anything about the secret, in the log or the reply.
    console.log('paddle sig fail', why);
    return json({error: 'sig'}, 401);
  }
  const ev = JSON.parse(raw), d = ev.data || {}, at = Date.parse(ev.occurred_at) || Date.now();
  // Our account id rides in custom_data; if Paddle didn't copy it onto this object, fall back to the
  // Paddle customer we made for the account at checkout.
  let acc = d.custom_data && d.custom_data.account_id;
  if (!acc && d.customer_id) {
    const c = await env.DB.prepare('SELECT account_id FROM paddle_customers WHERE customer_id = ?').bind(d.customer_id).first();
    acc = c && c.account_id;
  }
  console.log('paddle', ev.event_type, d.id, d.status || '', acc ? 'account found' : 'no account');
  const isSub = ev.event_type && ev.event_type.startsWith('subscription.');
  // Who can buy Pro: the billing country must be in ALLOWED_COUNTRIES (see countryGate below).
  const blocked = (isSub || ev.event_type === 'transaction.completed') ? await countryGate(env, ev.event_type, d, acc) : null;
  if (isSub && acc) {
    if (!await env.DB.prepare('SELECT 1 FROM accounts WHERE id = ?').bind(acc).first()) return json({ok: true});   // deleted account
    const paid = d.current_billing_period ? Date.parse(d.current_billing_period.ends_at) : Date.now();
    const active = !blocked && ['active', 'trialing', 'past_due'].includes(d.status);
    const renews = active && !(d.scheduled_change && d.scheduled_change.action === 'cancel') ? 1 : 0;
    const item = d.items && d.items[0], interval = item && item.price && item.price.billing_cycle ? item.price.billing_cycle.interval : null;
    await env.DB.prepare(
      `INSERT INTO subs (id, account_id, status, paid_until, updated) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, paid_until = excluded.paid_until, updated = excluded.updated
       WHERE excluded.updated >= subs.updated`
    ).bind(d.id, acc, active ? d.status : 'ended', paid, at).run();
    await env.DB.prepare(
      `INSERT INTO paddle_subs (sub_id, account_id, customer_id, interval, renews, updated) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(sub_id) DO UPDATE SET interval = excluded.interval, renews = excluded.renews, updated = excluded.updated
       WHERE excluded.updated >= paddle_subs.updated`
    ).bind(d.id, acc, d.customer_id || null, interval, renews, at).run();
    if (d.customer_id) await env.DB.prepare('INSERT OR IGNORE INTO paddle_customers (account_id, customer_id) VALUES (?, ?)').bind(acc, d.customer_id).run();
  }
  if (ev.event_type === 'transaction.completed') {
    await env.DB.prepare('UPDATE devices SET pending_tx = NULL WHERE pending_tx = ?').bind(d.id).run();
    // count a promo once, when it is actually paid for (not each time someone opens checkout)
    const code = d.custom_data && d.custom_data.promo;
    if (code && await env.DB.prepare('INSERT OR IGNORE INTO promo_uses (tx_id, code) VALUES (?, ?)').bind(d.id, code).run().then(r => r.meta.changes))
      await env.DB.prepare('UPDATE promos SET uses = uses + 1 WHERE code = ?').bind(code).run();
  }
  return json({ok: true});
}

/* ---------- who can buy Pro: billing country ----------
   Paddle has no setting to limit checkout by country, so SailHack does it. checkout.html closes the checkout
   when the buyer enters a billing country that isn't allowed (GET /checkout/config sends the list); this is
   the guard that can't be skipped. A subscription from elsewhere is cancelled at once and never turns Pro on,
   and a payment from elsewhere is refunded in full (with the 7-day trial, usually nothing has been paid).
   The rule follows the billing address, not where the phone is, so a UK sailor racing abroad can still buy.
   Allowed: the UK, Jersey, Guernsey, the Isle of Man and the EU (the EU Geo-blocking Regulation doesn't let
   us sell to Ireland but refuse other EU buyers). Change the list with ALLOWED_COUNTRIES in wrangler.toml. */
const DEFAULT_COUNTRIES = 'GB,JE,GG,IM,IE,AT,BE,BG,HR,CY,CZ,DK,EE,FI,FR,DE,GR,HU,IT,LV,LT,LU,MT,NL,PL,PT,RO,SK,SI,ES,SE';
const allowedCountries = env => String(env.ALLOWED_COUNTRIES || DEFAULT_COUNTRIES).toUpperCase().split(',').map(c => c.trim()).filter(Boolean);

// The billing country of a Paddle subscription or transaction, or null if it has no address yet.
async function billingCountry(env, d) {
  if (!d.address_id || !d.customer_id) return null;
  const have = await env.DB.prepare('SELECT country FROM billing_countries WHERE address_id = ?').bind(d.address_id).first();
  if (have) return have.country;
  const a = (await paddle(env, 'GET', '/customers/' + d.customer_id + '/addresses/' + d.address_id)).data;
  const country = String(a.country_code || '').toUpperCase();
  if (country) await env.DB.prepare('INSERT OR REPLACE INTO billing_countries (address_id, country) VALUES (?, ?)').bind(d.address_id, country).run();
  return country || null;
}

// Returns the country if it isn't allowed (after cancelling or refunding), else null. A Paddle API error is
// thrown, so the webhook answers 500 and Paddle sends the event again.
async function countryGate(env, type, d, acc) {
  const country = await billingCountry(env, d);
  if (!country || allowedCountries(env).includes(country)) return null;
  const isSub = type.startsWith('subscription.');
  let action = '';
  if (isSub && !['canceled', 'paused'].includes(d.status)) {
    try { await paddle(env, 'POST', '/subscriptions/' + d.id + '/cancel', {effective_from: 'immediately'}); action = 'cancelled'; }
    catch (e) { if (!/subscription_is_canceled|already/.test(e.message)) throw e; }
  }
  const total = +((d.details && d.details.totals && d.details.totals.grand_total) || 0);
  if (!isSub && d.status === 'completed' && total > 0 &&
      !await env.DB.prepare("SELECT 1 FROM country_blocks WHERE id = ? AND action = 'refunded'").bind(d.id).first()) {
    try {
      await paddle(env, 'POST', '/adjustments', {action: 'refund', type: 'full', transaction_id: d.id,
        reason: 'SailHack Pro is only sold to customers in the UK, Channel Islands, Isle of Man and EU (billing country ' + country + ')'});
      action = 'refunded';
    } catch (e) { if (!/pending|already/.test(e.message)) throw e; }
  }
  if (action) {
    const first = !await env.DB.prepare('SELECT 1 FROM country_blocks WHERE account_id = ?').bind(acc || '').first();
    await env.DB.prepare('INSERT OR REPLACE INTO country_blocks (id, account_id, country, action, at) VALUES (?, ?, ?, ?, ?)')
      .bind(d.id, acc || null, country, action, Date.now()).run();
    console.log('country block', d.id, country, action);
    const a = acc && first ? await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(acc).first() : null;
    if (a) await sendMail(env, a.email, 'Your SailHack Pro order was cancelled',
      'Sorry: SailHack Pro is only sold to customers whose billing address is in the UK, the Channel Islands, the Isle of Man ' +
      'or the EU, and its tides and maps cover UK and Irish waters only. Your order with a billing address in ' + country +
      ' has been cancelled. If a payment was taken, it is refunded in full and reaches your card in 5 to 10 working days.' +
      '\n\nQuestions: reply to this email.\n\nSailHack');
  }
  return country;
}

// Returns '' when the Paddle-Signature header is valid, else a short reason (shown in Paddle's delivery log).
// Header: ts=<unix>;h1=<hex>[;h1=<hex>] (more than one h1 while a secret is being rotated).
async function paddleSigWhy(header, raw, secret) {
  secret = (secret || '').trim();
  if (!secret) return 'nosecret';
  if (!header) return 'noheader';
  let ts = '', h1s = [];
  for (const part of header.split(';')) {
    const k = part.slice(0, part.indexOf('=')).trim(), v = part.slice(part.indexOf('=') + 1).trim();
    if (k === 'ts') ts = v; else if (k === 'h1') h1s.push(v.toLowerCase());
  }
  if (!ts || !h1s.length) return 'badheader';
  if (Math.abs(Date.now() / 1000 - +ts) > 300) return 'skew';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ts + ':' + raw));
  const hex = new TextEncoder().encode([...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join(''));
  for (const h of h1s) {
    const got = new TextEncoder().encode(h);
    if (got.length === hex.length && crypto.subtle.timingSafeEqual(hex, got)) return '';
  }
  return 'mismatch';
}

async function addDevice(env, accountId, device, pendingTx = null) {
  const session = rid('s_', 24);
  await env.DB.prepare('INSERT INTO devices (session, account_id, device, last_seen, pending_tx) VALUES (?, ?, ?, ?, ?)')
    .bind(session, accountId, String(device || '').slice(0, 64), Date.now(), pendingTx).run();
  // Tidy up: phones not seen for SESSION_DAYS, and email codes that have run out.
  await env.DB.prepare('DELETE FROM devices WHERE last_seen < ?').bind(Date.now() - SESSION_DAYS * DAY).run();
  await env.DB.prepare('DELETE FROM logins WHERE expires < ?').bind(Date.now()).run();
  // Keep the newest MAX_DEVICES phones signed in; older ones keep Pro until their token runs out.
  await env.DB.prepare(
    `DELETE FROM devices WHERE account_id = ?1 AND session NOT IN
       (SELECT session FROM devices WHERE account_id = ?1 ORDER BY last_seen DESC LIMIT ?2)`
  ).bind(accountId, +env.MAX_DEVICES || 3).run();
  return session;
}

/* ---------- token refresh ---------- */
async function licence(req, env) {
  const {session} = await req.json();
  const dev = await env.DB.prepare('SELECT * FROM devices WHERE session = ? AND last_seen > ?').bind(String(session || ''), Date.now() - SESSION_DAYS * DAY).first();
  if (!dev) return json({error: 'signed out'}, 401);
  if (dev.pending_tx) return json({pending: true}, 202);   // payment not confirmed yet: the app retries
  await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE session = ?').bind(Date.now(), session).run();
  return json({token: await tokenFor(env, dev.account_id)});
}

/* ---------- the signed licence token ---------- */
const COMP_TOKEN_DAYS = 30;   // free-code Pro is issued 30 days at a time (the app refreshes at every online launch)

/* What Pro the account has right now: {paid (ms, 0 = none), src}. Used for tokens and for the live data check. */
async function entitlement(env, accountId) {
  const sub = await env.DB.prepare("SELECT paid_until AS t, status FROM subs WHERE account_id = ? AND status != 'ended' ORDER BY paid_until DESC LIMIT 1").bind(accountId).first();
  const grant = await env.DB.prepare(
    "SELECT g.until FROM grants g JOIN promos p ON p.code = g.promo WHERE g.account_id = ? AND g.revoked = 0 AND p.active = 1 ORDER BY g.until IS NULL DESC, g.until DESC LIMIT 1"
  ).bind(accountId).first();
  const tr = await env.DB.prepare('SELECT started FROM trials WHERE account_id = ?').bind(accountId).first();
  const now = Date.now(), paidSub = sub && sub.t || 0;
  // A never-ending comp grant is issued as a rolling 30-day token, so turning a code off takes effect within a month
  // even on a phone that stays offline (and at once for tide downloads, which check this live).
  const paidGrant = !grant ? 0 : grant.until === null ? now + COMP_TOKEN_DAYS * DAY : Math.min(grant.until, now + COMP_TOKEN_DAYS * DAY);
  const trialEnd = tr ? tr.started + (+env.TRIAL_DAYS || 7) * DAY : 0;
  const paid = Math.max(paidSub, paidGrant, trialEnd);
  if (paid < now) return {paid: 0, src: null, trialing: false};
  const src = paid === paidSub ? 'paddle' : paid === paidGrant ? 'comp' : 'trial';
  return {paid, src, trialing: src === 'trial' || (src === 'paddle' && sub.status === 'trialing')};
}
// No grace for trials (old no-card trials and Paddle 7-day trials end on their day) or for rolling comp tokens.
const graceFor = (env, e) => e.trialing || e.src === 'comp' ? 0 : (+env.GRACE_DAYS || 14) * DAY;

async function tokenFor(env, accountId) {
  const now = Date.now(), e = await entitlement(env, accountId), {paid, src} = e;
  // No Pro: still sign a free account token, so the app knows offline that this phone is signed in.
  if (!paid) return sign(env, {sub: accountId, plan: 'free', exp: iso(now + 365 * DAY), iat: iso(now)});
  return sign(env, {sub: accountId, plan: 'pro', src, paid: iso(paid), exp: iso(paid + graceFor(env, e)), iat: iso(now)});
}

let keyP, keyV;
async function sign(env, payload) {
  keyP = keyP || crypto.subtle.importKey('jwk', JSON.parse(env.SIGNING_JWK), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const body = b64u(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, await keyP, new TextEncoder().encode(body));
  return body + '.' + b64u(sig);
}

/* Is this request carrying a valid, unexpired Pro licence token? Same token the app already holds. */
async function proToken(req, env) {
  const m = /^Bearer\s+(.+)$/.exec(req.headers.get('authorization') || '');
  if (!m) return false;
  try {
    const [body, sig] = m[1].split('.');
    if (!keyV) { const {d, ...pub} = JSON.parse(env.SIGNING_JWK); keyV = crypto.subtle.importKey('jwk', {...pub, key_ops: ['verify']}, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']); }
    const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    if (!await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, await keyV, bytes(sig), new TextEncoder().encode(body))) return false;
    const c = JSON.parse(new TextDecoder().decode(bytes(body)));
    if (c.plan !== 'pro' || Date.now() > Date.parse(c.exp + 'T23:59:59Z')) return false;
    // The token alone isn't enough: check the account still has Pro now (not deleted, code not turned off,
    // not refunded), so tide and ADMIRALTY data stop when Pro stops, not when the token runs out.
    const e = await entitlement(env, c.sub);
    return !!e.paid && Date.now() <= e.paid + graceFor(env, e);
  } catch (e) { return false; }
}

/* ---------- tide data (R2) ---------- */
const ADM_MAX_AGE = 24 * 3600000;   // ADMIRALTY files: the most a copy may be from the UKHO's fetch
// stream/index.json is public; per-venue stream files are Pro (tide AUTO). Venue maps are free and served
// by GitHub Pages from sailhack.com/venues/, not from here.
async function data(req, env, key) {
  if (key.startsWith('bathymetry/')) return seabed(env, key);
  const m = /^(stream\/(index\.json|[a-z0-9-]+\/(latest|preview|\d{4}-\d{2}-\d{2})\.json)|coast\/(index\.json|\d{1,3}_\d{1,3}\.json)|adm\/[a-z0-9-]+\/latest\.json)$/.exec(key);
  if (!m) return json({error: 'not found'}, 404);
  const pro = key.startsWith('stream/') && key !== 'stream/index.json' && !key.endsWith('/preview.json');   // coast squares and the one-hour preview are free
  // adm/: ADMIRALTY UK Tidal API data, Pro only (API Terms 8.4: delivered only to the intended end user)
  const adm = key.startsWith('adm/');
  if (adm && !await proToken(req, env)) return json({error: 'pro'}, 402);
  if (pro && !await proToken(req, env)) return json({error: 'pro'}, 402);
  if (adm) {
    // Read from R2 every time (no edge cache) and never serve or keep a file older than 24 hours, even if the daily
    // job stops: the copy a phone gets is then never more than 24 hours from the UKHO (API Terms 5.3, 5.7, 10.1(j)).
    const obj = await env.DATA.get(key);
    if (!obj) return json({error: 'not found'}, 404);
    if (!(Date.now() - obj.uploaded.getTime() < ADM_MAX_AGE)) { await env.DATA.delete(key); return json({error: 'not found'}, 404); }
    return new Response(obj.body, {headers: {'content-type': 'application/json', 'cache-control': 'private, no-store', ...cors}});
  }
  const cache = caches.default, ck = new Request('https://cache.sailhack.internal/' + key);
  let res = await cache.match(ck);
  if (!res) {
    const obj = await env.DATA.get(key);
    if (!obj) return json({error: 'not found'}, 404);
    res = new Response(obj.body, {headers: {'content-type': 'application/json', 'cache-control': 'public, max-age=3600'}});
    await cache.put(ck, res.clone());
  }
  return new Response(res.body, {headers: {'content-type': 'application/json', 'cache-control': (pro ? 'private' : 'public') + ', max-age=3600', ...cors}});
}

/* Seabed preview (free): EMODnet depths below LAT, unvalidated, not for navigation. Exact names only, no listing.
   The gzip files are opaque bytes (no Content-Encoding): the app checks their SHA-256 before it unpacks them.
   Versioned files never change, so they cache for a year; latest.json points at the newest version. */
async function seabed(env, key) {
  const m = /^bathymetry\/[a-z0-9_-]{1,40}\/(latest\.json|[a-f0-9]{64}\/(manifest\.json|elevation\.i16\.gz|contours\.json\.gz))$/.exec(key);
  if (!m) return json({error: 'not found'}, 404);
  const latest = m[1] === 'latest.json', type = key.endsWith('.gz') ? 'application/octet-stream' : 'application/json';
  const cc = latest ? 'public, max-age=300' : 'public, max-age=31536000, immutable';
  const cache = caches.default, ck = new Request('https://cache.sailhack.internal/' + key);
  let res = await cache.match(ck);
  if (!res) {
    const obj = await env.DATA.get(key);
    if (!obj) return json({error: 'not found'}, 404);
    res = new Response(obj.body, {headers: {'content-type': type, 'cache-control': cc}});
    await cache.put(ck, res.clone());
  }
  return new Response(res.body, {headers: {'content-type': type, 'cache-control': cc, 'x-content-type-options': 'nosniff', ...cors}});
}
