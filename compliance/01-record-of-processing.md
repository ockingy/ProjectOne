# 01. Record of processing activities

UK GDPR Article 30. Small organisations are partly exempt from keeping this record, but SailHack keeps one because it is the basis for everything else in this folder and the ICO expects it on request.

**Controller:** Oliver King, trading as SailHack, United Kingdom. Contact: hello@sailhack.com.
**ICO registration number:** _add once paid_ (☐ Oliver to add)
**Data protection lead:** Oliver King (no DPO required: SailHack is not a public body and does not do large-scale monitoring or special category processing).
**Last checked against the code:** December 2026, `worker/schema.sql`, `worker/src/auth.js`, `worker/src/index.js`, `app/index.html`.

## Processing activities

| # | Activity | People | Personal data | Purpose | Legal basis | Stored where | Shared with | Kept for |
|---|---|---|---|---|---|---|---|---|
| P1 | Accounts and sign-in | Users | Email address; password hash (PBKDF2-SHA256, salted); terms version and time agreed; failed sign-in count and lock time; 6-digit email codes | Run the account the app needs, and meet the UKHO licence requirement that users sign in with a password and accept terms | Contract (Art 6(1)(b)) | Cloudflare D1 `sailhack-eu` (EU jurisdiction): tables `accounts`, `passwords`, `logins` | Cloudflare (host), Resend (sends the code emails) | Until the account is deleted. Codes: deleted once expired. See [03](03-retention.md) |
| P2 | Signed-in phones | Users | Session id; browser user agent (first 64 characters, e.g. phone model and browser version); last seen time | Show the user their signed-in phones, enforce the 3-phone limit, sign out stale phones | Contract | D1 table `devices` | Cloudflare | 90 days after the phone was last seen, or sooner when signed out |
| P3 | Subscriptions and trials | Users who start a trial or buy Pro | Paddle customer id and subscription id; plan, renewal state and paid-until date; trial start; promo codes used and free-Pro grants; billing country of each Pro order (from Paddle), and a record of any order cancelled or refunded because its country isn't allowed | Unlock Pro, honour trials and promo codes, and only sell Pro where SailHack is offered | Contract | D1 tables `subs`, `paddle_customers`, `paddle_subs`, `trials`, `grants`, `promo_uses`, `billing_countries`, `country_blocks` | Paddle (as merchant of record, see note below) | Until the account is deleted. `promo_uses` keeps only Paddle transaction ids, and `billing_countries` only a Paddle address id and country code, neither linked to an account |
| P4 | Payments, invoices, tax and refunds | Buyers | Name, email, card or wallet details, billing country and postcode, IP address, VAT number if given | Take payment and handle refunds and tax | Paddle is the merchant of record and the **controller** for this data under its own buyer terms and privacy notice. SailHack only receives the ids in P3 | Paddle | — | Paddle's own retention (tax law: typically 6 years and more) |
| P5 | Tips and offers emails | Users who ticked the box | Email address; marketing yes/no and when (`passwords.marketing`, `terms_at`) | Send product news and offers | Consent (Art 6(1)(a)) and PECR reg 22 | D1 | Resend (when sending starts) | Until the user withdraws consent or deletes the account. **Not sent yet**: before the first send, add an unsubscribe link and a way to switch it off in SETTINGS |
| P6 | Security and abuse prevention | Anyone calling the API | IP address (used in memory for rate limiting, not stored in D1); request logs | Stop password guessing, code spam and abuse | Legitimate interests (Art 6(1)(f)); see [04](04-dpia-screening.md) | Cloudflare (rate-limit counters, platform logs) | Cloudflare | Rate-limit counters: 60 seconds. Cloudflare platform logs: Cloudflare's own short retention (☐ check Workers Logs is off, or set to the shortest retention) |
| P7 | Website and app hosting | Visitors to sailhack.com | IP address, user agent, pages requested (web server logs) | Serve the website and app files | Legitimate interests | GitHub Pages | GitHub | GitHub's own retention |
| P8 | Support email | People who email hello@sailhack.com | Email address, message contents, anything they choose to send | Answer questions, refunds and data requests | Legitimate interests / contract | Mailbox provider (☐ Oliver to name it in [02](02-subprocessors.md)) | — | 2 years after the conversation ends, except data request records (see [06](06-data-requests.md)) |
| P9 | On-phone data | Users | GPS positions, race tracks, start lines, marks, settings, learned tidal data, the licence token | Run the app | Not processed by SailHack: it stays on the user's phone and is never sent to SailHack's servers | The phone (`localStorage`, cache) | — | Until the user clears it |

## Data SailHack does not collect

No names (except what Paddle holds as controller), no postal addresses, no card numbers, no location history on servers, no analytics or advertising trackers, no special category data (health, etc.), no children's data knowingly (see [04](04-dpia-screening.md#3-children)).

## Security measures (Article 32 summary)

HTTPS everywhere; passwords hashed with salted PBKDF2-SHA256 (100,000 iterations) and never logged; 10 wrong passwords lock an account for 15 minutes; per-IP rate limits on sign-in and email routes; email confirmed by a single-use code; licence tokens signed with a private key held as a Cloudflare secret; personal data held in the EU; access to Cloudflare, Paddle, Resend and GitHub protected by MFA (see [07](07-cyber-essentials.md)).
