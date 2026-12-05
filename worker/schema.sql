-- SailHack licence database (Cloudflare D1). DRAFT for the paywall plan.
-- Personal data held: email address only. No names, cards or locations.
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, status TEXT NOT NULL, paid_until INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS logins (link TEXT PRIMARY KEY, account_id TEXT NOT NULL, code TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices (session TEXT PRIMARY KEY, account_id TEXT NOT NULL, device TEXT, last_seen INTEGER NOT NULL, pending_tx TEXT);
CREATE TABLE IF NOT EXISTS clubs (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, seats INTEGER NOT NULL,
  season_end INTEGER NOT NULL, admin_account TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, lines_json TEXT);
CREATE TABLE IF NOT EXISTS club_members (club_id TEXT NOT NULL, account_id TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (club_id, account_id));
CREATE INDEX IF NOT EXISTS subs_acc ON subs (account_id);
CREATE INDEX IF NOT EXISTS dev_acc ON devices (account_id);
