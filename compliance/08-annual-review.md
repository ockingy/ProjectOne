# 08. Review calendar and log

## Every quarter (15 minutes)

- [ ] Incidents: anything to add to [05](05-breach-log.md)? If none, write "none" in the log below.
- [ ] Data requests: all answered within a month? ([06](06-data-requests.md))
- [ ] Security updates: phone, laptop, browser and router up to date; nothing unsupported ([07](07-cyber-essentials.md) section 4).
- [ ] Dependabot or GitHub security alerts on the repo: none open.
- [ ] Who has access: Cloudflare, Paddle, Resend, GitHub, domain registrar, mailbox. Only you, MFA on, no old API tokens.

## Every year (1 to 2 hours, and before Pro launch)

- [ ] **ICO fee** paid or renewed (£52, or £47 by direct debit). Registration number recorded in [01](01-record-of-processing.md).
- [ ] [01](01-record-of-processing.md) still matches the code: compare against `worker/schema.sql` and any new features.
- [ ] [02](02-subprocessors.md): DPAs still current; any new providers; any provider changed where it stores data.
- [ ] [03](03-retention.md): dormant accounts and old support emails cleared.
- [ ] [04](04-dpia-screening.md): any new feature that hits a DPIA trigger? EU representative still in place?
- [ ] Privacy notice ([`privacy.html`](../privacy.html)) still accurate; update its date if changed.
- [ ] Restore test: restore a D1 Time Travel point into a scratch database and check it opens.
- [ ] Cyber Essentials: renew the certificate (it lasts 12 months) once you have one.
- [ ] Commit with `compliance: yearly review <date>`.

## Review log

| Date | Type | Done by | Findings and actions |
|---|---|---|---|
| 2026-12-08 | One-off | Oliver King | Old US database `sailhack` deleted after the EU copy `sailhack-eu` was checked. Personal data now held only in the EU. First full review due before Pro goes live |
