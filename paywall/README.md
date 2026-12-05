# SailHack Pro paywall (draft, not wired in)

Illustrates the code in the paywall plan. Nothing here is loaded by the live app, and `worker/` is not deployed.

| Path | What it is |
|---|---|
| `worker/src/index.js` | Cloudflare Worker at `api.sailhack.com`: Paddle checkout + webhook, email sign-in, signed licence tokens, club codes |
| `worker/schema.sql` | D1 tables (email is the only personal data) |
| `worker/wrangler.toml` | Worker config; Paddle sandbox by default |
| `worker/make-keys.mjs` | Makes the ECDSA P-256 signing key pair |
| `paywall/pro.js` | Client code to paste into `index.html`: verify token offline, `isPro()`, `needsPro()`, trial, refresh |
| `paywall/pro-sheet.html` | Upgrade / restore / club-code sheet markup |

## Setting it up (when ready)
1. Paddle: create a sandbox account, a product "SailHack Pro" with two prices (GBP 19.99 yearly, 2.99 monthly), an API key and a webhook to `https://api.sailhack.com/webhook/paddle` for `subscription.*` and `transaction.completed`.
2. `cd worker && npx wrangler d1 create sailhack` then put the id in `wrangler.toml`; `npx wrangler d1 execute sailhack --remote --file schema.sql`.
3. `node make-keys.mjs`; `npx wrangler secret put SIGNING_JWK` (private), paste the public JWK into `PRO_PUBLIC_JWK` in `pro.js`.
4. `npx wrangler secret put PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `RESEND_API_KEY`; `npx wrangler deploy`.
5. Paste `pro.js` and the sheet into `index.html`, wrap the Pro handlers with `needsPro(...)`, call `proInit()` at startup and `proRaceStart()` / `proRaceEnd()` from the race handlers. Bump `CACHE` in `sw.js`.
6. Add `privacy.html` and `terms.html`, test end to end in the Paddle sandbox, then switch `PADDLE_API` to live.

The service worker already ignores other origins, so calls to `api.sailhack.com` are never cached.
