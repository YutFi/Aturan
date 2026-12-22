# Architecture

Aturan is a single Next.js (App Router) application deployed on Vercel, backed by Supabase (Postgres + Auth). There is no separate backend service.

```
iPhone notification → iOS Shortcut → HTTPS POST /api/ingest (Phase 3)
                                         │
Browser / PWA ── Next.js on Vercel ──────┤
   (Server Components, Server Actions)   │
                                         ▼
                              Supabase Postgres (RLS)
```

## Frontend
- `app/` App Router. `app/(app)/*` holds the signed-in screens (dashboard, analytics, budgets, setup, settings) and shares a layout with a top nav on desktop and a bottom tab bar on mobile.
- `cacheComponents` is on, so data is dynamic by default and nothing is cached unless a component opts in. Anything that reads the session sits behind a `<Suspense>` boundary.
- Tailwind CSS v4 with design tokens in `app/globals.css` (charcoal/navy with emerald accents). Safe-area helpers handle notched iPhones.

## Authentication
- Supabase Auth with email and password, using `@supabase/ssr` cookies.
- `proxy.ts` (Next.js 16's name for middleware) refreshes the session on each request and does an *optimistic* redirect to `/login` for protected paths.
- The real check happens next to the data: `lib/auth.ts#requireUser()` verifies the JWT with `getClaims()` in every protected page and action, and Postgres RLS enforces ownership on every row.
- Email links land on `app/auth/confirm/route.ts`, which handles both the PKCE `code` flow and the `token_hash` flow, then redirects only to same-site paths (`safeNextPath`).

## Supabase clients (`lib/supabase/`)
| File | Key | Use |
| --- | --- | --- |
| `client.ts` | publishable/anon | Client Components |
| `server.ts` | publishable/anon + user cookies | Server Components, Actions, Route Handlers (RLS applies) |
| `admin.ts` | secret/service-role | Server-only code that has authenticated the caller another way (webhook). Bypasses RLS. Guarded by `server-only`. |
| `proxy.ts` | publishable/anon | Session refresh in `proxy.ts` |

## Database (`supabase/migrations/`)
- `profiles`: one row per user, created by the `on_auth_user_created` trigger. Users can read their own row and change only `default_currency` and `timezone`.
- `expenses`: `amount numeric(12,2) > 0`, ISO currency, merchant (with a generated `merchant_normalized` for duplicate detection), fixed category list, payment method, raw text (max 2,000 characters), source, `transaction_date timestamptz`.
- `category_rules`: what the categoriser learned from the person's category changes. `kind` is `merchant` (whole shop name, one correction is enough) or `keyword` (one word of a name; the first word counts double, others need two corrections), with `hits` (1 to 10) as a strength score. Per user, unique on `(user_id, kind, key)`, RLS on, readable by the server role.
- `budgets`: monthly, per category or `Overall`, always in MYR.
- `fx_rates`: one row per currency per day (`myr_per_unit`, `source` = `frankfurter` or `fallback`). Filled by the daily `/api/cron/fx` job from Frankfurter (European Central Bank rates, free, no key). The migration seeds approximate `fallback` rates so a conversion always works. The `expenses_to_myr` trigger converts any non-MYR row on insert or update: `amount`/`currency` become the MYR value and `original_amount`, `original_currency`, `fx_rate`, `fx_rate_date`, `fx_source` keep the original. If the fetch fails, nothing changes and the latest saved rates keep being used.
- `private.webhook_secrets`: lives in a schema the Data API does not expose. It stores a **SHA-256 hash** and a 4-character hint, never the secret itself. `rotate_webhook_secret()` returns the new secret once. `resolve_webhook_secret()` can be called only by the service role.
- RLS is enabled on every table. Policies compare `auth.uid()` with `user_id`. `user_id` defaults to `auth.uid()`, and the column has no UPDATE grant, so a row can't be moved to another user. `anon` has no table privileges.
- Deleting an `auth.users` row cascades to the profile, expenses, budgets and secret.

## Testing
- `tests/unit`: Vitest unit tests (parser, validation, money, dates, stats, CSV).
- `tests/api`: route and server-action tests with Supabase replaced by fakes (ingest, account deletion).
- `tests/db`: Vitest against a throwaway local Postgres with a Supabase stub (`tests/db/supabase-stub.sql`). It covers profile creation, two-user isolation, CRUD, constraints, secrets and cascade deletion. Run it with `npm run test:db`.
- `npm run verify`: typecheck, lint, unit tests, DB tests and production build. It exits non-zero if any step fails. CI runs it on every pull request.

## Security headers
Set in `next.config.ts`: `X-Frame-Options: DENY`, `nosniff`, HSTS, a strict referrer policy and a restrictive permissions policy.

## Transaction engine (Phase 3)
- `lib/parser.ts`: pure TypeScript parser (regex and keyword lists, no network or AI). It returns amount, currency, merchant, payment method, category, any date written in the message, a confidence level, warnings, and `canAutoSave`. It never invents a missing value, so a message with no amount, an ambiguous `$`, several amounts, incoming money, a declined payment or marketing text is not saved automatically.
- `POST /api/ingest`: checks method, content type and body size (8 KB), validates with Zod, authenticates the webhook secret, parses, saves, and returns `success`, `ignored_promotional_message`, `ignored_duplicate_transaction`, `invalid_transaction` or `unauthorized`. It uses the service-role client on the server only. The user id comes from the secret lookup, never from the request. It never logs or returns the message text or secret.
- Duplicate guard: `public.ingest_expense()` takes an advisory lock on user + amount + currency + normalised merchant, then looks for a match within 60 seconds of the transaction time. Concurrent identical requests produce exactly one row (tested with 12 parallel calls). The same purchase later is a new expense.
- Rate limiting: `public.rate_limit_hit()` keeps fixed-window counters in Postgres: 60 requests/minute per address, a 10-failure lockout per address over 10 minutes, and 120 requests/minute per user. Addresses are stored hashed.
- `POST /api/parser-test` and `/parser-test`: signed-in preview of the parser. It never saves. Saving is a separate step after the person checks and confirms, and it stores `source = "Parser test"` without the pasted text.
- Synthetic fixtures live in `tests/fixtures/messages.ts`.

## App screens (Phase 4)
- **Data flow.** Pages are Server Components behind `<Suspense>`. They read through the signed-in user's Supabase client (RLS applies) using `lib/data.ts` (profile, budgets, expenses loaded 1,000 rows at a time). Changes (add, edit, delete, budgets, profile) are made from the browser with the same publishable-key client, which RLS restricts to the person's own rows, followed by `router.refresh()`.
- **Learning categoriser.** `lib/categoriser.ts` is pure TypeScript (no AI service, no network). Changing a transaction's category in the edit sheet saves rules; the iPhone Shortcut endpoint, the Android endpoint and the add form then prefer a learned category over the built-in word list. An exact shop match wins, then word votes (a tie gives no opinion). A missing `category_rules` table never blocks saving a payment. Settings lists what was learned and lets the person forget any of it. Only spending is categorised; money received and top-ups stay `Other`.
- **Calculations** live in pure, tested modules: `lib/money.ts` (integer cents, formatting), `lib/dates.ts` (today, month and weekday in the user's time zone, default `Asia/Kuala_Lumpur`), `lib/stats.ts` (per-category, per-merchant, per-day, per-month, month comparison, budget progress). Because other currencies are converted to MYR when saved, every total is already in ringgit.
- **Dashboard.** Today, this month (with change against last month), top category and overall budget; a daily bar chart, category breakdown and a transactions list with search, category/method/month filters, and add/edit/delete in a bottom sheet (`components/ui/sheet.tsx`, a native `<dialog>`).
- **Budgets.** Monthly limit per category or `Overall`, per currency. Shows spent, remaining and percent; over-budget cards are highlighted with text as well as colour.
- **Analytics.** Month and currency selectors (query string), insights, 6-month trend, weekday pattern, category/payment/merchant breakdowns and a month-to-month table. Charts are inline SVG with text equivalents.
- **Setup.** Generates or rotates the webhook secret through `rotate_webhook_secret()`. The secret is shown once with a copy button; later only its last 4 characters are shown. A synthetic test request can be sent right after generating a secret and is saved with `source = "Setup test"`.
- **Settings.** Default currency and time zone, theme (dark, light or system; stored in this browser only, applied by a small inline script to avoid a flash), password change, CSV export (cells starting with `= + - @` are made safe for spreadsheets, and the pasted message text is not exported), delete test expenses, delete all expenses (typed confirmation) and account deletion (`deleteAccountAction`: the user id comes from the verified session and the service-role client deletes the auth user, which cascades to every table).
- Expenses created by the parser test or setup test are counted in totals and marked with a "test" badge until deleted.

## PWA and offline shell (Phase 5)
- `app/manifest.ts` serves `/manifest.webmanifest` (standalone, start at `/dashboard`, dark theme colours). Icons live in `public/icons/` (192, 512, maskable 512 and the 180 px Apple touch icon); `scripts/make-icons.mjs` regenerates them (plus `app/favicon.ico` and the Android launcher icon) from the logo, an "a" with a gold coin as its full stop.
- `public/sw.js` is an **offline shell only**. Page navigations always go to the network and fall back to `/offline` when that fails. Only hashed build files (`/_next/static/`) and icons are cached. It never touches `/api/`, `/auth/`, non-GET requests or other origins (Supabase), and never stores a page, so no account data can be read from the phone's cache. `tests/unit/service-worker.test.ts` runs the file in a sandbox and checks these rules.
- `components/pwa/register-sw.tsx` registers it in production builds only. `next.config.ts` serves `sw.js` with `no-cache` so updates are picked up.
- Offline writes are not queued: adding data needs a connection. Installing and Shortcut set-up are described in `IOS_SHORTCUTS.md`.

## Google Drive backup and retention (Phase 6)
Full description: [GOOGLE_DRIVE_INTEGRATION.md](GOOGLE_DRIVE_INTEGRATION.md). In short:
- `supabase/migrations/20261202020000_drive_backup.sql` adds the encrypted Google connection (`private.google_connections`), per-month `backup_runs`, the verified-archive register (`private.archived_expenses`), `cleanup_log`, and the only retention delete path, `purge_archived_expenses()`, which refuses any row without a verified archive entry for the same version.
- `lib/backup/engine.ts` (backup, verify, cleanup, per-user run) depends only on small interfaces (`BackupStore`, `DriveApi`), so all failure paths are tested with fakes. `lib/backup/supabase-store.ts` is the real database implementation.
- `lib/drive/*`: AES-256-GCM token encryption, OAuth with PKCE over plain `fetch`, and a minimal Drive v3 client. `lib/backup/{report,pdf,bundle,restore,status}.ts` build the PDF (hand-written, no dependency), CSV and JSON, parse restores and label status.
- Routes: `/api/google/connect`, `/api/google/callback`, `/api/cron/backup` (bearer `CRON_SECRET`). Server actions: `settings/drive-actions.ts` (check, disconnect), `archive/actions.ts` (generate month, restore). Pages: Settings panel and `/archive`.
- `<BackupCheck />` runs the missing-month check when the app opens (every 6 hours per device at most), because Vercel Hobby cron can only run once a day.


## AutoTrack onboarding

- `app/(app)/autotrack/page.tsx` shows a 6-step wizard (`components/autotrack/`). First-time users are sent there from the dashboard when they have no `autotrack_setups` row. A failed lookup never blocks the dashboard.
- `public.autotrack_setups` stores progress per user (steps, chosen apps and methods, platform, test code). Row Level Security and column-level grants let people change only their own row, and nobody can write `verified_at`.
- Verification is server-side: `autotrack_verify(code)` returns true only when the ingest API saved a non-manual message containing the user's test code after the test started. "Connected" is never set by finishing the tutorial.
- Only methods that exist on the phone are offered (iOS notification trigger on iOS 27+, SMS, email, Apple Pay). Android and desktop get an honest explanation. Safari freezes its iOS version, so the person confirms it themselves.
- No credentials, OTPs or notification text are stored.
