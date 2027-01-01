# roadman_deliveryservices

RoadMan is a proximity-based local-commerce marketplace for customers, vendors, delivery partners, and system administrators.

## Repository layout

```
apps/
  web/        Next.js 16 web app (customer, vendor, rider, admin workspaces)
  mobile/     Expo React Native app (customer, vendor, rider)
backend/      FastAPI API, dispatch worker, Alembic migrations
  app/        Application code
  scripts/    One-off maintenance and seed scripts
  tests/      API and migration tests
supabase/     Supabase project notes
scripts/      Repository tooling (legacy generators, config backups)
```

## Local quickstart

Prerequisites: Docker Desktop, Node.js 20 or newer, and npm.

```powershell
cd D:\deliveryApp
Copy-Item .env.example .env
docker compose up -d --build
```

The `migrate` service applies Alembic migrations before the API and dispatch worker start. The worker is required for offer expiration, radius expansion, reassignment, and dispatch timeouts.

- API health: http://localhost:8000/api/v1/health
- API docs in development: http://localhost:8000/docs

Run the web application separately:

```powershell
cd apps/web
Copy-Item .env.local.example .env.local
npm install
npm run dev -- --hostname 0.0.0.0
```

Open http://localhost:3000. The system-admin entry point is not linked in public navigation; authorized administrators can use `/admin` directly.

## Mobile app (Expo)

The mobile client lives in `apps/mobile` and targets iOS, Android, and web preview.

```powershell
cd apps/mobile
Copy-Item .env.example .env
npm install
npm start
```

Set `EXPO_PUBLIC_API_URL` to the API base URL reachable from your phone, including `/api/v1`:

- Android emulator: `http://10.0.2.2:8000/api/v1`
- iOS simulator: `http://localhost:8000/api/v1`
- Physical device: `http://<your-computer-LAN-IP>:8000/api/v1`

Start the API on `0.0.0.0` (the root `npm run api` script does this) so a device on the same network can reach it. Native apps do not use browser CORS, but the API must be reachable and the database migrated.

Useful root scripts:

```powershell
npm run api          # API on 0.0.0.0:8000
npm run web          # Next.js web app
npm run mobile       # Expo dev server
```

Backend maintenance scripts now live in `backend/scripts` and can be run from the `backend` directory, for example:

```powershell
cd backend
.venv\Scripts\python.exe scripts\seed.py
```
To test from another device on the same network, open the frontend using this computer's LAN IP (for example, `http://192.168.x.x:3000`). The frontend proxies API requests to `API_INTERNAL_URL`, so that value should be the backend API base URL as seen from the computer running Next.js, including `/api/v1` (by default, `http://localhost:8000/api/v1`).

## Cloud deployment

This repository is a monorepo; keep the frontend and backend folders together:

- In Vercel, set the Root Directory to `apps/web`. Set `NEXT_PUBLIC_API_URL=/api/v1` and `API_INTERNAL_URL=https://<your-render-api-host>/api/v1`.
- On Vercel, canonical URLs, `robots.txt`, `sitemap.xml` and Open Graph tags derive from `VERCEL_PROJECT_PRODUCTION_URL`. Set `NEXT_PUBLIC_SITE_URL=https://<your-public-domain>` when using a custom domain. Optional: `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` and `NEXT_PUBLIC_BING_SITE_VERIFICATION` for search-console verification.
- In Render, create a Blueprint from the repository root using `render.yaml`. The API and dispatch worker both use `backend` as their root directory. The API runs Alembic migrations before each deploy and exposes `/api/v1/health`.
- When Render prompts for `DATABASE_URL`, use the Supabase PostgreSQL connection string with the `postgresql+psycopg://` driver prefix and TLS enabled (`sslmode=require`). Use a direct or session-pooler connection; the dispatch worker uses PostgreSQL session advisory locks, which transaction pooling does not preserve.
- When prompted for `REDIS_URL`, provide a Redis-compatible service URL. Production authentication rate limiting uses Redis.

The Render background worker requires a paid worker plan. It is required for offer expiration, dispatch timeouts, and reassignment. The Render Blueprint attaches a 1 GB persistent disk at `/var/data` and points delivery proofs, verification documents, and vendor listing photos there. Render's local filesystem is otherwise ephemeral, so keep all upload directories on that mounted disk and back it up.
Render defaults new web and worker services to paid compute plans, and the migration pre-deploy command is available only on paid plans. Review the plan and pricing in Render before creating the Blueprint.

## Database migrations

Apply migrations before starting application processes:

```powershell
docker compose run --rm migrate
alembic -c backend/alembic.ini current
```

For a local backend virtual environment:

