# Google Drive backup, retention and restore (Phase 6)

Aturan keeps **60 days** of transactions in its database and saves everything older to **your own Google Drive** as monthly files. Records are removed from Aturan **only after** their Drive copy has been uploaded, read back and checked.

> Rule that the code and the database both enforce: **a record is never deleted unless a verified copy of that exact version exists in the user's Drive.** If anything is unclear (Drive disconnected, upload failed, quota full, file missing, file changed) the records are kept and the user is told.

## What the user gets

- **Settings → Google Drive backup**: status (`Connected`, `Backup completed`, `Backup pending`, `Backup failed`, `Reconnection required`), connected Google account, last backup, next monthly backup, months archived, records waiting for archival, failures, retention status, *Check and back up now*, *Disconnect*.
- **Monthly Archive** (`/archive`): every month with its status, links to the PDF, CSV and JSON in Drive, a *Generate monthly report* button (any month up to the current one), missing months flagged, a restore tool and a cleanup log.
- A red banner above every page if Drive needs reconnecting or a backup failed.

## Files saved to the user's Drive

```
Aturan Archive/<year>/
  Aturan_Report_<from>_to_<to>.pdf         summary, by category and payment method, top merchants,
                                           daily trend, budgets, comparison with earlier months
  Aturan_Transactions_<from>_to_<to>.csv   one line per transaction (formula-safe)
  Aturan_Backup_<from>_to_<to>.json        full records, used by Restore

  e.g. Aturan_Backup_2026-09-01_to_2026-09-30.json
```

- The folder is created automatically in each user's own Drive on their first backup. File names show the first and last day each file covers.
- Months use the user's own time zone (default `Asia/Kuala_Lumpur`).
- Amounts in different currencies are never added together; each currency has its own section.
- Files are created with Drive's default privacy: **private to the user**. Aturan never sets sharing permissions.
- Re-running a month **updates the same files** (found by name and folder) instead of creating copies.

## Privacy and security

| Topic | How it is handled |
| --- | --- |
| Whose Drive | Each user signs in to **their own** Google account. No Drive belonging to the developer is ever used. |
| Permission asked | `drive.file` (only files Aturan itself creates; Google classes it as non-sensitive) plus `openid email`, only to show which account is linked. Aturan cannot see other Drive files. |
| Refresh token | Encrypted on the server with AES-256-GCM using `TOKEN_ENCRYPTION_KEY`, stored in `private.google_connections` (not reachable through the Data API, no RLS policies, service role only). Never sent to the browser. Access tokens live in memory for one request. |
| OAuth hardening | Authorization-code flow with PKCE, a random `state`, and a signed, httpOnly, 10-minute cookie tied to the signed-in user. Returned consent is rejected if the Drive permission was unticked. |
| Disconnect | Revokes the grant at Google (best effort) and deletes the stored token. Files already in Drive are left alone. |
| Account switch | Disconnecting, or connecting a **different** Google account, makes the database forget every archive entry and mark backups `failed`, so cleanup can never rely on a Drive that is no longer connected. |
| Logs | Only counts and fixed messages. No tokens, user ids, merchants or amounts. |

## How a monthly backup works

1. Claim the month (`claim_backup_run`), so two overlapping runs cannot race. The row `backup_runs(user, month)` is unique, which makes the backup idempotent.
2. Read the month's records and build PDF, CSV and JSON.
3. Upload them (create or update by name).
4. **Verify**: Drive's `md5Checksum` and size of each file match what was sent; then the JSON is **downloaded again** and must be byte-identical, with the expected format, month, record count and every record id with its `updated_at`.
5. Only then is the month marked `verified` and each record registered in `private.archived_expenses` (id + `updated_at` of the version that was proven to be in Drive).

## How cleanup works (the 60-day rule)

`public.purge_archived_expenses()` is the only retention path that deletes expenses. It deletes a row **only if all of these are true**:

- the row is older than 60 days (by transaction date and by when it was added to Aturan; the caller can only lengthen this window),
- a verified archive entry exists for the same id, same owner and the same `updated_at` (an edited record is a new version and is kept until it is archived again),
- that month's `backup_runs` row is still `verified`.

Because this is enforced in SQL, a bug in the app cannot delete unarchived data. On top of that, right before deleting, the app re-checks in Drive that each affected month's JSON still exists with the same checksum (the user may have deleted or edited it). If not, the month is marked `failed`, nothing is deleted from it, and the cleanup log says why.

Every run writes `cleanup_log` rows: period, archived count, backup status and time, deleted count, and result (`deleted`, `skipped`, `failed`). Running cleanup twice is safe: the second run finds nothing left to delete.

| Situation | Result |
| --- | --- |
| Drive never connected | Nothing is backed up or deleted. |
| Google access revoked or expired | Status becomes *Reconnection required*, banner shown, nothing deleted. |
| Upload fails (network, 5xx) | Month marked `failed`, retried on the next run, nothing deleted. |
| Drive storage full | Run stops early, user told to free space, nothing deleted. |
| Drive's checksum or the re-downloaded JSON does not match | Month marked `failed`, nothing deleted. |
| User deleted or changed the Drive file later | Month marked `failed`, nothing deleted from it. |
| Record edited after it was archived | Kept; archived again next run. |
| Two runs at once | The second one returns "busy". |

