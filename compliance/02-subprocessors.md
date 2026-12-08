# 02. Subprocessors and other recipients

Every outside company that handles SailHack's personal data. For each one, keep a link to (or a saved PDF of) the signed or accepted data processing agreement (DPA). "Accepted" is enough for these providers: their DPA is part of their online terms.

**Last checked:** December 2026 (☐ Oliver to tick each box once the DPA is confirmed in the provider's dashboard)

| Provider | Role | What it handles | Where | Contract | Transfer safeguard | Checked |
|---|---|---|---|---|---|---|
| **Cloudflare, Inc.** (US) | Processor | API (Workers), database (D1, EU jurisdiction), file storage (R2: tide data only, no personal data), rate limiting | Database stored in the EU; Workers run at Cloudflare's nearest data centre, which can be outside the UK | Cloudflare Data Processing Addendum, part of the self-serve subscription agreement | Cloudflare is certified to the EU-US Data Privacy Framework and its UK Extension (UK-US data bridge); its DPA also includes standard contractual clauses and the UK Addendum | ☐ |
| **Resend** (US) | Processor | Email address and the contents of sign-in and reset code emails | US by default (☐ check whether an EU sending region is available on your plan, and use it if so) | Resend DPA (☐ accept it in the dashboard and save a copy) | ☐ Check whether Resend is on the Data Privacy Framework list; if not, rely on the standard contractual clauses and UK Addendum in its DPA | ☐ |
| **Paddle.com Market Ltd** (UK) | **Independent controller** as merchant of record, and processor for the customer and subscription ids it sends SailHack | Buyer name, email, payment details, billing address, tax data | UK, with Paddle's own subprocessors | Paddle seller terms and buyer terms; Paddle's privacy notice covers buyers | Paddle's responsibility as controller | ☐ |
| **GitHub, Inc.** (US, Microsoft) | Processor | Website hosting logs (IP addresses) for sailhack.com; source code (no customer data) | US | GitHub Data Protection Agreement, part of the GitHub terms | Data Privacy Framework (Microsoft is certified) and standard contractual clauses | ☐ |
| **Mailbox provider for hello@sailhack.com** (☐ name it) | Processor | Support emails | ☐ | ☐ | ☐ | ☐ |

## Not subprocessors (no personal data shared)

- **UK Hydrographic Office (ADMIRALTY API):** SailHack's GitHub workflow fetches tide data; no user data is sent.
- **Copernicus Marine Service, Marine Institute (Ireland), OpenStreetMap:** data sources only; fetched by GitHub workflows, not by users' phones.

## Adding a new provider

Before you send any personal data to a new provider:
1. Read where it stores data and whether it has a DPA. Accept or sign the DPA and save a copy.
2. If data leaves the UK, record the transfer safeguard (adequacy, UK-US data bridge, or IDTA / UK Addendum).
3. Add a row above and update [01](01-record-of-processing.md) and the privacy notice ([`privacy.html`](../privacy.html), "Who we share it with").
4. Commit with a message like `compliance: add <provider>`.