```powershell
cd backend
.venv\Scripts\python.exe -m alembic upgrade head
.venv\Scripts\python.exe -m alembic current
```

Back up the database before upgrading an existing environment. Phase 1 configuration repairs are additive and preserve existing users, vendors, products, and orders.
The optional demo seeder requires a private `ROADMAN_SEED_PASSWORD` environment variable. Do not commit the value or seed demo accounts in production.

## Phase 1 delivery operations

Delivery pricing, eligibility, search zones, offer waves, timeouts, ranking weights, priorities, and location freshness are database-backed and versioned. Authorized administrators manage them at `/admin/delivery`.

- Quotes are server-issued and expire. Orders bind to a quote and retain immutable money and configuration snapshots.
- Direct orders go to the selected vendor. Broadcast requests notify active vendors in the matching category; vendor acceptance creates a final quote, and only customer confirmation creates the order and reserves stock.
- Delivery partners receive targeted offers ranked from the vendor pickup location. Exact addresses and operational notes are disclosed only after assignment.
- Phase 1 permits one active job per partner. Acceptance and dispatch transitions use backend transactions and row locking; PostgreSQL is the production database.
- Customer delivery PINs are six digits, stored as HMAC-SHA256 hashes, expire according to policy, and lock after five incorrect attempts.
- Delivery tracking uses authenticated polling. Partners update their operational location explicitly; RoadMan does not continuously watch GPS location.

Useful checks:

```powershell
docker compose logs -f dispatch-worker
docker compose logs -f api
docker compose ps
```

If a ready order is not receiving offers, confirm that dispatch is enabled, an approved partner has the matching active mode and capabilities, the partner is available with no active job, and the stored location is within the configured freshness window.

## Delivery proof storage

Proof images are decoded, size- and dimension-checked, stripped of metadata, re-encoded as JPEG, PNG, or WebP, stored outside the public web root, and downloaded only through an authenticated API. The API and worker share the `delivery_proofs` Docker volume.

`DELIVERY_PROOF_DIR` defaults to `./private_delivery_proofs` locally and `/app/private_delivery_proofs` in the example container environment. Back up this private directory together with the database. Local filesystem storage is suitable for a single instance only; multi-instance or managed production deployment requires durable private object storage and a storage adapter before launch.

## Trust & safety

Three layers protect the marketplace from fake accounts, fraud, and unsafe handovers.

**Email verification (OTP).** Customers, vendors, and riders verify their email address before placing or requesting orders. Endpoints: `POST /auth/email/send-otp` issues a 6-digit code to the account email, `POST /auth/email/verify-otp` confirms it, and `GET /auth/me` returns `email_verified`. Codes are stored as `HMAC(JWT_SECRET, email:user_id:code)`, expire after `EMAIL_OTP_TTL_SECONDS` (default 10 minutes), throttle resends for `EMAIL_OTP_RESEND_SECONDS`, and lock after `EMAIL_OTP_MAX_ATTEMPTS`. In development, if Resend is not configured the code is logged and returned as `dev_code`. In production, if email delivery is unavailable the endpoint returns 503 instead of silently unlocking ordering. Migration `f4a9c2d7e1b3` grandfathers existing accounts (`email_verified_at = COALESCE(phone_verified_at, created_at)`).

`REQUIRE_EMAIL_VERIFICATION` controls the transition: while `false` (the default), a verified email **or** a legacy verified phone number satisfies the order gate; once `true`, email verification is mandatory. Admins can inspect and manually verify/unverify an email with `PATCH /admin/users/{user_id}/email-verification`.

**Legacy phone verification (OTP).** Phone verification remains available for existing accounts: `PATCH /auth/phone`, `POST /auth/phone/send-otp`, and `POST /auth/phone/verify-otp`. Codes use `PHONE_OTP_*` limits and are delivered by Hubtel SMS with email fallback. `REQUIRE_PHONE_VERIFICATION` is kept for backward compatibility; new clients use email verification.

**Password reset.** `POST /auth/password/forgot` accepts an email address and always returns a generic response to avoid account enumeration. For active accounts it issues a single-use, HMAC-hashed token valid for `PASSWORD_RESET_TTL_SECONDS` (default 30 minutes), throttles repeat requests with `PASSWORD_RESET_RESEND_SECONDS`, and emails a link to `${PUBLIC_WEB_URL}/reset-password?token=...`. `POST /auth/password/reset` consumes the token, updates the password, invalidates the token, and sends a password-changed confirmation email. Web and mobile clients both expose the forgot/reset screens.

