# Going to production

The production address used throughout is **https://aturan.vercel.app** (free; a custom `.com` costs money). Use this exact address, with no trailing slash, in every step below so Supabase, Google, Vercel and the Shortcut all agree. Check it is yours in Vercel → project `aturan` → Settings → Domains.

All steps are in a web browser. Cost stays RM0: do not add a card anywhere. See [DEPLOYMENT.md](DEPLOYMENT.md) for the full variable table and [GOOGLE_DRIVE_INTEGRATION.md](GOOGLE_DRIVE_INTEGRATION.md) for Google.

## 1. Create the production database
1. Supabase dashboard → **New project** → name `aturan-prod`, Free plan, Singapore.
2. **SQL Editor** → run every file in `supabase/migrations/` **in filename order** (all five, including `20261202030000_service_role_grants.sql` and `20261202040000_malaysian_money_flow.sql`). Each must say "Success".
3. **Authentication → URL Configuration**: Site URL = `https://aturan.vercel.app`; Redirect URLs = `https://aturan.vercel.app/**`.
4. **Project Settings → API Keys**: copy the URL, the publishable key and the secret key.

## 2. Set Vercel variables for **Production only**
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (all from `aturan-prod`), `NEXT_PUBLIC_APP_URL` (= `https://aturan.vercel.app`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, a **new** `TOKEN_ENCRYPTION_KEY` (32 random bytes, base64) and a long random `CRON_SECRET`. Optional: `NEXT_PUBLIC_SHORTCUT_URL`.

Make sure the production variables are **not** ticked for Preview, and the dev ones are not ticked for Production.

## 3. Google redirect address
In Google Cloud → Credentials → your OAuth client → **Authorised redirect URIs**, add `https://aturan.vercel.app/api/google/callback`. The app stays in **Testing** mode with you as a test user, so renew the Drive connection about once a week (Settings shows a banner).

## 4. Deploy
Merge to `main`. Vercel builds Production automatically. Check **Vercel → Settings → Cron Jobs** lists `/api/cron/backup`.

## 5. First-run check
Follow "Production smoke test" in [QA_CHECKLIST.md](QA_CHECKLIST.md). Then, on your iPhone, point the Shortcut at the production URL using a fresh secret from Setup.

## If something fails
- Backup error text names the step and a code. `42501` or `PGRST202` means a migration was not run; `SUPABASE_SECRET_KEY` wrong means the Vercel variable is the wrong key.
- Changing a Vercel variable needs a redeploy.
- Nothing is ever deleted unless the Drive backup was verified, so a failed backup is safe to retry.
