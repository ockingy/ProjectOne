# 06. Data subject requests

People can ask SailHack to see, correct, delete or move their data, or object to its use. Answer **within one calendar month** of receiving the request (it can be extended by two more months for complex requests, but tell them within the first month). It is free.

## How to handle one

1. **Log it** in the table below the day it arrives, from any channel (email, Paddle receipt reply, social media).
2. **Check it's them.** Reply to the email address on the account. If the request comes from another address, ask them to send it from the account's address, or to confirm a code you send there. Don't ask for more ID than that.
3. **Do it:**

| Request | What to do |
|---|---|
| **Copy of my data** (access) | Run the export query below and send the result as a file, with a short note: what each field means, why it's held (see [01](01-record-of-processing.md)), who it's shared with ([02](02-subprocessors.md)), and how long it's kept ([03](03-retention.md)). Mention that payment data is held by Paddle and that GPS and race data never leave their phone. |
| **Delete my data** (erasure) | Point them to SETTINGS → Account → DELETE MY ACCOUNT, or do it for them: cancel any subscription in Paddle, then run the delete queries below. Delete the support emails too unless needed for an open refund. Tell them backups clear within 30 days. Paddle keeps payment records under its own legal duties. |
| **Correct my data** (rectification) | Email address change: update `accounts.email` after confirming both addresses. |
| **Stop emailing me** (objection / consent withdrawn) | `UPDATE passwords SET marketing = 0 WHERE account_id = ?` |
| **Data portability** | Same as the copy, in JSON. |

4. **Reply** and log the date closed.

### Export query (D1)

```sh
npx wrangler d1 execute sailhack-eu --remote --json --command "
SELECT a.id, a.email, a.created, p.verified, p.terms_version, p.terms_at, p.marketing,
       (SELECT json_group_array(json_object('device', device, 'last_seen', last_seen)) FROM devices WHERE account_id = a.id) AS devices,
       (SELECT json_group_array(json_object('status', status, 'paid_until', paid_until)) FROM subs WHERE account_id = a.id) AS subs,
       (SELECT started FROM trials WHERE account_id = a.id) AS trial_started,
       (SELECT json_group_array(json_object('promo', promo, 'until', until)) FROM grants WHERE account_id = a.id) AS grants,
       (SELECT customer_id FROM paddle_customers WHERE account_id = a.id) AS paddle_customer,
       (SELECT json_group_array(json_object('country', country, 'action', action, 'at', at)) FROM country_blocks WHERE account_id = a.id) AS country_blocks
FROM accounts a LEFT JOIN passwords p ON p.account_id = a.id WHERE a.email = 'PERSON@EXAMPLE.COM'"
```

Leave the password hash out of exports.

### Delete queries (D1)

Only after cancelling their Paddle subscription. Replace `ACCOUNT_ID`.

```sh
for t in passwords devices logins grants trials subs paddle_customers paddle_subs country_blocks; do
  npx wrangler d1 execute sailhack-eu --remote --command "DELETE FROM $t WHERE account_id = 'ACCOUNT_ID'"
done
npx wrangler d1 execute sailhack-eu --remote --command "DELETE FROM accounts WHERE id = 'ACCOUNT_ID'"
```

## Request log

Keep only what's needed to show the request was handled: no copies of exported data.

| # | Received | Type | From (account id, not email) | Identity checked | Due (1 month) | Closed | Notes |
|---|---|---|---|---|---|---|---|
| — | — | No requests yet | — | — | — | — | — |