**KYC documents and admin review.** Riders upload Ghana Card front/back and a selfie, plus driver's licence, vehicle registration, and insurance when they offer moto or driving. Vendors upload business registration, category licence, and a premises photo. Uploads go to `POST /verification/documents` (multipart `kind` + `upload`), are size-limited (`VERIFICATION_DOCUMENT_MAX_BYTES`, 8 MB), and are decoded and sanitized server-side before being stored privately under `VERIFICATION_DOCUMENT_DIR`. Images are re-encoded with metadata and trailing payloads removed; PDFs with scripts, embedded files, or active content are rejected. Admins review the queue at `/admin/verification` and on the vendor page. Approving a vendor account, verifying a rider, or approving a delivery mode fails closed with a 409 until every required document is approved. Vendor verification status is one of `pending`, `approved`, `rejected`, `suspended`; rejections and suspensions require a written note the partner can see.

**Proof and handover hardening.** A rider cannot complete a delivery by PIN until a proof photo has been uploaded. Destination details (customer phone, exact coordinates, building, unit, floor, entrance, landmark) stay masked until the order reaches `rider_assigned`. Admin proof downloads require authentication and are served `no-store`; no public proof URL exists.

**Vendor listing photos.** Vendors upload listing images from the web dashboard via `POST /vendor/products/images` (multipart `image`). The API ignores client filenames and content types, caps uploads at `VENDOR_MEDIA_MAX_BYTES` (8 MB), decodes and validates actual image content, enforces pixel and `VENDOR_MEDIA_MAX_DIMENSION` limits, strips metadata, and re-encodes every accepted image to a randomly named WebP file. Only JPEG, PNG, and WebP raster images are accepted (no SVG, HTML, PDF, or animated files). When `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET` are set on the API, WebP files are stored in that Supabase Storage bucket under `products/{vendor_id}/{filename}`; the service-role key stays server-side only and the bucket may remain private because images are still served read-only through the API. Otherwise files fall back to `VENDOR_MEDIA_DIR` (persistent disk on Render). Both backends enforce a per-vendor `VENDOR_MEDIA_QUOTA_BYTES` (50 MB) limit, serve images at `GET /media/products/{vendor_id}/{filename}` with `nosniff` and immutable caching, and reject references to another vendor's media path. Existing listings using external `image_url` values remain supported.

Back up `VERIFICATION_DOCUMENT_DIR` alongside the database and proof volume. KYC images are sensitive personal data: restrict disk and administrator access, and move them to encrypted private object storage before multiple API instances or scale-out.

## External integration boundaries

Phase 1 does not claim capabilities that are not implemented:

- Email and SMS notifications are integrated but stay disabled until `RESEND_API_KEY` and the `HUBTEL_SMS_*` variables are set. Without keys, events are logged and skipped. Mobile push notifications use Expo's free push service: set `PUSH_NOTIFICATIONS_ENABLED=true` on the API (and optionally `EXPO_PUSH_ACCESS_TOKEN` if Enhanced Push Security is enabled in the Expo project). Clients still poll for request, offer, and tracking changes as a fallback.
- Online payments use Hubtel Online Checkout and are disabled until the `HUBTEL_PAYMENTS_*` variables are set. Cash on delivery remains the default. Provider callbacks are verified with a status lookup before an order is marked paid. No payout settlement is implemented, and recorded partner compensation is not represented as a verified payout.
- No continuous location tracking, WebSocket channel, or public proof URL is exposed.

## Notifications and online payments

Order events trigger notifications to the customer, vendor owner, and assigned partner: order placed, payment confirmed, accepted, preparing, ready, cancelled, partner assigned, picked up, and delivered. Delivery PINs are never sent by email, SMS, or push; they remain in the authenticated app.

**Mobile push notifications.** The Expo app registers an Expo push token with `POST /api/v1/notifications/device-tokens` when the user turns on "Order updates" (on any account screen) and already-granted permission is synced automatically on launch. `DELETE /api/v1/notifications/device-tokens` deactivates the token on sign-out or when the user turns notifications off, and a device that signs into a different account is reassigned to that account. Tokens Expo reports as `DeviceNotRegistered` are deactivated automatically. Tokens are stored in the `device_tokens` table (migration `b2e4f6a8c0d1`). Remote push requires a physical device and a development/production build configured with an EAS project (`extra.eas.projectId`); Expo Go on Android cannot receive remote push notifications. Tapping a notification opens the matching order (customer), job (rider), or orders list (vendor).

Email delivery uses Resend (`POST https://api.resend.com/emails`). SMS uses Hubtel Business SMS (`POST https://sms.hubtel.com/v1/messages/send`, HTTP Basic auth, `From`/`To`/`Content`). Ghana phone numbers are normalized to `233XXXXXXXXX`; invalid numbers are skipped.

