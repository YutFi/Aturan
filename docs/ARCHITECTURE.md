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
- `budgets`: monthly, per category or `Overall`, unique per user, category, currency and period.
- `private.webhook_secrets`: lives in a schema the Data API does not expose. It stores a **SHA-256 hash** and a 4-character hint, never the secret itself. `rotate_webhook_secret()` returns the new secret once. `resolve_webhook_secret()` can be called only by the service role.
- RLS is enabled on every table. Policies compare `auth.uid()` with `user_id`. `user_id` defaults to `auth.uid()`, and the column has no UPDATE grant, so a row can't be moved to another user. `anon` has no table privileges.
- Deleting an `auth.users` row cascades to the profile, expenses, budgets and secret.

## Testing
- `tests/unit`: Vitest unit tests.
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
