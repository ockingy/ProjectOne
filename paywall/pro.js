/* SailHack Pro: client side of the paywall. DRAFT for the paywall plan.
   Intended to be pasted into the <script> in index.html (the app stays a single file).
   It is NOT loaded by the app yet.

   Uses the app's existing helpers: $(id), load(k, d), save(k, v).
   Storage keys: 'sl.pro' = {token, session, email}, 'sl.trial' = {races, started}, 'sl.seen' = latest clock time seen. */

const PRO_API = 'https://api.sailhack.com';
const PRO_PUBLIC_JWK = {kty: 'EC', crv: 'P-256', x: 'REPLACE', y: 'REPLACE'};   // from worker/make-keys.mjs
const TRIAL_RACES = 3, TRIAL_DAYS = 14, REFRESH_DAYS = 10, DAY = 86400000;

const pro = {
  state: load('sl.pro', {token: null, session: null, email: ''}),
  claims: null,          // verified token payload, or null
  raceLock: false        // true while a race is running: never downgrade mid-race
};

const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* Verify the token's signature with the public key; no network needed. */
async function verifyToken(token) {
  try {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const key = await crypto.subtle.importKey('jwk', PRO_PUBLIC_JWK, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
    const ok = await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, b64uBytes(sig), new TextEncoder().encode(body));
    return ok ? JSON.parse(new TextDecoder().decode(b64uBytes(body))) : null;
  } catch (e) { return null; }
}

/* A clock that only moves forward, so winding the phone's date back doesn't extend a licence. */
function trustedNow() {
  const now = Date.now(), seen = +localStorage.getItem('sl.seen') || 0;
  if (now > seen) { localStorage.setItem('sl.seen', now); return now; }
  return now < seen - DAY ? Infinity : seen;      // clock went back more than a day: treat as expired until online
}

function trialActive() {
  const t = load('sl.trial', {races: 0, started: 0});
  if (!t.started) { t.started = Date.now(); save('sl.trial', t); }
  return t.races < TRIAL_RACES && Date.now() - t.started < TRIAL_DAYS * DAY;
}
function countTrialRace() { const t = load('sl.trial', {races: 0, started: Date.now()}); t.races++; save('sl.trial', t); }

/* The one question the rest of the app asks. */
function isPro() {
  if (pro.raceLock && pro.wasPro) return true;
  const c = pro.claims;
  const paid = c && c.plan === 'pro' && trustedNow() <= Date.parse(c.exp + 'T23:59:59Z');
  return !!paid || trialActive();
}

/* Wrap a Pro-only action: runs it for Pro, otherwise opens the upgrade sheet. */
function needsPro(feature, fn) {
  return (...a) => isPro() ? fn(...a) : openUpgrade(feature);
}

async function proInit() {
  pro.claims = await verifyToken(pro.state.token);
  const q = new URLSearchParams(location.search);
  if (q.get('signin')) await proVerify({link: q.get('signin')});
  if (q.get('checkout') === 'done') {               // the webhook can lag the redirect by a few seconds
    for (let i = 0; i < 6 && !pro.claims; i++) { await proRefresh(true); if (!pro.claims) await new Promise(r => setTimeout(r, 3000)); }
  }
  if (q.get('promo')) { openUpgrade(); $('proPromo').value = q.get('promo'); proPromoCheck(); }
  if (q.has('signin') || q.has('checkout') || q.has('promo')) history.replaceState(null, '', location.pathname);
  proRefresh(false);
  syncProUi();
}

/* Refresh when online and the token is close to expiry (or after checkout). Silent on failure. */
async function proRefresh(force) {
  if (!navigator.onLine || !pro.state.session) return;
  const c = pro.claims, left = c ? Date.parse(c.exp) - Date.now() : 0;
  if (!force && c && left > REFRESH_DAYS * DAY) return;
  try {
    const r = await fetch(PRO_API + '/licence', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({session: pro.state.session})});
    if (r.status === 401) { pro.state.session = null; save('sl.pro', pro.state); return; }
    if (r.status === 202) return;                  // checkout not confirmed yet
    const {token} = await r.json();
    await setToken(token);
  } catch (e) {}
}

async function setToken(token) {
  const claims = await verifyToken(token);
  if (token && !claims) return;                    // never store a token that fails the signature check
  pro.state.token = token; pro.claims = claims;
  save('sl.pro', pro.state); syncProUi();
}