**Email lifecycle.** With `RESEND_API_KEY` configured, RoadMan sends branded transactional emails for: customer/rider/vendor welcome messages and email verification codes; rider and vendor application-submitted notices; KYC document review, vendor verification status, partner account approval/rejection, and partner delivery-mode review updates; password reset and password-changed confirmations; and the existing order-status notifications. When the Resend sending domain is not yet verified, use test mode: set `RESEND_FROM_EMAIL=RoadMan <onboarding@resend.dev>` and send only to the Resend account owner's inbox. Resend test mode cannot deliver to arbitrary users; after verifying a domain, change `RESEND_FROM_EMAIL` to an address on that domain and set `REQUIRE_EMAIL_VERIFICATION=true` to make email verification mandatory. `RESEND_API_KEY` belongs in backend environment variables only, never in source control or client apps.

Online checkout flow:

1. The customer creates an order with `payment_method` `momo` or `card`, then the web client calls `POST /api/v1/payments/checkout` and redirects to the returned Hubtel `checkoutUrl`.
2. Hubtel posts the result to `POST /api/v1/payments/hubtel/callback`. The handler never trusts the callback body alone: it calls the transaction-status API with the `clientReference`, checks that the paid amount matches the order, and only then marks the order paid and settles the ledger.
3. Vendors cannot accept an unpaid online order (HTTP 402). Cash orders keep the existing flow.

Configuration notes:

- Set `PAYMENT_CALLBACK_BASE_URL` to the public API origin (for example `https://roadman-api.onrender.com`). Without it the API builds callbacks from the incoming request URL.
- Hubtel requires allowlisting your server's outbound IP for payment APIs. Online Checkout callbacks come from `108.129.40.25`.
- `GET /api/v1/payments/orders/{order_id}` returns the latest payment for the customer or an administrator.

## Tests

```powershell
cd backend
.venv\Scripts\python.exe -m unittest discover -s tests -v
```

```powershell
cd apps/web
npm run lint
npx tsc --noEmit
npm run build
```

The SQLite suite verifies application behavior and migration compatibility. Before production, also run the simultaneous-acceptance test against a dedicated PostgreSQL test database; it creates and removes an isolated schema without touching existing application tables.

```powershell
cd backend
$env:ROADMAN_TEST_POSTGRES_URL="postgresql+psycopg://roadman_test:your_test_password@localhost:5432/roadman_test"
.venv\Scripts\python.exe -m unittest discover -s tests -p test_phase1_regressions.py -v
Remove-Item Env:\ROADMAN_TEST_POSTGRES_URL
```

The PostgreSQL test is skipped when `ROADMAN_TEST_POSTGRES_URL` is absent. SQLite does not provide PostgreSQL row-lock semantics, so a skipped PostgreSQL test is not production concurrency verification.

## Production checklist

- Set `ENV=production`, `DEBUG=false`, a unique `JWT_SECRET` of at least 32 characters, PostgreSQL with TLS, and explicit CORS origins.
- Use a managed process for the API without `--reload` and run at least one dispatch worker.
- Apply migrations as a controlled release step and retain a verified database backup.
- Move proof files and KYC documents to durable private object storage before running multiple API instances.
- Configure real notification, payment verification, and payout providers when those capabilities are launched. Email verification requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in production; legacy phone OTP requires either `HUBTEL_SMS_*` or `RESEND_API_KEY`.
- To enable notifications and online payments, set `PUSH_NOTIFICATIONS_ENABLED=true`, `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, `PUBLIC_WEB_URL`, `HUBTEL_SMS_CLIENT_ID`/`HUBTEL_SMS_CLIENT_SECRET`/`HUBTEL_SMS_SENDER_ID`, and `HUBTEL_PAYMENTS_API_ID`/`HUBTEL_PAYMENTS_API_KEY`/`HUBTEL_COLLECTION_ACCOUNT`/`PAYMENT_CALLBACK_BASE_URL`, then allowlist the API server's outbound IP with Hubtel.
- The production API applies pending Alembic migrations on startup (`RUN_MIGRATIONS_ON_STARTUP=true`, enabled by default when `ENV=production`) so new code never serves against an older schema. Ensure the Render pre-deploy command (`alembic upgrade head`) or a controlled release job also runs migrations before rollout; if a deploy reports a migration failure, fix the schema before rolling forward. Set `REQUIRE_EMAIL_VERIFICATION=false` during the email-verification rollout and flip it to `true` only after Resend domain verification is complete.
- Restrict database, proof-volume, secret, and administrator access; monitor API and worker logs.
