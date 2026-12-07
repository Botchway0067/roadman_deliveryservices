# Email Notifications, Account Verification & Delivery Testing

**Prepared:** 7 December 2026
**Scope:** Gmail SMTP email service, automated account emails, vendor/rider verification workflow, and an end-to-end delivery monitoring test run locally.
**Status:** Code implemented and verified locally. One external blocker: the Gmail app password supplied for `roadmandelivery@gmail.com` is currently rejected by Google (details in section 3). Everything else in this document has been exercised successfully.

---

## 1. Executive summary

- The backend can now send transactional email through the RoadMan Gmail account (`roadmandelivery@gmail.com`) using an **app password** — no paid email provider required.
- Three new automated emails were added:
  1. **Customer welcome** — sent the moment a customer registers, includes the RoadMan logo.
  2. **Verification in progress (vendor and rider)** — sent at registration, explains the next step is uploading verification documents in the dashboard.
  3. **Fully verified (vendor and rider)** — sent the moment an admin approves the account, confirming the person can now work on the platform.
- All existing order emails (placed, paid, accepted, ready, rider assigned, picked up, delivered) now also carry the logo and the same branded layout.
- The complete account + delivery lifecycle was tested locally with fresh customer, vendor and rider accounts: registration, document upload, admin approval, order placement, rider offer, dispatch assignment, pickup, delivery PIN, proof photo and delivery completion all passed.
- **Remaining action:** Google currently answers SMTP/IMAP logins for this account with `535 BadCredentials`. A fresh app password must be generated after the Gmail account setup is corrected (section 3), then added to Render and local `.env`. No code changes are needed after that.

---

## 2. How the email service works

### 2.1 Provider order

The backend picks a provider automatically:

1. **Gmail SMTP** — used when `SMTP_USERNAME` and `SMTP_PASSWORD` are set (current intent).
2. **Resend** — fallback when `RESEND_API_KEY` is set and SMTP is not configured.
3. **Disabled** — when neither is configured, emails are skipped and logged. Orders and registrations continue to work normally.

Emails are sent from a **background thread**, so registration and order actions never wait on the mail server. A failed send is logged; it is not retried. This keeps the product responsive, with the trade-off that email delivery is best-effort until a queue/retry system is added.

### 2.2 Branded layout

Every email uses one shared layout:

- RoadMan logo (`icon-192.png` served from `https://roadmandelivery.vercel.app`).
- A single clear headline, short paragraphs, one square green call-to-action button.
- Footer with "RoadMan Delivery · Accra, Ghana" and the website link.

The logo URL is derived from `PUBLIC_WEB_URL`, so it resolves in production automatically.

### 2.3 Configuration (environment variables)

| Variable | Value used | Purpose |
|---|---|---|
| `SMTP_HOST` | `smtp.gmail.com` | Gmail mail server |
| `SMTP_PORT` | `587` | STARTTLS port (465 + `SMTP_USE_SSL=true` also supported) |
| `SMTP_USERNAME` | `roadmandelivery@gmail.com` | Authenticated sender account |
| `SMTP_PASSWORD` | 16-character app password | Secret from Google (never commit) |
| `SMTP_FROM_EMAIL` | `roadmandelivery@gmail.com` | From address shown to recipients |
| `SMTP_FROM_NAME` | `RoadMan Delivery` | From display name |
| `SMTP_USE_SSL` | `false` | `true` switches to implicit TLS (port 465) |

`backend/.env` (local) and the Render dashboard (production) hold these values. `.env` is git-ignored; `.env.example` documents the keys with empty values.

### 2.4 Setting up or rotating the app password

Google app passwords require **2-Step Verification** on the account:

1. Sign in to `roadmandelivery@gmail.com`.
2. Google Account → **Security** → enable **2-Step Verification**.
3. Security → **App passwords** → create one named "RoadMan backend" (Mail).
4. Copy the 16-character password (spaces can be ignored).
5. Revoke the previous app password at the same screen once the new one works.
6. Update `SMTP_PASSWORD` in the Render dashboard and in `backend/.env`.
7. No redeploy of code is required for local use; Render needs a manual redeploy or env-var save to restart workers.

---

## 3. Current blocker: Gmail rejects the supplied app password

Live tests against Google returned:

- SMTP (`smtp.gmail.com:587` and `:465`): `535 5.7.8 Username and Password not accepted … BadCredentials`
- IMAP (`imap.gmail.com:993`): `[AUTHENTICATIONFAILED] Invalid credentials (Failure)`

The connection, TLS negotiation and sender identity all work; only the credential is refused. This matches the note that the mailbox was created with a mistake and the password will be rotated. Likely causes:

- The app password was generated before 2-Step Verification was fully enabled, or has since been revoked.
- The password was copied with missing/extra characters.
- The mailbox sign-up was blocked or suspended by Google (new-account verification pending).

**To unblock:** complete section 2.4, then send the new password. It will be dropped into Render + local `.env` and a test email will be sent immediately. Because the code and all triggers are already in place, this is a configuration step only.

---

## 4. Automated emails

