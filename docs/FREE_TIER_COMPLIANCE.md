# Free-tier compliance

Target operating cost: **RM0**. This is a goal, not a guarantee. Providers change their limits and pricing, so re-check this page's sources every few months. Facts below were read from the providers' own pages on **2 December 2026**.

**Rule for this project:** never add a payment method, enable paid usage, or turn on an add-on without the owner's explicit approval.

## Providers

### Supabase (Free plan): database and authentication
Source: https://supabase.com/pricing

| Item | Free plan |
| --- | --- |
| Active projects | 2 (Aturan uses one for development, one for production) |
| Database size | 500 MB per project |
| File storage | 1 GB |
| Egress | 5 GB (+5 GB cached) |
| Monthly active users | 50,000 |
| Automatic backups | **Not included** |
| Log retention | 1 day |
| Inactivity | **Projects pause after 1 week of inactivity**. They can be unpaused from the dashboard. |
| Card required | Not stated on the pricing page |
| Overage | Not described for Free. Spend caps are described for Pro only. |

Risks and how Aturan handles them:
- **Pausing.** A paused project rejects logins and iOS Shortcut requests until it's resumed. Regular use keeps it active, and the daily Vercel cron job for the Drive backup (Phase 6) also touches the database.
- **No backups.** This is why the Google Drive monthly archive is part of the design (Phase 6).
- **Auth emails.** Supabase's built-in email sender is meant for testing and is heavily rate-limited (a few emails per hour). Sign-up confirmations and password resets can hit this limit. Aturan shows a clear "try again later" message. Custom SMTP is allowed on Free, but it would need a free SMTP provider. None is configured, and none will be without approval.
- **500 MB.** One expense row is well under 1 KB, so years of personal use fit. The 60-day retention policy (Phase 6) keeps it small anyway.

### Vercel (Hobby plan): hosting, HTTPS previews, cron
Sources: https://vercel.com/docs/plans/hobby, https://vercel.com/docs/cron-jobs/usage-and-pricing

| Item | Hobby |
| --- | --- |
| Function invocations | 1,000,000 / month |
| Active CPU | 4 CPU-hours / month |
| Fast data transfer | 100 GB / month |
| Deployments | 100 / day |
| Cron jobs | 100 per project, **at most once per day**, timing accurate to about ±59 min |
| Preview protection | Vercel Authentication is available for preview and production. Password protection is Pro only. |
| Over the limit | The feature stops until the 30-day window resets. You are not charged. |
| Card required | Only to upgrade to Pro |
| Use | Hobby is for personal, non-commercial projects. Aturan is a personal tool. |

Risks: a once-a-day cron is enough for the monthly backup check. If the app is ever used commercially, Hobby no longer applies.

### GitHub (Free): code hosting and CI
Source: https://docs.github.com/billing/reference/product-usage-included

- Repositories and pull requests are free.
- GitHub Actions minutes are free for public repositories. Private repositories get a monthly allowance, and the CI job here takes a few minutes per run.
- **Codespaces are not needed** for this project. If used: 120 core-hours and 15 GB of storage a month (about 60 hours on a 2-core machine). Without a payment method on file, usage is **blocked** at the limit, not billed.

### Google Drive API (personal backups, Phase 6)
Sources: https://developers.google.com/workspace/drive/api/guides/api-specific-auth, https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification

- The Drive API itself is free. Each user's files count against **their own** Google storage (15 GB free, shared with Gmail and Photos).
- Aturan will request only `drive.file`, which Google classes as **non-sensitive** and recommends for most apps. It lets Aturan see only the files Aturan created.
- While the OAuth app's publishing status is **Testing**, Google issues refresh tokens that **expire in 7 days** for apps requesting Drive scopes (only apps limited to name, email and profile are exempt; source: https://developers.google.com/identity/protocols/oauth2). Publishing to **In production** needs a domain you own, which a free personal project may not have. So Aturan stays in **Testing** with the owner as a test user: the connection must be renewed about once a week (Settings shows a reconnect banner, and nothing is deleted while it is expired). A refresh token also stops working if the user revokes access or does not use it for six months. See `docs/GOOGLE_DRIVE_INTEGRATION.md` for the setup.
- Vercel Cron runs at most **once per day** on Hobby, so Aturan also checks for missing months whenever the app is opened.

## Paid services deliberately avoided
No AI APIs (parsing is pure TypeScript), no banking or aggregation APIs, no paid email, analytics, monitoring or UI libraries.

## If a limit is reached
| Situation | Effect | What to do |
| --- | --- | --- |
| Supabase paused | Login and ingestion fail | Resume the project in the Supabase dashboard |
| Supabase auth email limit | Sign-up and reset emails are delayed | Wait an hour, or add free custom SMTP after approval |
| Vercel monthly limit | Functions stop until the window resets | Wait, or reduce usage. Never auto-upgrade. |
| Google Drive full | Backups fail, and Supabase records are **kept** | Free up Drive space |