/* ----- buy, sign in, promo code ----- */
async function proBuy(plan) {
  const email = $('proEmail').value.trim();
  if (!email) return $('proEmail').focus();
  pro.state.email = email; save('sl.pro', pro.state);
  const r = await fetch(PRO_API + '/checkout', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email, plan, code: pro.promo && pro.promo.kind !== 'comp' ? pro.promo.code : undefined})});
  if (!r.ok) { $('proMsg').textContent = 'That code does not apply to this plan.'; return; }
  const {url, session} = await r.json();
  pro.state.session = session; save('sl.pro', pro.state);   // activates once Paddle confirms this payment
  location.href = url;
}
async function proSignIn() {
  const email = $('proEmail').value.trim();
  await fetch(PRO_API + '/login', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email})});
  $('proMsg').textContent = 'Check your email for a link or a 6-digit code.';
  $('proCodeRow').hidden = false;
}
async function proVerify(body) {
  body.device = navigator.userAgent.slice(0, 64);
  if (!body.link) body.email = $('proEmail').value.trim();
  const r = await fetch(PRO_API + '/verify', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  if (!r.ok) { $('proMsg').textContent = 'That code did not work. Ask for a new one.'; return; }
  const {session, token} = await r.json();
  pro.state.session = session; await setToken(token);
  $('proMsg').textContent = token ? 'Pro is on for this phone.' : 'Signed in. No active Pro plan on this email yet.';
}
/* Promo codes: typed on the upgrade sheet, or opened from a link like sailhack.com/?promo=FRIENDS-7K2M */
async function proPromoCheck() {
  const code = $('proPromo').value.trim();
  pro.promo = null; $('proPromoMsg').textContent = '';
  if (!code) return;
  try {
    const r = await fetch(PRO_API + '/promo', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({code})});
    if (!r.ok) { $('proPromoMsg').textContent = 'Code not recognised or used up.'; return; }
    pro.promo = Object.assign({code}, await r.json());   // {kind, plan, label}
    $('proPromoMsg').textContent = pro.promo.label;      // e.g. "First month free", "20% off your first year"
    $('proRedeem').hidden = pro.promo.kind !== 'comp';
    $('proYear').hidden = pro.promo.kind === 'comp' || pro.promo.plan === 'month';
    $('proMonth').hidden = pro.promo.kind === 'comp' || pro.promo.plan === 'year';
  } catch (e) { $('proPromoMsg').textContent = 'Check the code when you have signal.'; }
}
async function proRedeem() {
  const r = await fetch(PRO_API + '/redeem', {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({code: pro.promo.code, email: $('proEmail').value.trim(), device: navigator.userAgent.slice(0, 64)})});
  if (!r.ok) { $('proMsg').textContent = 'Code not recognised or used up.'; return; }
  const out = await r.json();
  if (out.signin) return proSignIn();                // email already has an account: confirm it's theirs first
  pro.state.session = out.session; await setToken(out.token);
  $('proMsg').textContent = 'Pro is on for this phone. Enjoy!';
}

/* ----- UI hooks ----- */
function openUpgrade(feature) {
  $('proWhy').textContent = feature ? feature + ' is part of SailHack Pro.' : 'SailHack Pro';
  $('proMsg').textContent = navigator.onLine ? '' : 'You are offline. Upgrade or restore when you have signal; the timer and line ping keep working.';
  $('proEmail').value = pro.state.email || '';
  $('proSheet').hidden = false;
}
function syncProUi() {
  const on = isPro();
  document.body.classList.toggle('is-pro', on);          // CSS shows PRO badges only when !is-pro
  const c = pro.claims;
  $('proStatus').textContent = c ? (c.src === 'comp' ? 'Pro (free code)' : 'Pro until ' + c.paid) : (trialActive() ? 'Pro trial' : 'Free');
}

/* Race start/finish hooks: call from the existing START and finish handlers. */
function proRaceStart() { pro.wasPro = isPro(); pro.raceLock = true; if (!pro.claims) countTrialRace(); }
function proRaceEnd() { pro.raceLock = false; syncProUi(); }

/* ----- Wiring into the existing app (examples) -----
   $('chWind').onclick  = needsPro('Wind and line bias', $('chWind').onclick);
   $('chTacks').onclick = needsPro('Tacks and laylines', $('chTacks').onclick);
   $('chMark').onclick  = needsPro('Mark 1 and course', $('chMark').onclick);
   $('racesBtn').onclick = needsPro('Saved races and replay', openRaces);
   $('rvGpx').onclick   = needsPro('GPX export', () => { if (rv.r) exportGpx(rv.r); });
   $('loadClubBtn').onclick = needsPro('Club start lines', () => { if (!L.locked) openSheet(); });
   Upgrade sheet: $('proPromo').onchange = proPromoCheck; $('proRedeem').onclick = proRedeem;
   Race map: draw laylines, lift/header track and the shift strip only if isPro().
   Startup: proInit(); addEventListener('online', () => proRefresh(false));
*/
