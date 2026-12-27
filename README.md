# Hotel Rambabu

Hotel Rambabu is a Next.js and TypeScript website for the restaurant, with a guest rewards portal, a private cashier console, and an optional WhatsApp ordering bot. Neon Postgres stores loyalty accounts, point history, and WhatsApp orders.

## Local setup

Requirements: Node.js 20.9 or newer and a Neon Postgres database.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in the values. Keep `.env.local` private and out of source control.

   - `DATABASE_URL`: Neon pooled connection string for the app, with certificate and hostname verification (`sslmode=verify-full`).
   - `DATABASE_URL_UNPOOLED`: Neon direct connection string for schema migrations, also with `sslmode=verify-full`.
   - `NEXT_PUBLIC_SITE_URL`: canonical public origin (use `http://localhost:3000` locally and your HTTPS domain in production).
   - `CASHIER_PATH`: private path for the cashier sign-in page, including its leading slash.
   - `CASHIER_PIN`: four-digit cashier sign-in PIN.
   - `CASHIER_SESSION_SECRET`: long random secret used to protect cashier sessions.

3. Apply the database migrations, then start the development server:

   ```powershell
   npm run migrate
   npm run dev
   ```

Open [http://localhost:3000](http://localhost:3000) for the restaurant site. Open `http://localhost:3000` followed by the configured `CASHIER_PATH` for the cashier console.

## Rewards card

Guests can enroll at `/stamp/card` with a phone number, four-digit PIN, and optional name. Phone numbers are normalized to Indian E.164 format. An existing account can set a PIN only if it does not already have one. Points balance and transaction history are available by phone lookup; guests cannot earn or redeem points themselves.

At the counter, the cashier can award points from a bill or redeem points after verifying the guest's PIN. The default earn rate is 5% of the bill, rounded to the nearest whole point; one point is worth ₹1. Five incorrect redemption PIN attempts trigger a 15-minute lock. Guests can request a PIN reset code through WhatsApp when the Meta credentials and approved authentication template are configured.

Legacy stamp-card records remain preserved as read-only history. Any completed physical reward is verified and provided at the counter.

## Cashier console

The cashier page is served at the private `CASHIER_PATH` configured in the hosting environment. Sign in with `CASHIER_PIN`. The console has two tabs:

- **Points & Rewards:** find a guest, award points from a bill, or redeem points with the guest's PIN.
- **Online Orders:** review WhatsApp orders and use the available payment, completion, and cancellation actions.

Keep `CASHIER_PATH`, `CASHIER_PIN`, and `CASHIER_SESSION_SECRET` set in the hosting provider's environment. Use a unique path and secret for production.

## Optional WhatsApp ordering and PIN recovery

The website, rewards portal, and cashier console work without WhatsApp credentials. The ordering bot and PIN recovery messaging require Meta WhatsApp Cloud API configuration. Set these optional variables in `.env.local` or the production environment:

```dotenv
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_APP_SECRET=
WHATSAPP_PIN_RESET_TEMPLATE_NAME=
WHATSAPP_PIN_RESET_TEMPLATE_LANGUAGE=en_US
```

Configure the Meta webhook callback URL as `https://YOUR_DOMAIN/api/webhooks/whatsapp`, use the same verify token, and subscribe the app to message events. PIN recovery additionally needs an approved WhatsApp Authentication template with a copy-code button; set its exact name and language above. Until those settings are ready, WhatsApp ordering and PIN reset messages are unavailable.

The v1 bot uses the configured Breakfast and Lunch menu, saves submitted orders as awaiting payment, and does not process payments automatically.

## Database migrations

`npm run migrate` applies the ordered SQL files in `db/migrations` and checks that the required schema objects exist. The current migrations cover:

- Base guest and legacy stamp tables plus cashier login rate limiting.
- WhatsApp conversation sessions, orders, inbound message deduplication, and the `RB-1001` order-code sequence.
- Points and PIN loyalty accounts, the point transaction ledger, PIN reset OTPs, and earn-rate settings.

The loyalty migration is additive: it preserves legacy stamp records and the WhatsApp bot's tables and sequence.

## Main API routes

| Purpose | Route |
| --- | --- |
| Enroll or set a guest PIN | `POST /api/loyalty/enroll` |
| Read-only guest card lookup | `GET /api/loyalty/lookup?phone=...` |
| Request a PIN reset code | `POST /api/loyalty/pin-reset/request` |
| Verify a code and reset the PIN | `POST /api/loyalty/pin-reset/verify` |
| Cashier points lookup, earn, and redeem | `/api/cashier/points/lookup`, `/earn`, `/redeem` |
| Cashier WhatsApp order list and status updates | `/api/cashier/orders` |
| Meta WhatsApp webhook | `/api/webhooks/whatsapp` |

Retired QR-token and stamp-claim API endpoints return `410 Gone`; the active rewards flow uses points and PIN verification.

## Checks

```powershell
npm test
npm run build
```

The build uses the repository's Windows-compatible Webpack configuration.

## Before launch

- Set the production Neon connection strings and apply migrations to the intended database.
- Set the production HTTPS origin in `NEXT_PUBLIC_SITE_URL`.
- Set a private cashier path, cashier PIN, and strong session secret in the hosting environment.
- Configure Meta webhook and approved PIN-reset template settings if WhatsApp features are needed.
- Submit `/sitemap.xml` in Google Search Console and verify the restaurant's Google Business Profile details.
