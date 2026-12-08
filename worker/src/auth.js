/* SailHack accounts: email + password, required before the app opens.
   A password (not just an emailed code) because the UKHO ADMIRALTY licence asks for users to sign in with a
   secure password and accept terms. The email is confirmed once with a 6-digit code so resets can reach it.

   Routes (all POST, JSON):
     /signup        {email, password, terms:true, marketing?}  -> {confirm:true}            emails a code
     /confirm       {email, code, password, device}            -> {session, token}            signs out any other phones
     /signin        {email, password, device}                  -> {session, token} | {confirm:true}
     /reset/start   {email}                                    -> 204                        emails a code
     /reset/finish  {email, code, password, device}            -> {session, token}           signs out other phones
     /password      {session, old, password}                   -> 204
     /signout       {session}                                  -> 204
     /account/delete {session, password}                       -> 204 | 502 {error:'billing'} if Paddle could not cancel
     /devices       {session, signout?:'others'}               -> {devices:[{device, last_seen, current}]}
   Passwords: PBKDF2-SHA256 with a random salt (WebCrypto). Ten wrong passwords (at sign-in, confirm, change password
   or delete account) lock the account for 15 minutes. A phone not seen for SESSION_DAYS is signed out. */

export const TERMS_VERSION = 2;   // 2: who can buy Pro and where SailHack works
export const SESSION_DAYS = 90;   // a phone that hasn't opened the app online for this long must sign in again   // bump when the terms change; the app asks again
const MIN_LEN = 10;
const COMMON = new Set(['password12', 'password123', '1234567890', '0123456789', 'qwertyuiop', 'sailhack123', 'iloveyou12',
  'abcdefghij', '1111111111', 'password1!', 'letmein123', 'football12', 'welcome123', 'sailing123', 'admin12345']);

const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export function passwordProblem(pw) {
  pw = String(pw || '');
  if (pw.length < MIN_LEN) return 'short';
  if (pw.length > 200) return 'long';
  if (COMMON.has(pw.toLowerCase()) || /^(.)\1+$/.test(pw)) return 'common';
  return null;
}