| Trigger | Recipient | Subject | Call to action |
|---|---|---|---|
| Customer registers | Customer | Welcome to RoadMan Delivery | Browse the marketplace (`/order`) |
| Vendor registers | Vendor owner | We're reviewing your RoadMan vendor account | Upload your documents (`/vendor`) |
| Rider registers | Rider | We're reviewing your RoadMan rider application | Upload your documents (`/rider`) |
| Admin approves a vendor | Vendor owner | You're verified — start receiving orders | Open your dashboard (`/vendor`) |
| Admin approves a rider | Rider | You're verified — you can start delivering | Open the rider dashboard (`/rider`) |
| Order events (existing) | Customer / vendor / rider | Order-specific subjects, now with logo | View order |

Verification emails fire only when the account actually transitions to verified — re-saving an already-approved account does not resend the email.

---

## 5. Verification workflow

### 5.1 Required documents

| Role | Documents |
|---|---|
| Customer | None — active immediately, receives welcome email |
| Vendor | Business registration, category licence, premises photo |
| Rider (walk / cycle) | Ghana Card front, Ghana Card back, selfie holding the card |
| Rider (moto / drive) | The three base documents plus driver's licence, vehicle registration, vehicle insurance |

### 5.2 Flow

1. Vendor/rider registers → account created unverified → "verification in progress" email.
2. They upload each document from the verification section of `/vendor` or `/rider`.
3. Admin reviews each document in **Admin → KYC queue** (`/admin/verification`) and approves or rejects with a reason.
4. When all required documents are approved, the admin approves the account:
   - Rider: **Admin → Delivery partners** (`/admin/delivery`) → verify.
   - Vendor: **Admin → Vendors** (`/admin/vendors`) → approve verification.
5. Approval is blocked until every required document is approved.
6. On approval the user receives the "fully verified" email and begins operating:
   - Riders can go online and accept nearby jobs.
   - Vendors can receive orders (vendor orders require `vendor.is_verified`).

---

## 6. Test accounts used locally (not in production)

Created for this verification run; they exist only in the local development database.

| Role | Email | Notes |
|---|---|---|
| Customer | `roadmandelivery+testcust@gmail.com` | Registrations and welcome trigger tested |
| Vendor | `roadmandelivery+testvendor@gmail.com` | "Test Vendor Kitchen"; 3 documents uploaded and approved |
| Rider | `roadmandelivery+testrider@gmail.com` | 3 documents uploaded and approved |
| Admin | `admin@roadman.com` | Local admin created with `scripts/create_admin.py` |

Production contains **no demo or test accounts** and this must stay true.

### Market test coordinates

The seeded demo marketplace uses distinct coordinates to exercise matching:

| Actor | Location (approx.) |
|---|---|
| Vendor (RoadMan Kitchen) | East Legon, Accra |
| Customer delivery pin | 5.642, -0.160 (East Legon) |
| Rider | 5.6365, -0.1628 (walking range of the pin) |

---

## 7. Delivery monitoring — end-to-end test result

Executed against the local API (`:8000`) with the dispatch engine running on order readiness.

1. Rider set online with a fresh saved location.
2. Customer placed order `0eed190f…17deb` (GHS 46.90, walk mode, cash on delivery).
3. Vendor accepted → preparing → ready.
4. Dispatch offered the job to the nearby rider with an expiry timer.
5. Rider accepted → order became `rider_assigned`.
6. **Admin dispatch monitor** showed: `dispatch_status = assigned`, rider = Kwesi Owusu, open offers = 0.
7. Rider marked `picked_up`.
8. Customer generated the 6-digit delivery PIN.
9. Rider uploaded the proof photo, then verified the PIN → order `delivered`.
10. Rider earnings updated: GHS 8.20 for the delivery, delivered today = 1.

Every step passed. Order emails were triggered at each stage (visible in the API log; delivery of those emails awaits the Gmail credential fix).

---

## 8. Defect found and fixed during testing

The vendor-verification admin endpoint wrote a UUID object into the string column of the audit log. PostgreSQL tolerated it previously; the local SQLite database rejected it and returned HTTP 500. The call now stores `str(vendor.id)`, matching every other audit entry. Vendor approval was re-tested successfully afterwards.

---

## 9. Operational notes and limitations

- Emails are best-effort background sends; failures are logged but not retried. A retry queue can be added later without changing call sites.
- SMS remains separate and disabled until Hubtel keys are configured; nothing in this work changed it.
- The Gmail account has normal sending limits (roughly 500 recipients/day for a standard account, less at first for a new mailbox). This is suitable for launch volumes; move to a dedicated provider if volume grows.
- App passwords are personal credentials: rotate them if anyone with access leaves, and never commit them to the repository.
- `RESEND_API_KEY` can stay empty; SMTP takes priority when configured.

---

## 10. Deployment checklist

1. Generate a working app password (section 2.4).
2. Render dashboard → RoadMan API service → Environment: add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`, `SMTP_USE_SSL`.
3. Save and redeploy the API; the dispatch worker inherits the same variables.
4. Register a test customer/vendor/rider on production, confirm the three registration emails arrive with the logo.
5. Approve one vendor and one rider in the admin screens, confirm the two "verified" emails arrive.
6. Revoke the old app password in Google once the new one is confirmed working.
