# Security

Aturan handles personal spending information, so security problems matter.

## Reporting a problem
Please **do not open a public issue** for a security problem. Use GitHub's private reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. Describe what you found and how to see it, using invented data only.

## What Aturan does to stay safe
- Each person has their own account, and Postgres row level security protects every row.
- The Shortcut private key is shown once and stored only as a hash.
- The Google Drive refresh token is encrypted (AES-256-GCM) and the access token is only kept in memory. Backups go to the person's own Drive.
- Secrets live only in Vercel and Supabase settings, never in this repository.

The full review is in [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).