async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, key, 256);
}
export async function hashPassword(pw, iter) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iter}$${b64(salt)}$${b64(await pbkdf2(pw, salt, iter))}`;
}
export async function checkPassword(pw, stored) {
  const [kind, iter, salt, hash] = String(stored || '').split('$');
  if (kind !== 'pbkdf2') return false;
  const got = new Uint8Array(await pbkdf2(String(pw || ''), unb64(salt), +iter)), want = unb64(hash);
  return got.length === want.length && crypto.subtle.timingSafeEqual(got, want);
}

export function makeAuth({json, cors, accountFor, addDevice, tokenFor, normEmail, rid, sendMail, beforeRemove}) {
  const ok = () => new Response(null, {status: 204, headers: cors});
  const iterOf = env => +env.PBKDF2_ITER || 100000;
  const pwRow = (env, id) => env.DB.prepare('SELECT * FROM passwords WHERE account_id = ?').bind(id).first();
  const accByEmail = (env, email) => env.DB.prepare('SELECT * FROM accounts WHERE email = ?').bind(normEmail(email)).first();
  const sessionAcc = async (env, session) => {
    const d = await env.DB.prepare('SELECT * FROM devices WHERE session = ? AND last_seen > ?')
      .bind(String(session || ''), Date.now() - SESSION_DAYS * 86400000).first();
    return d && !d.pending_tx ? d.account_id : null;
  };

  /* Password check with the shared lock: 10 wrong in a row locks the account for 15 minutes, wherever they were typed.
     Returns 'ok', 'wrong' or 'locked'. */
  async function passwordCheck(env, id, pw, password) {
    if (pw.locked_until > Date.now()) return 'locked';
    if (await checkPassword(password, pw.hash)) {
      if (pw.failed) await env.DB.prepare('UPDATE passwords SET failed = 0, locked_until = 0 WHERE account_id = ?').bind(id).run();
      return 'ok';
    }
    const failed = pw.failed + 1;
    await env.DB.prepare('UPDATE passwords SET failed = ?, locked_until = ? WHERE account_id = ?')
      .bind(failed >= 10 ? 0 : failed, failed >= 10 ? Date.now() + 15 * 60000 : 0, id).run();
    return failed >= 10 ? 'locked' : 'wrong';
  }
  const pwFail = r => json({error: r}, r === 'locked' ? 429 : 401);

  async function sendCode(env, acc, purpose) {
    const live = await env.DB.prepare('SELECT COUNT(*) AS n FROM logins WHERE account_id = ? AND expires > ?').bind(acc.id, Date.now()).first();
    if (live && live.n >= 3) return;                       // stops inbox spam and code farming
    const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
    await env.DB.prepare('INSERT INTO logins (link, account_id, code, expires, tries) VALUES (?, ?, ?, ?, 0)')
      .bind(rid('c_', 24), acc.id, code, Date.now() + 15 * 60000).run();
    const what = purpose === 'reset' ? 'reset your SailHack password' : 'confirm your SailHack account';
    await sendMail(env, acc.email, purpose === 'reset' ? 'Reset your SailHack password' : 'Confirm your SailHack account',
      `Your code to ${what}: ${code}\n\nIt expires in 15 minutes. If you didn't ask for this, ignore this email.`);
  }

  async function takeCode(env, accId, code) {
    const t = await env.DB.prepare('SELECT SUM(tries) AS n FROM logins WHERE account_id = ? AND expires > ?').bind(accId, Date.now()).first();
    if (t && t.n >= 5) return false;
    const row = await env.DB.prepare('SELECT * FROM logins WHERE account_id = ? AND code = ? AND expires > ?').bind(accId, String(code || ''), Date.now()).first();
    if (!row) {
      await env.DB.prepare('UPDATE logins SET tries = tries + 1 WHERE link = (SELECT link FROM logins WHERE account_id = ? AND expires > ? ORDER BY expires DESC LIMIT 1)')
        .bind(accId, Date.now()).run();
      return false;
    }
    await env.DB.prepare('DELETE FROM logins WHERE account_id = ?').bind(accId).run();
    return true;
  }

  const signedIn = async (env, accId, device) => json({session: await addDevice(env, accId, device), token: await tokenFor(env, accId)});

  return {
    async signup(req, env) {
      const {email, password, terms, marketing} = await req.json();
      if (!terms) return json({error: 'terms'}, 400);
      const bad = passwordProblem(password); if (bad) return json({error: 'password', why: bad}, 400);
      let acc; try { acc = await accountFor(env, email); } catch (e) { return json({error: 'email'}, 400); }
      const pw = await pwRow(env, acc.id);
      if (pw && pw.verified) return json({error: 'exists'}, 409);
      // New, or signed up before but never confirmed: (re)set the password and send a fresh code.
      await env.DB.prepare(`INSERT INTO passwords (account_id, hash, verified, terms_version, terms_at, marketing, failed, locked_until)
        VALUES (?, ?, 0, ?, ?, ?, 0, 0) ON CONFLICT(account_id) DO UPDATE SET hash = excluded.hash, terms_version = excluded.terms_version,
        terms_at = excluded.terms_at, marketing = excluded.marketing`)
        .bind(acc.id, await hashPassword(password, iterOf(env)), TERMS_VERSION, Date.now(), marketing ? 1 : 0).run();
      await sendCode(env, acc, 'confirm');
      return json({confirm: true});
    },

    async confirm(req, env) {
      // The password is checked too: otherwise someone could sign up again with the same email before the owner
      // types their code, swap in their own password, and know it once the owner confirms.
      const {email, code, password, device} = await req.json();
      const acc = await accByEmail(env, email), pw = acc && await pwRow(env, acc.id);
      if (!pw) return json({error: 'code'}, 401);
      const p = await passwordCheck(env, acc.id, pw, password);
      if (p !== 'ok') return pwFail(p);
      if (!await takeCode(env, acc.id, code)) return json({error: 'code'}, 401);
      await env.DB.prepare('UPDATE passwords SET verified = 1 WHERE account_id = ?').bind(acc.id).run();
      // Only the owner of the email gets here: sign out any phone that got in before the email was proven.
      await env.DB.prepare('DELETE FROM devices WHERE account_id = ?').bind(acc.id).run();
      return signedIn(env, acc.id, device);
    },

    async signin(req, env) {
      const {email, password, device} = await req.json();
      const acc = await accByEmail(env, email), pw = acc && await pwRow(env, acc.id);
      if (!pw) { await hashPassword('x', 1000); return json({error: 'wrong'}, 401); }   // same answer for unknown emails
      const p = await passwordCheck(env, acc.id, pw, password);
      if (p !== 'ok') return pwFail(p);
      if (!pw.verified) { await sendCode(env, acc, 'confirm'); return json({confirm: true}); }
      return signedIn(env, acc.id, device);
    },

    async resetStart(req, env) {
      const {email} = await req.json();
      const acc = await accByEmail(env, email);
      if (acc && await pwRow(env, acc.id)) await sendCode(env, acc, 'reset');
      return ok();                                          // same answer whether or not the email has an account
    },

    async resetFinish(req, env) {
      const {email, code, password, device} = await req.json();
      const bad = passwordProblem(password); if (bad) return json({error: 'password', why: bad}, 400);
      const acc = await accByEmail(env, email);
      if (!acc || !await pwRow(env, acc.id) || !await takeCode(env, acc.id, code)) return json({error: 'code'}, 401);
      await env.DB.prepare('UPDATE passwords SET hash = ?, verified = 1, failed = 0, locked_until = 0 WHERE account_id = ?')
        .bind(await hashPassword(password, iterOf(env)), acc.id).run();
      await env.DB.prepare('DELETE FROM devices WHERE account_id = ?').bind(acc.id).run();   // other phones sign in again
      return signedIn(env, acc.id, device);
    },

    async password(req, env) {
      const {session, old, password} = await req.json();
      const id = await sessionAcc(env, session), pw = id && await pwRow(env, id);
      if (!pw) return json({error: 'wrong'}, 401);
      const p = await passwordCheck(env, id, pw, old);
      if (p !== 'ok') return pwFail(p);
      const bad = passwordProblem(password); if (bad) return json({error: 'password', why: bad}, 400);
      await env.DB.prepare('UPDATE passwords SET hash = ? WHERE account_id = ?').bind(await hashPassword(password, iterOf(env)), id).run();
      await env.DB.prepare('DELETE FROM devices WHERE account_id = ? AND session != ?').bind(id, session).run();
      return ok();
    },

    async signout(req, env) {
      const {session} = await req.json();
      await env.DB.prepare('DELETE FROM devices WHERE session = ?').bind(String(session || '')).run();
      return ok();
    },

    async remove(req, env) {
      const {session, password} = await req.json();
      const id = await sessionAcc(env, session), pw = id && await pwRow(env, id);
      if (!pw) return json({error: 'wrong'}, 401);
      const p = await passwordCheck(env, id, pw, password);
      if (p !== 'ok') return pwFail(p);
      // Stops Paddle renewals first (index.js cancelSubs). If Paddle can't be reached, nothing is deleted, so the
      // sailor is never left paying for an account they can no longer manage.
      if (beforeRemove) { try { await beforeRemove(env, id); } catch (e) { console.error('delete: cancel failed', e.message); return json({error: 'billing'}, 502); } }
      for (const t of ['passwords', 'devices', 'logins', 'grants', 'trials', 'subs']) await env.DB.prepare(`DELETE FROM ${t} WHERE account_id = ?`).bind(id).run();
      await env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id).run();
      return ok();
    },

    // Signed-in phones for SETTINGS, and "sign out other phones".
    async devices(req, env) {
      const {session, signout} = await req.json();
      const id = await sessionAcc(env, session);
      if (!id) return json({error: 'signed out'}, 401);
      if (signout === 'others') await env.DB.prepare('DELETE FROM devices WHERE account_id = ? AND session != ?').bind(id, String(session)).run();
      const rows = (await env.DB.prepare('SELECT session, device, last_seen FROM devices WHERE account_id = ? AND last_seen > ? ORDER BY last_seen DESC')
        .bind(id, Date.now() - SESSION_DAYS * 86400000).all()).results;
      return json({devices: rows.map(r => ({device: r.device || '', last_seen: r.last_seen, current: r.session === session}))});
    },

    sessionAcc
  };
}
