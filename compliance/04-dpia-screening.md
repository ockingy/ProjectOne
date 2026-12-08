# 04. Impact assessment screening and other assessments

## 1. Do we need a full DPIA?

A data protection impact assessment is required for processing "likely to result in a high risk". The ICO's screening list, applied to SailHack (December 2026):

| ICO high-risk indicator | SailHack |
|---|---|
| Large-scale profiling, automated decisions with legal effects | No |
| Special category or criminal offence data | No |
| Systematic monitoring, including location tracking | No on the servers. GPS is used on the phone and never sent to SailHack |
| New technologies (AI, biometrics) | No |
| Data matching or combining datasets | No |
| Invisible processing (data from third parties) | No. Paddle only sends ids for people who bought |
| Denial of a service based on data | No |
| Children or vulnerable people as a target | Not targeted. See section 3 |
| Large scale | No: email-only accounts, small UK and Ireland customer base |

**Result:** no full DPIA needed. Signed: ☐ Oliver King, date ☐

**Redo this screening before any of these:** sending GPS tracks or race data to the server (for example fleet tracking, leaderboards or sharing races between boats); adding analytics, ads or third-party SDKs; a club or team feature where one person sees others' data; anything aimed at junior sailors; any AI feature that uses user data.

## 2. Legitimate interests check (for P6 security and P7 hosting)

- **Purpose:** keep accounts safe from password guessing and code spam, keep the service up, serve the website.
- **Necessity:** rate limiting needs the caller's IP address; there is no less intrusive way. Hosting logs are created by the host.
- **Balance:** IP addresses are held for seconds (rate limits) or by the host for its standard short period, never combined with account data or used for marketing. Users expect a sign-in service to be protected. Low impact, so the interest is not overridden.

## 3. Children

SailHack is not aimed at children, but junior sailors (under 13) might use a start timer. The ICO's Children's code (Age appropriate design code) applies to online services "likely to be accessed" by children.

**Decision (Oliver, 8 December 2026): 13 and over.** The terms and privacy notice say users must be 13 or over (the UK age for consenting to online services). SailHack has no profiling, no social features, no ads and no data sharing beyond what runs the account, and GPS stays on the phone, so it already meets the code's main defaults (high privacy by default, no nudges, location off the server). The privacy notice says 13+. ☐ Add it to `terms.html` section 2 next time the terms change (that needs a `TERMS_VERSION` bump, so users agree again).

## 4. EU representative (Article 27 EU GDPR)

SailHack is UK-based and sells to people in Ireland, so EU GDPR Article 27 asks it to appoint a representative in Ireland, **unless** the processing is occasional, low risk, and doesn't include large-scale special category data.

- **For the exemption:** the data is minimal (email, password hash, plan), low risk, no special category data.
- **Against:** selling subscriptions to Irish customers is ongoing, not "occasional". Regulators read "occasional" narrowly.

**Recommendation:** appoint a representative in Ireland before taking Irish payments at volume. Commercial representative services for small businesses cost roughly £100 to £300 a year. Then add their name and address to the privacy notice. If you choose to rely on the exemption instead, record the reasoning and date here.

Decision: ☐ appoint (provider: ☐, date: ☐) / ☐ rely on the exemption (date: ☐)
