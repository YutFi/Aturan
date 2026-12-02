# Security review (Phase 7)

Scope: the code on `main` after Phase 6. Method: reading the code and tests, plus the browser end-to-end suite (`npm run test:e2e`). This is a self-review by the builder, not an outside audit. Re-run it before adding any feature that touches money, accounts or Google.

## Summary

| Area | Result |
| --- | --- |
| Every account page requires sign-in | Pass. `proxy.ts` redirects signed-out visitors, and each server action calls `requireUser()` again. e2e checks all protected routes. |
| One user cannot see another's data | Pass. Row Level Security on `profiles`, `expenses`, `budgets`, `backup_runs`, `cleanup_log`. DB tests check a second user gets nothing. |
| Server key never reaches the browser | Pass. `SUPABASE_SECRET_KEY` is only read in `lib/supabase/admin.ts` (`server-only`). |
| Ingest API | Pass. Wrong secret, wrong content type, wrong method and oversized bodies are refused; secrets are stored as SHA-256 hashes; failures and volume are rate limited; responses never echo the message text or the secret. |
| Parser | Pass. Pure TypeScript, no network calls, no AI services, no `eval`. |
| Google tokens | Pass. Refresh token encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`); access token lives only in memory; neither is ever shown or logged. OAuth uses PKCE and a signed, httpOnly state cookie. |
| Google permissions | Pass. Only `drive.file` (files Aturan itself created) plus the email address. Files are private; no sharing is ever set. |
| Data deletion safety | Pass. Records older than 60 days are removed only by a database function that checks a verified Drive backup of that exact record version, and the engine re-reads the Drive file first. Failures keep everything. |
| Restore safety | Pass. Preview first, typed `RESTORE`, size limit, schema validation, duplicates skipped, rows can only be added to the signed-in user's own account. |
| CSV/PDF exports | Pass. Spreadsheet formula characters are neutralised in CSV. |
| Security headers | Pass. nosniff, frame deny, strict referrer, locked permissions policy, HSTS. |
| Service worker | Pass. Never caches account pages or API calls (e2e). |
| Logs | Pass. Errors log a step name and a short code only. No row values, tokens or message text. |

## Finding fixed during Phase 6 testing

- **Server key could not read tables (`42501`).** On the dev database the service role had no table privileges, so every backup failed. Fixed by `supabase/migrations/20261202030000_service_role_grants.sql`. **Run every migration, in order, on the production project too.**

## Accepted risks

1. **Google "Testing" mode.** The connection expires about every 7 days and must be renewed. This is a Google rule for unverified apps. Nothing is deleted while the connection is expired.
2. **Preview deployments are public by link** (Vercel Authentication is off so iOS Shortcuts can post to them). They use the dev database with synthetic data only. Production never shares that database.
3. **Supabase Free has no automatic backups.** The monthly Drive backup is the mitigation, but the most recent 60 days live only in Supabase until they are backed up.
4. **Supabase built-in email is rate-limited**, so sign-up emails can be delayed.
5. **One shared Shortcut secret per user.** If a secret leaks (for example in a shared iCloud link), rotate it in Setup. Old secrets stop working immediately.
6. **No automated dependency alerts are configured.** Run `npm audit` before each release.

## Before going live checklist

- [ ] Production Supabase project is separate from dev, with all migrations applied.
- [ ] Production variables set only for the **Production** environment in Vercel.
- [ ] `CRON_SECRET` is long and random, and `TOKEN_ENCRYPTION_KEY` differs from dev.
- [ ] Shortcut template contains no real secret (`PASTE-SECRET-HERE` only).
- [ ] No real bank messages were used in any test.
