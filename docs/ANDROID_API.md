# Android AutoTrack API

The Aturan AutoTrack Android app talks only to the Aturan web app (`https://aturan.vercel.app`).
It never talks to Supabase directly and it never sees the server keys.

## Sign-in model

- The app signs in with the person's normal Aturan email and password. There is no second account system.
- `POST /api/android/auth/login` passes the password straight to Supabase Auth and returns the
  Supabase session: a short-lived **access token** (about 1 hour) and a **refresh token**.
  The app keeps them in Android encrypted storage.
- `POST /api/android/auth/refresh` swaps the refresh token for a new pair. Supabase rotates
  refresh tokens, so the app must store the new one each time.
- Every other call sends `Authorization: Bearer <access token>` and `X-Aturan-Device: <device id>`.
  The token is checked with Supabase Auth on every request, and the phone must be one of the
  person's connected (not disconnected) phones.
- `POST /api/android/device/disconnect` marks the phone disconnected and signs its session out.
  A disconnected phone can neither upload nor refresh. Saved payments stay in the account.

Each phone is a row in `public.android_devices` (at most 5 connected per person; the one seen
least recently is disconnected when a sixth signs in). Signed-in people can read their own rows;
only the server can write them.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/android/auth/login` | `{ email, password, device: { install_id, device_name?, os_version?, app_version? } }` → tokens, `device_id`, account |
| POST | `/api/android/auth/refresh` | `{ refresh_token, device_id }` → new tokens |
| GET | `/api/android/device` | Connection status: account, phone, synced count, last sync |
| POST | `/api/android/device` | Heartbeat `{ notification_access, listener_connected, monitoring_enabled, pending_count, app_version? }` |
| POST | `/api/android/device/disconnect` | Disconnect this phone |
| POST | `/api/android/transactions` | Upload 1–25 payment notifications |
| POST | `/api/android/transactions/verify` | `{ expense_ids }` → which are still in Aturan |

### Uploading payments

```json
{
  "items": [
    {
      "idempotency_key": "made-on-the-phone-and-reused-on-retry",
      "raw_text": "RM25.90 spent at Synthetic Cafe using card ending 1234",
      "app_package": "com.example.bank",
      "app_name": "Example Bank",
      "posted_at": "2026-12-03T10:00:00+08:00",
      "correction": { "amount": "25.90", "currency": "MYR", "merchant": "Synthetic Cafe", "entry_type": "expense" }
    }
  ]
}
```

`correction` is only sent after the person fixes an item in the app's review list.

Each item gets its own result:

| status | Meaning | App does |
|---|---|---|
| `created` | Saved to Aturan (`replayed: true` if this key was already handled) | Mark synced |
| `duplicate` | Already in Aturan | Mark synced (duplicate) |
| `needs_review` | The parser is not sure; `suggestion` has what it could read | Show in the review list |
| `ignored` | Promotional, failed or not a payment | Drop |
| `rejected_sensitive` | Looked like a one-time code or password | Drop |
| `invalid` | Notification time too far from now | Drop |

The server parses every item again with the same parser as the iPhone Shortcut
(`lib/parser.ts`), so both platforms save payments the same way. Saved payments go into the same
`public.expenses` table with `source = "Android · <app name>"` and show on the dashboard.

## Safety

- Rate limits: sign-in 20 per IP and 8 per email every 10 minutes; uploads 20 requests a minute
  per person (25 items each); heartbeats 30 a minute per phone.
- Idempotency keys are remembered for 30 days (`private.android_ingest_keys`), on top of the
  existing 60-second duplicate window in `ingest_expense`.
- One-time codes are refused on the server as well as on the phone (`lib/android/sensitive.ts`).
- Request bodies are capped at 64 KB. Notification text, tokens and passwords are never logged or
  echoed back.

## Database

Migration: `supabase/migrations/20261203100000_android_devices.sql`. It must be run on the
production and development Supabase projects before the Android app is used.
