# 03. Retention schedule

UK GDPR says keep personal data no longer than needed. This table says how long each kind of data is kept, and what actually deletes it, so the privacy notice can be checked against the code.

| Data | Kept for | What deletes it | Status |
|---|---|---|---|
| Account, password hash, terms agreement, marketing choice | Until the user deletes their account | SETTINGS → Account → DELETE MY ACCOUNT (`/account/delete` in `worker/src/auth.js`): cancels any Paddle subscription, then deletes rows in `passwords`, `devices`, `logins`, `grants`, `trials`, `subs`, `paddle_customers`, `paddle_subs` and `accounts` | Done |
| Accounts with no sign-in for 3 years | Proposed: deleted after a warning email 30 days before | A scheduled Worker job (not built) | ☐ To build. Until then, review dormant accounts at the yearly review in [08](08-annual-review.md) |
| Accounts that never confirmed their email | Proposed: 30 days | Same scheduled job | ☐ To build |
| Email sign-in and reset codes | Until they expire | Deleted whenever any phone signs in (`addDevice` in `worker/src/index.js`), and all of an account's codes on success | Done |
| Signed-in phones (`devices`) | 90 days after last seen (`SESSION_DAYS`) | Same tidy-up in `addDevice`; also on sign-out, password change and "sign out other phones" | Done |
| Database backups | Up to 30 days | Cloudflare D1 Time Travel keeps a point-in-time history (30 days on the paid Workers plan, 7 on free), so deleted rows can survive in it that long. Do not restore a backup over a deletion: re-run any deletions made since the restore point | Platform default |
| Rate-limit counters (IP addresses) | 60 seconds | Cloudflare | Platform default |
| Worker logs | Not stored, if Workers Logs is off. Live tail only | ☐ Check in Cloudflare dashboard → Workers → sailhack-api → Logs | ☐ Check |
| Support emails | 2 years after the last message | Manual, at the yearly review | Manual |
| Data request and breach records | 6 years (evidence of compliance) | Manual | Manual |
| Payment and tax records | Paddle's retention (controller) | Paddle | n/a |
| Old US database `sailhack` | Delete once the EU copy is confirmed | `.github/workflows/delete-old-db.yml` (manual, type DELETE) | ☐ Run it if it hasn't been run yet, and note the date in [08](08-annual-review.md) |
| On-phone data (tracks, marks, settings) | Until the user clears it | The user. Not held by SailHack | n/a |
