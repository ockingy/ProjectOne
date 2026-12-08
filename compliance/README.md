# SailHack compliance log

This folder is SailHack's record of how it protects personal data and keeps its systems secure. It is written for a one-person UK business. Git history is the audit trail: every change here is dated and signed by a commit, so **commit after every review, incident or request**.

**Last full review:** not yet done (first review due before Pro goes live).

## What applies to SailHack

| Framework | Applies? | Why |
|---|---|---|
| **UK GDPR + Data Protection Act 2018** | Yes | SailHack is a UK controller holding customers' email addresses and account data. |
| **EU GDPR** | Yes, for customers in Ireland | SailHack offers its service to people in the EU. See the EU representative note in [04-dpia-screening.md](04-dpia-screening.md#4-eu-representative-article-27-eu-gdpr). |
| **PECR** (UK marketing email and cookie rules) | Yes | Tips-and-offers emails need opt-in consent and an unsubscribe link. The app stores data on the phone (`localStorage`, offline cache) only to make it work, which is exempt from cookie consent. |
| **ICO data protection fee** | Yes | Tier 1 (micro), £52 a year, or £47 by direct debit. Pay or renew at [ico.org.uk/fee](https://ico.org.uk/fee). |
| **Cyber Essentials** | Voluntary, recommended | A UK government-backed self-assessment (about £320 + VAT for micro organisations). It answers "is SailHack secure?" for customers, clubs and partners such as the UKHO. See [07-cyber-essentials.md](07-cyber-essentials.md). |
| **ISO 27001** | Voluntary, not pursued | Certification costs thousands a year and is built for organisations with staff. The Cyber Essentials controls and this log cover the parts of it that matter at SailHack's size. Revisit if a partner asks for it. |
| **HIPAA** | No | HIPAA only covers US health providers, health plans, clearinghouses and their business associates. SailHack holds no health data. |

## The documents

| File | What it is | Update when |
|---|---|---|
| [01-record-of-processing.md](01-record-of-processing.md) | What personal data SailHack holds, why, the legal basis, and where it goes (UK GDPR Article 30 record) | Any new data field, feature or provider |
| [02-subprocessors.md](02-subprocessors.md) | Every outside company that touches personal data, with its contract and transfer terms | A provider is added, removed or changes terms |
| [03-retention.md](03-retention.md) | How long each kind of data is kept and what deletes it | Retention changes or a new data store |
| [04-dpia-screening.md](04-dpia-screening.md) | Why a full impact assessment isn't needed, legitimate interests check, children, EU representative | A high-risk feature is planned (see the triggers in the file) |
| [05-breach-log.md](05-breach-log.md) | What to do in a data breach, and the log of every incident and near miss | Any incident, even a minor one |
| [06-data-requests.md](06-data-requests.md) | How to handle "send me my data" and "delete my data", and the request log | Every request |
| [07-cyber-essentials.md](07-cyber-essentials.md) | Security controls checklist mapped to Cyber Essentials | Quarterly check, and before applying |
| [08-annual-review.md](08-annual-review.md) | Yearly and quarterly checklist, with a log of each review | Every review |

The customer-facing privacy notice is [`privacy.html`](../privacy.html).

## Not legal advice

These documents are a practical starting point, written from the code in this repository and the regulators' published guidance as of December 2026. Have a solicitor or data protection adviser look over the privacy notice and the EU representative decision before launch.
