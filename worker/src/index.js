/* SailHack licence Worker (api.sailhack.com)
   DRAFT for the paywall plan: not deployed, not wired into the app yet.

   Routes
     POST /checkout        {email, plan:'year'|'month'}     -> {url}   Paddle hosted checkout
     POST /webhook/paddle  Paddle Billing webhook (signed)  -> 200
     POST /login           {email}                          -> 204     emails a one-time link + 6-digit code
     POST /verify          {email, code} | {link}           -> {token, session}
     POST /licence         {session, device}                -> {token} refresh (called by the app when online)
     POST /club/redeem     {code, email}                    -> {token}
     GET  /club/:id/lines                                   -> club start lines + marks JSON

   Secrets (wrangler secret put ...): PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, SIGNING_JWK (ECDSA P-256 private JWK), RESEND_API_KEY
   Vars (wrangler.toml): PADDLE_API, PRICE_YEAR, PRICE_MONTH, APP_URL, GRACE_DAYS, MAX_DEVICES
*/

const DAY = 86400000;
const json = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {'content-type': 'application/json', ...cors}});
const cors = {'access-control-allow-origin': 'https://sailhack.com', 'access-control-allow-headers': 'content-type'};
const iso = t => new Date(t).toISOString().slice(0, 10);
const rid = (p, n = 10) => p + [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const normEmail = e => String(e || '').trim().toLowerCase();

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, {headers: {...cors, 'access-control-allow-methods': 'GET,POST'}});
    const {pathname} = new URL(req.url);
    try {
      if (req.method === 'POST' && pathname === '/checkout') return checkout(req, env);
      if (req.method === 'POST' && pathname === '/webhook/paddle') return paddleWebhook(req, env);
      if (req.method === 'POST' && pathname === '/login') return login(req, env);
      if (req.method === 'POST' && pathname === '/verify') return verify(req, env);
      if (req.method === 'POST' && pathname === '/licence') return licence(req, env);
      if (req.method === 'POST' && pathname === '/club/redeem') return clubRedeem(req, env);
      const m = pathname.match(/^\/club\/([a-z0-9-]+)\/lines$/);
      if (req.method === 'GET' && m) return clubLines(m[1], env);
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

/* ---------- checkout: create a Paddle transaction and return its hosted checkout URL ---------- */
async function checkout(req, env) {
  const {email, plan} = await req.json();
  const acc = await accountFor(env, email);
  const price = plan === 'month' ? env.PRICE_MONTH : env.PRICE_YEAR;
  const tx = await paddle(env, 'POST', '/transactions', {
    items: [{price_id: price, quantity: 1}],
    custom_data: {account_id: acc.id},
    checkout: {url: env.APP_URL + '?checkout=done'}
  });
  // Sign this phone in, but only for this checkout: the session stays pending until Paddle
  // confirms payment of this exact transaction, so typing someone else's email gains nothing.
  const session = await addDevice(env, acc.id, 'checkout', tx.data.id);
  return json({url: tx.data.checkout.url, session});
}

async function paddle(env, method, path, body) {
  const r = await fetch(env.PADDLE_API + path, {
    method, headers: {authorization: 'Bearer ' + env.PADDLE_API_KEY, 'content-type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error('paddle ' + r.status + ' ' + await r.text());
  return r.json();
}

/* ---------- Paddle webhook: verify signature, store the paid-through date ---------- */
async function paddleWebhook(req, env) {
  const raw = await req.text();
  if (!await paddleSigOk(req.headers.get('paddle-signature'), raw, env.PADDLE_WEBHOOK_SECRET)) return json({error: 'sig'}, 401);
  const ev = JSON.parse(raw), d = ev.data || {};
  if (ev.event_type && ev.event_type.startsWith('subscription.')) {
    const acc = d.custom_data && d.custom_data.account_id;
    if (!acc) return json({ok: true});
    const paid = d.current_billing_period ? Date.parse(d.current_billing_period.ends_at) : Date.now();
    const active = ['active', 'trialing', 'past_due'].includes(d.status);
    await env.DB.prepare(
      `INSERT INTO subs (id, account_id, status, paid_until, updated) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, paid_until = excluded.paid_until, updated = excluded.updated`
    ).bind(d.id, acc, active ? d.status : 'ended', paid, Date.now()).run();
  }
  if (ev.event_type === 'transaction.completed') {
    await env.DB.prepare('UPDATE devices SET pending_tx = NULL WHERE pending_tx = ?').bind(d.id).run();
  }
  if (ev.event_type === 'transaction.completed' && d.custom_data && d.custom_data.club_id) {
    // One-off club season licence: activate the club the admin page created before checkout.
    await env.DB.prepare('UPDATE clubs SET active = 1 WHERE id = ?').bind(d.custom_data.club_id).run();
  }
  return json({ok: true});
}

async function paddleSigOk(header, raw, secret) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(';').map(p => p.split('=')));
  if (!parts.ts || !parts.h1 || Math.abs(Date.now() / 1000 - +parts.ts) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(parts.ts + ':' + raw));
  const hex = [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('');
  return hex.length === parts.h1.length && crypto.subtle.timingSafeEqual(new TextEncoder().encode(hex), new TextEncoder().encode(parts.h1));
}

/* ---------- email sign-in: one-time link + 6-digit code ---------- */
async function login(req, env) {
  const {email} = await req.json();
  const acc = await accountFor(env, email);
  const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  const link = rid('l_', 24);
  await env.DB.prepare('INSERT INTO logins (link, account_id, code, expires, tries) VALUES (?, ?, ?, ?, 0)')
    .bind(link, acc.id, code, Date.now() + 15 * 60000).run();
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: {authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json'},
    body: JSON.stringify({
      from: 'SailHack <hello@sailhack.com>', to: acc.email, subject: 'Your SailHack sign-in',
      text: `Tap to sign in: ${env.APP_URL}?signin=${link}\n\nOr type this code in the app: ${code}\n\nIt expires in 15 minutes.`
    })
  });
  return new Response(null, {status: 204, headers: cors});
}

async function verify(req, env) {
  const {email, code, link, device} = await req.json();
  const row = link
    ? await env.DB.prepare('SELECT * FROM logins WHERE link = ?').bind(link).first()
    : await env.DB.prepare('SELECT l.* FROM logins l JOIN accounts a ON a.id = l.account_id WHERE a.email = ? ORDER BY expires DESC LIMIT 1').bind(normEmail(email)).first();
  if (!row || row.expires < Date.now() || row.tries >= 5) return json({error: 'expired'}, 401);
  if (!link && row.code !== String(code)) {
    await env.DB.prepare('UPDATE logins SET tries = tries + 1 WHERE link = ?').bind(row.link).run();
    return json({error: 'code'}, 401);
  }
  await env.DB.prepare('DELETE FROM logins WHERE link = ?').bind(row.link).run();
  const session = await addDevice(env, row.account_id, device);
  return json({session, token: await tokenFor(env, row.account_id)});
}

async function addDevice(env, accountId, device, pendingTx = null) {
  const session = rid('s_', 24);
  await env.DB.prepare('INSERT INTO devices (session, account_id, device, last_seen, pending_tx) VALUES (?, ?, ?, ?, ?)')
    .bind(session, accountId, String(device || '').slice(0, 64), Date.now(), pendingTx).run();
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
  const dev = await env.DB.prepare('SELECT * FROM devices WHERE session = ?').bind(session).first();
  if (!dev) return json({error: 'signed out'}, 401);
  if (dev.pending_tx) return json({pending: true}, 202);   // payment not confirmed yet: the app retries
  await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE session = ?').bind(Date.now(), session).run();
  return json({token: await tokenFor(env, dev.account_id)});
}

/* ---------- club licences ---------- */
async function clubRedeem(req, env) {
  const {code, email, device} = await req.json();
  const club = await env.DB.prepare('SELECT * FROM clubs WHERE code = ? AND active = 1').bind(String(code || '').toUpperCase()).first();
  if (!club || club.season_end < Date.now()) return json({error: 'code'}, 404);
  const acc = await accountFor(env, email);
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?').bind(club.id).first();
  const mine = await env.DB.prepare('SELECT 1 FROM club_members WHERE club_id = ? AND account_id = ?').bind(club.id, acc.id).first();
  if (!mine && used.n >= club.seats) return json({error: 'full'}, 409);
  if (!mine) await env.DB.prepare('INSERT INTO club_members (club_id, account_id, joined) VALUES (?, ?, ?)').bind(club.id, acc.id, Date.now()).run();
  const session = await addDevice(env, acc.id, device);
  return json({session, token: await tokenFor(env, acc.id)});
}

async function clubLines(id, env) {
  const club = await env.DB.prepare('SELECT lines_json FROM clubs WHERE id = ? AND active = 1').bind(id).first();
  return club ? new Response(club.lines_json || '{}', {headers: {'content-type': 'application/json', ...cors}}) : json({error: 'not found'}, 404);
}

/* ---------- the signed licence token ---------- */
async function tokenFor(env, accountId) {
  const sub = await env.DB.prepare("SELECT MAX(paid_until) AS t FROM subs WHERE account_id = ? AND status != 'ended'").bind(accountId).first();
  const club = await env.DB.prepare(
    'SELECT c.id, c.season_end FROM clubs c JOIN club_members m ON m.club_id = c.id WHERE m.account_id = ? AND c.active = 1 ORDER BY c.season_end DESC LIMIT 1'
  ).bind(accountId).first();
  const paidSub = sub && sub.t || 0, paidClub = club ? club.season_end : 0;
  const paid = Math.max(paidSub, paidClub);
  if (paid < Date.now()) return null;               // no Pro: the app stays on free
  const grace = (+env.GRACE_DAYS || 14) * DAY;
  return sign(env, {
    sub: accountId, plan: 'pro', src: paidClub > paidSub ? 'club' : 'paddle', club: club ? club.id : null,
    paid: iso(paid), exp: iso(paid + grace), iat: iso(Date.now())
  });
}

let keyP;
async function sign(env, payload) {
  keyP = keyP || crypto.subtle.importKey('jwk', JSON.parse(env.SIGNING_JWK), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const body = b64u(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, await keyP, new TextEncoder().encode(body));
  return body + '.' + b64u(sig);
}
