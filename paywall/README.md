# SailHack Pro paywall (draft, not wired in)

Illustrates the code in the paywall plan. Nothing here is loaded by the live app, and `worker/` is not deployed.

| Path | What it is |
|---|---|
| `worker/src/index.js` | Cloudflare Worker at `api.sailhack.com`: Paddle checkout + webhook, email sign-in, signed licence tokens, promo codes |
| `worker/schema.sql` | D1 tables (email is the only personal data) |
| `worker/wrangler.toml` | Worker config; Paddle sandbox by default |
| `worker/make-keys.mjs` | Makes the ECDSA P-256 signing key pair |
| `paywall/pro.js` | Client code to paste into `app/index.html`: verify token offline, `isPro()`, `needsPro()`, email sign-in, free trial, refresh |
| `paywall/pro-sheet.html` | Upgrade / restore / promo-code sheet markup |

## Setting it up (Paddle sandbox first)
The app side is built into `app/index.html` (upgrade sheet, PRO badges, SETTINGS plan card) and `checkout.html` (Paddle's payment page). The gates are behind `PAYWALL_ON` in `app/index.html`; add `?paywall=1` to the address to preview them on one phone (`?paywall=0` to stop).
1. Paddle sandbox: product "SailHack Pro" with four prices in GBP, tax included: 21.99 yearly, 3.99 monthly, and the same two with a 7-day free trial (PRICE_YEAR_TRIAL, PRICE_MONTH_TRIAL). A first subscription gets the trial price; the card is taken at checkout and charged when the trial ends.
2. Developer tools > Authentication: an API key (GitHub secret `PADDLE_API_KEY`) and a client-side token (`PADDLE_CLIENT_TOKEN` in `worker/wrangler.toml`, not secret).
3. Developer tools > Notifications: a webhook to `https://api.sailhack.com/webhook/paddle` for `subscription.*` and `transaction.completed`; its secret is the GitHub secret `PADDLE_WEBHOOK_SECRET`.
4. Checkout > Checkout settings: default payment link `https://sailhack.com/checkout.html` (the domain must be approved).
5. Put the three `pri_` ids in `worker/wrangler.toml`, run Deploy licence worker, then test with Paddle's test cards.
6. Going live: switch `PADDLE_API` to `https://api.paddle.com`, use live ids, token and secrets, and set `PAYWALL_ON = true`.

How it fits together: the signed-in app calls `POST /checkout` with its session; the Worker makes (or finds) the Paddle customer for the account's email, creates a transaction with the account id in `custom_data`, and returns its checkout URL. Paddle's webhooks write `subs`; the app polls `/licence` for up to 20 s after `?checkout=done` and picks up the Pro token. SETTINGS shows the plan from `POST /plan` and opens Paddle's customer portal (`POST /billing`) to manage or cancel. Deleting an account cancels its subscriptions at the end of the paid period.

## Who can buy Pro
Pro is sold to billing addresses in the UK, Jersey, Guernsey, the Isle of Man and the EU 27 (`ALLOWED_COUNTRIES` in `worker/wrangler.toml`). Paddle has no setting for this, so SailHack does it twice: `checkout.html` closes Paddle's checkout as soon as another billing country is entered (before the card step), and the Worker's webhook (`countryGate` in `worker/src/index.js`) cancels any subscription from elsewhere at once, never turns Pro on for it, refunds a paid order in full, emails the buyer and logs it in `country_blocks`. The rule follows the billing address, not where the phone is. The EU is included because the EU Geo-blocking Regulation doesn't let a seller serve Ireland but refuse other EU buyers. Where SailHack works is stated on the pricing page and in the terms (both `#where`), on the upgrade sheet and at sign-up.

## Promo codes
**Tester codes (free Pro, one account each):** sign in with an email listed in the `ADMIN_EMAILS` GitHub secret, then SETTINGS > TESTER CODES > MAKE A ONE-TIME CODE. Share it, see who used it, and turn it off there. Codes are made on the server and never appear in this public repo or its logs.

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
Run them with `npx wrangler d1 execute sailhack-eu --remote --command "..."`. A code can be shared as a link: `https://sailhack.com/?promo=SAIL20`.

## Accounts and the free trial
Everyone signs in (email and password) before the app opens. There is no free tier: a signed-in account without Pro sees only the Pro sheet and SETTINGS until it starts the trial, a plan or a code. On a new phone, signing in restores Pro. The free trial is 7 days, card first, on either plan: it is set on the Paddle trial prices, and an account gets it only on its first subscription. (The old no-card trial in the `trials` table is retired; any still running end after `TRIAL_DAYS`.)
