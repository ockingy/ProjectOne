# 05. Breach playbook and incident log

A personal data breach is any security incident that leads to personal data being lost, destroyed, changed, disclosed or accessed without permission. It includes accidents (for example emailing the wrong person) as well as attacks.

## If something happens

**Hour 0: contain it**
1. Write down the time you found it. The 72-hour clock starts when you become aware.
2. Stop the leak: rotate the affected secret (`wrangler secret put ...`, Paddle, Resend, Cloudflare and GitHub API tokens), revoke the session, take the route offline, or roll back the deploy.
3. If sessions may be exposed, sign everyone out: `DELETE FROM devices` in D1 (users sign in again; Pro stays on via their licence token until it expires).
4. If the licence signing key (`SIGNING_JWK`) leaked, make a new key pair with `worker/make-keys.mjs` and ship the new public key in the app.

**Within 24 hours: assess it.** Fill in a row in the log below. What data, how many people, how likely is harm? Use the risk guide:

| Risk | Example | Tell the ICO? | Tell users? |
|---|---|---|---|
| Unlikely to harm anyone | A test email sent to the wrong address with no personal data; an exposed key rotated before any use, with logs showing no access | No, just log it | No |
| Some risk | Email addresses exposed; password hashes exposed (users should change passwords) | **Yes, within 72 hours** | Usually yes, as a precaution |
| High risk | Email addresses plus passwords readable, or account takeover | **Yes, within 72 hours** | **Yes, without delay** |

**Within 72 hours: report it if needed.** Report online at [ico.org.uk/for-organisations/report-a-breach](https://ico.org.uk/for-organisations/report-a-breach/) or call the ICO helpline (0303 123 1113). You can report what you know and add more later. For an incident affecting customers in Ireland, also consider the Irish Data Protection Commission (or your EU representative will help, if appointed).

**Telling users:** plain email saying what happened, what data, what you've done, what they should do (for example change their password), and how to contact you.

**Afterwards:** fix the cause, update [07](07-cyber-essentials.md) if a control was missing, and commit.

## Incident log

Log **every** incident and near miss, even ones you don't report. "None this quarter" at each quarterly review is evidence too.

| # | Found (date, time) | What happened | Data and people affected | Risk | Reported to ICO? (date, ref) | Users told? | Fix | Closed |
|---|---|---|---|---|---|---|---|---|
| — | — | No incidents recorded yet | — | — | — | — | — | — |
