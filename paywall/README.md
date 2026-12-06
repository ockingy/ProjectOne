# SailHack Pro paywall (draft, not wired in)

Illustrates the code in the paywall plan. Nothing here is loaded by the live app, and `worker/` is not deployed.

| Path | What it is |
|---|---|
| `worker/src/index.js` | Cloudflare Worker at `api.sailhack.com`: Paddle checkout + webhook, email sign-in, signed licence tokens, promo codes |
| `worker/schema.sql` | D1 tables (email is the only personal data) |
| `worker/wrangler.toml` | Worker config; Paddle sandbox by default |
| `worker/make-keys.mjs` | Makes the ECDSA P-256 signing key pair |
| `paywall/pro.js` | Client code to paste into `index.html`: verify token offline, `isPro()`, `needsPro()`, email sign-in, free trial, refresh |
| `paywall/pro-sheet.html` | Upgrade / restore / promo-code sheet markup |

## Setting it up (when ready)
1. Paddle: create a sandbox account, a product "SailHack Pro" with three prices (GBP 19.99 yearly, 2.99 monthly, and 2.99 monthly with a 1-month free trial for the first-month-free code), an API key and a webhook to `https://api.sailhack.com/webhook/paddle` for `subscription.*` and `transaction.completed`.
2. `cd worker && npx wrangler d1 create sailhack` then put the id in `wrangler.toml`; `npx wrangler d1 execute sailhack --remote --file schema.sql`.
3. `node make-keys.mjs`; `npx wrangler secret put SIGNING_JWK` (private), paste the public JWK into `PRO_PUBLIC_JWK` in `pro.js`.
4. `npx wrangler secret put PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `RESEND_API_KEY`; `npx wrangler deploy`.
5. Paste `pro.js` and the sheet into `index.html`, wrap the Pro handlers with `needsPro(...)`, call `proInit()` at startup and `proRaceStart()` / `proRaceEnd()` from the race handlers. Bump `CACHE` in `sw.js`.
6. Add `privacy.html` and `terms.html`, test end to end in the Paddle sandbox, then switch `PADDLE_API` to live.

The service worker already ignores other origins, so calls to `api.sailhack.com` are never cached.

## Promo codes
Every code lives in the `promos` table. Percentage discounts are made in Paddle first (Catalog > Discounts), then listed here with their `dsc_` id.

```sql
-- 20% off the first year (Paddle discount: 20%, restricted to the yearly price, not recurring)
INSERT INTO promos (code, kind, label, plan, paddle_discount_id) VALUES ('SAIL20', 'discount', '20% off your first year', 'year', 'dsc_...');
-- 50% off the first year
INSERT INTO promos (code, kind, label, plan, paddle_discount_id) VALUES ('HALFYEAR', 'discount', '50% off your first year', 'year', 'dsc_...');
-- 50% off the first month (Paddle discount: 50%, restricted to the monthly price, not recurring)
INSERT INTO promos (code, kind, label, plan, paddle_discount_id) VALUES ('HALFMONTH', 'discount', '50% off your first month', 'month', 'dsc_...');
-- First month free (uses the trial price; card taken, first charge after a month), max 500 uses, ends 31 May 2027
INSERT INTO promos (code, kind, label, plan, max_uses, expires) VALUES ('FIRSTFREE', 'trial', 'First month free', 'month', 500, 1811807999000);
-- Free Pro that never ends, one per friend or tester
INSERT INTO promos (code, kind, label, max_uses) VALUES ('FRIEND-7K2M', 'comp', 'Free SailHack Pro, with thanks', 1);
-- Turn a code off (for a comp code this also ends free Pro for everyone who used it) / revoke one person's free Pro
UPDATE promos SET active = 0 WHERE code = 'SAIL20';
UPDATE grants SET revoked = 1 WHERE promo = 'FRIEND-7K2M';
```
Run them with `npx wrangler d1 execute sailhack --remote --command "..."`. A code can be shared as a link: `https://sailhack.com/?promo=SAIL20`.

## Accounts and the free trial
No account is needed for the free tools (timer, line ping, distance to line). The account (an email address, confirmed by a one-time link or 6-digit code) is created when a sailor starts the free trial, buys, restores, or uses a promo code. The trial is `TRIAL_DAYS` (14) days, held by the Worker in the `trials` table, one per account, and ends on its day with no grace period. A new email gets a new trial; that is accepted.
