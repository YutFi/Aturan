# Deployment

Everything below is done in a web browser. Nothing needs to be installed.

## Environments

| Environment | Vercel | Supabase project | Data |
| --- | --- | --- | --- |
| Development / preview | Preview deployments (every branch) | `aturan-dev` | Synthetic test data only |
| Production | Production deployment (`main`) | `aturan-prod` | Your real records |

Preview URLs are reachable by anyone who has the link unless Vercel Authentication is on. **Never point a preview at the production database.**

## 1. Supabase (once per project, for dev and then prod)
1. Sign in at https://supabase.com/dashboard with GitHub and choose **New project**. Use the Free plan, name it `aturan-dev` (then `aturan-prod`), pick a strong database password and the **Singapore** region.
2. **Create the tables.** Open **SQL Editor → New query**, paste the full contents of each file in `supabase/migrations/` in filename order (run only the files you haven't run before; to update an existing project, run just the new ones), and click **Run**. It should finish with "Success. No rows returned".
3. **Auth settings.** Go to **Authentication → URL Configuration**:
   - *Site URL*: the production URL (for dev, the preview URL is fine).
   - *Redirect URLs*: add `http://localhost:3000/**`, your production URL followed by `/**`, and for the dev project a wildcard for previews, e.g. `https://*-<your-vercel-scope>.vercel.app/**`.
4. **Keys.** Go to **Project Settings → API Keys** and copy the Project URL, the **publishable** key and the **secret** key. The secret key goes only into Vercel's server-side variables.

> Supabase's built-in email sender is rate-limited and meant for testing. See `FREE_TIER_COMPLIANCE.md`.

## 2. Vercel
1. Sign in at https://vercel.com with GitHub on the **Hobby** plan, and don't add a card.
2. **Add New → Project**, import `YExpenses_Tracker`, and keep the Next.js defaults.
3. **Settings → Environment Variables.** Add each variable for the right environment:

| Variable | Preview | Production |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | dev URL | prod URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | dev publishable key | prod publishable key |
| `SUPABASE_SECRET_KEY` | dev secret key | prod secret key |
| `NEXT_PUBLIC_APP_URL` | *(leave empty)* | `https://<your-production-domain>` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Phase 6) | from your Google Cloud OAuth client | same |
| `TOKEN_ENCRYPTION_KEY` (Phase 6) | 32 random bytes, base64 | a different value |
| `CRON_SECRET` (Phase 6) | *(not needed: cron runs on Production only)* | long random string |
| `NEXT_PUBLIC_SHORTCUT_URL` (optional) | *(leave empty)* | iCloud share link of your Shortcut template; adds an "Add Shortcut" button on Setup |

The Google and encryption variables are explained step by step in [GOOGLE_DRIVE_INTEGRATION.md](GOOGLE_DRIVE_INTEGRATION.md). Run every new file in `supabase/migrations/` in the matching Supabase project's SQL editor before using the feature. Phase 8 adds `20261202040000_malaysian_money_flow.sql` (new categories, money received, wallet top-ups).

4. Redeploy so the variables take effect. Each pushed branch gets its own HTTPS preview URL, shown on the pull request and in the Vercel dashboard. Open that URL in Safari on your iPhone.

## 3. Preview protection
Vercel Authentication (free on Hobby) can require a Vercel login for previews under **Settings → Deployment Protection**. It also blocks iOS Shortcuts from posting to a preview, so ingestion tests on previews need it off or a bypass. Because previews use only the dev database with synthetic data, leaving them public is acceptable. Production must use the prod database.

## 4. Production
Production deploys only from `main`, and `main` only receives pull requests that passed `npm run verify` in CI and were tested on the iPhone preview.

## Local development (optional)
```bash
cp .env.example .env.local   # fill in the dev project values
npm install
npm run dev
npm run verify               # typecheck, lint, unit tests, DB tests, build
```
`npm run test:db` needs PostgreSQL server binaries (for example on GitHub's CI runners). Without them it skips, unless `REQUIRE_DB_TESTS=1` is set.