## When backups run

- **Daily Vercel Cron** (`vercel.json`, `0 20 * * *` UTC) calls `/api/cron/backup`. Vercel's free (Hobby) plan allows cron jobs **at most once per day**, with timing accurate to about ±59 minutes, and only for the production deployment. The route requires `Authorization: Bearer $CRON_SECRET` (Vercel sends it automatically when `CRON_SECRET` is set).
- **On open**: when someone opens Aturan, the app checks for finished months that are missing a verified backup (at most every 6 hours per device, and rate-limited per user). This is the "queue" the spec asks for, and it means a skipped cron run only delays a backup.
- **Manual**: *Generate monthly report* and *Check and back up now*.

Months are backed up oldest first, a few per run, so a first connection with a long history catches up over several runs.

## Restore

*Monthly Archive → Restore from a backup* reads a JSON backup from the user's Drive archive or from a file on their device.

1. **Preview** shows how many records would be restored, how many already exist (skipped) and how many are unreadable (skipped). Nothing changes.
2. **Confirm** by typing `RESTORE`.
3. Records are inserted with the user's own session (so only into their own account) using `ON CONFLICT DO NOTHING`: an existing record is never overwritten, and running the restore twice adds nothing the second time. A record also counts as already present when amount, currency, merchant and time match.

Restored records stay in Aturan for **60 days after the restore** before they are archived again.

## Setup (one time, no installs, browser only)

1. **Supabase (dev project)** → SQL editor → run `supabase/migrations/20261202020000_drive_backup.sql` and then `20261202030000_service_role_grants.sql`.
2. **Google Cloud Console** (https://console.cloud.google.com), signed in with the Google account that owns the app:
   1. Create a project (for example "Aturan").
   2. *APIs & Services → Library* → enable **Google Drive API**.
   3. *Google Auth Platform* (OAuth consent screen): app name, support email, audience **External**. Under *Data access* add the scope `https://www.googleapis.com/auth/drive.file`.
   4. **Keep the app in Testing** (*Audience → Add users*: add your own Google account as a test user). Publishing to *In production* needs a domain you own, so this project stays in Testing. Google gives refresh tokens a **7-day** lifetime in Testing, so you reconnect about once a week (Settings shows a banner). Nothing is deleted while the connection is expired.
   5. *Clients → Create client → Web application*. Add **Authorized redirect URIs**: `https://<your-production-domain>/api/google/callback` and the preview URL you test with, `https://<branch-preview-url>/api/google/callback`. Copy the client ID and secret.
3. **Vercel → Project → Environment Variables** (Preview, and Production when it exists):

   | Variable | Value |
   | --- | --- |
   | `GOOGLE_CLIENT_ID` | from Google |
   | `GOOGLE_CLIENT_SECRET` | from Google |
   | `TOKEN_ENCRYPTION_KEY` | 32 random bytes, base64 |
   | `CRON_SECRET` | any long random string (cron jobs run only on Production) |

   A random value can be made in the browser: open DevTools → Console on any page and run `btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))`. Do not paste secrets into chats or commit them. **Keep `TOKEN_ENCRYPTION_KEY` safe**: if it is lost or changed, stored Google connections can't be read and each user simply reconnects Drive (nothing is deleted meanwhile).
4. **Redeploy** so the variables take effect.
5. Open **Settings → Google Drive backup → Connect Google Drive**.

## Testing

Google and Drive cannot be called from the automated test environment, so the tests use fakes that mimic Drive (uploads, checksums, quota, revoked access, tampering) and a real throwaway PostgreSQL for the SQL rules:

- `tests/unit/backup-engine.test.ts`: backup, idempotency, busy, verified retention, every failure path above, cross-user isolation.
- `tests/unit/backup-report.test.ts`: report numbers, per-currency separation, CSV/JSON/PDF validity, encryption, OAuth helpers.
- `tests/unit/backup-restore.test.ts`: restore parsing, duplicate handling, status labels, OAuth state.
- `tests/api/google-oauth.test.ts`: connect/callback security, token never stored in the clear, cron authorisation.
- `tests/api/archive-actions.test.ts`: manual backup guards, restore preview/confirm.
- `tests/db/backup.test.ts`: the purge function, claim, archive register, privileges, RLS, disconnect rules.

The live Google flow (consent screen, a real upload) can only be tried by connecting a real Google account on the deployed preview; see the pull request for the checklist.

## Limits worth knowing

- Files use the user's own Google storage (15 GB free, shared with Gmail and Photos). A month of personal spending is a few KB to a few hundred KB.
- A Google refresh token also stops working if the user revokes access, or after six months of not being used.
- Vercel Hobby: one cron run per day, ±59 minutes, production only (see `docs/FREE_TIER_COMPLIANCE.md`).
