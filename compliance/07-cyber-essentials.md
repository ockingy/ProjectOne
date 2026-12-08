# 07. Security controls and Cyber Essentials readiness

[Cyber Essentials](https://www.ncsc.gov.uk/cyberessentials/overview) is the UK government-backed baseline certificate, run by IASME. For a micro organisation it is a self-assessment questionnaire, marked by a certification body, costing about **£320 + VAT** a year. It also suits the UKHO licence and any club or partner that asks "how do you keep data safe?".

Assessments started on or after **27 April 2026** use the **Danzell** question set (Requirements for IT Infrastructure v3.3). Two rules in it are **automatic fails**:
- **MFA must be on for every cloud service that supports it**, for every user.
- **High and critical security updates must be installed within 14 days** of release.

## 1. Scope

Cyber Essentials covers every device and cloud service used to run the business. For SailHack:

| In scope | Notes |
|---|---|
| Laptop or desktop used for development and admin | ☐ name, OS and version |
| Phone used for admin, email or MFA (including Termux use) | ☐ model, OS and version |
| Home or office router | ☐ model |
| Cloud services: Cloudflare, GitHub, Paddle, Resend, domain registrar, mailbox for hello@sailhack.com, Apple / Google account on the phone, password manager | All need MFA |

Out of scope: customers' phones (SailHack doesn't manage them).

## 2. Checklist

Tick each line, and note the date. Fix every ☐ before you apply.

### Firewalls
- [ ] Router admin password changed from the default, and remote admin off.
- [ ] Laptop firewall on (Windows Defender Firewall / macOS firewall).
- [ ] No ports forwarded on the router (or each one written down with its reason).

### Secure configuration
- [ ] Laptop and phone lock with a PIN, password or biometric, and lock after a few minutes idle.
- [ ] Auto-run of USB and downloads is off; unused software and browser extensions removed.
- [ ] Default and guest accounts disabled.
- [ ] Laptop disk encrypted (BitLocker / FileVault) and phone encryption on (on by default with a PIN).

### Security update management
- [ ] Automatic updates on for the OS, browser, and apps on laptop and phone.
- [ ] Nothing out of support (old OS versions, old phones that no longer get updates).
- [ ] Repository dependencies: turn on **Dependabot alerts and security updates** in GitHub (Settings → Code security). Pin GitHub Actions to current major versions.
- [ ] High and critical updates installed within 14 days (check at the quarterly review).

### User access control
- [ ] **MFA on every service**, preferably with an authenticator app or passkey rather than SMS:
  - [ ] Cloudflare
  - [ ] GitHub
  - [ ] Paddle
  - [ ] Resend
  - [ ] Domain registrar for sailhack.com
  - [ ] Mailbox for hello@sailhack.com
  - [ ] Apple / Google account
  - [ ] Password manager
- [ ] A password manager holds a unique password for every service.
- [ ] Day-to-day laptop account is not an administrator.
- [ ] API tokens are least privilege: the `CLOUDFLARE_API_TOKEN` GitHub secret is limited to the Workers, D1 and R2 permissions the workflows use, for this account only, not a Global API Key.
- [ ] MFA recovery codes stored offline (printed, or in the password manager plus a printed copy).

### Malware protection
- [ ] Laptop: Microsoft Defender or XProtect on and up to date.
- [ ] Phone: apps only from the official app store; no sideloaded APKs except trusted tools such as Termux from F-Droid.

## 3. SailHack-specific controls (beyond Cyber Essentials)

These come from the code and are worth keeping true. The separate security review work stream may add more.

| Control | Where | Status |
|---|---|---|
| Passwords: salted PBKDF2-SHA256, 100,000 iterations, 10-character minimum, common-password block | `worker/src/auth.js` | Done. OWASP now suggests 600,000 iterations for PBKDF2-SHA256; consider raising `PBKDF2_ITER` (existing hashes keep working, as the count is stored in each hash) |
| Lockout after 10 wrong passwords | `auth.js` | Done |
| Per-IP rate limits on sign-in and email routes | `wrangler.toml` | Done |
| Secrets only in Cloudflare secrets and GitHub Actions secrets, never in the repo (the repo is public) | `wrangler.toml`, workflows | Done. ☐ Turn on GitHub secret scanning and push protection |
| Personal data in the EU | D1 `sailhack-eu` | Done. ☐ Run the delete-old-US-database workflow once the EU copy is confirmed |
| No secrets or personal data in logs | `worker/src/index.js` | ☐ When a Paddle signature check fails, `paddleWebhook` (lines 278 to 279) logs the webhook secret's length and prefix, and also returns them in the 401 response to whoever called. It was added to debug the setup; remove both once Paddle webhooks work in live mode |
| Paddle webhook signatures checked | `index.js` | Done |
| Workflows use least-privilege `permissions:` | `.github/workflows` | Done in all 9 workflows |

## 4. Applying

1. Fix every ☐ above.
2. Download the current question set from [IASME](https://iasme.co.uk/cyber-essentials/) and answer it offline first.
3. Apply through IASME or a certification body (about £320 + VAT for 0 to 9 staff). You get the answers marked, usually within a few days, and a certificate valid for 12 months.
4. Record the certificate number and expiry date in [08](08-annual-review.md).
