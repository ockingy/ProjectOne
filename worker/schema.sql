-- SailHack licence database (Cloudflare D1). DRAFT for the paywall plan.
-- Personal data held: email address, password hash, terms and marketing consent, sign-ins, and the billing country of Pro orders
-- (Paddle addresses only, to check who may buy). No names, cards or other locations. Stored in the EU (D1 jurisdiction eu).
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, status TEXT NOT NULL, paid_until INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS logins (link TEXT PRIMARY KEY, account_id TEXT NOT NULL, code TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices (session TEXT PRIMARY KEY, account_id TEXT NOT NULL, device TEXT, last_seen INTEGER NOT NULL, pending_tx TEXT);
-- Promo codes. kind: 'discount' (Paddle discount), 'trial' (first month free), 'comp' (free Pro, no payment).
-- plan: 'year', 'month' or NULL for either. grant_days: comp length in days, NULL = never ends.
CREATE TABLE IF NOT EXISTS promos (code TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, plan TEXT,
  paddle_discount_id TEXT, grant_days INTEGER, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, expires INTEGER,
  active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS grants (account_id TEXT NOT NULL, promo TEXT NOT NULL, until INTEGER, created INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (account_id, promo));
-- Free Pro trial: one per account, started from the app after the email is confirmed.
CREATE TABLE IF NOT EXISTS trials (account_id TEXT PRIMARY KEY, started INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS subs_acc ON subs (account_id);
CREATE INDEX IF NOT EXISTS dev_acc ON devices (account_id);
-- Passwords for required sign-in (auth.js). Separate table so the schema can be re-run safely.
CREATE TABLE IF NOT EXISTS passwords (account_id TEXT PRIMARY KEY, hash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
  terms_version INTEGER NOT NULL, terms_at INTEGER NOT NULL, marketing INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0);
-- Paddle: the customer made for each account at first checkout, and what each subscription is (yearly or monthly, renewing or not).
CREATE TABLE IF NOT EXISTS paddle_customers (account_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS paddle_subs (sub_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, customer_id TEXT, interval TEXT,
  renews INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
-- Paid transactions that used a promo code, so a code is counted once per payment.
CREATE TABLE IF NOT EXISTS promo_uses (tx_id TEXT PRIMARY KEY, code TEXT NOT NULL);
-- Who can buy Pro (index.js countryGate): billing country per Paddle address, and each order cancelled or refunded
-- because its billing country isn't allowed (the audit trail; deleted with the account).
CREATE TABLE IF NOT EXISTS billing_countries (address_id TEXT PRIMARY KEY, country TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS country_blocks (id TEXT PRIMARY KEY, account_id TEXT, country TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL);
