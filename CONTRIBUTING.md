# Contributing to Aturan

Thank you for helping. Aturan is a small personal project, so a few simple rules keep it safe and calm.

## Ground rules
- **Never use real bank data.** Test with invented messages only. Do not paste real payment messages, account numbers, keys or tokens into code, issues, pull requests or screenshots.
- **Nothing paid.** Every dependency and service must work on a free tier with no card.
- **Secrets stay out of the repository.** Keys live only in Vercel and Supabase settings.

## Workflow
1. Make a branch from `main` (for example `fix-budget-rounding`).
2. Keep each pull request to one change, and say what changed and how you checked it.
3. Run `npm run verify` (and `npm run test:e2e` for screen changes) before you open the pull request.
4. `main` only receives tested changes. CI must be green before a merge, and every push to `main` deploys to the live app.

## Useful commands
| Command | Use |
| --- | --- |
| `npm run dev` | Start the app locally |
| `npm run verify` | Type check, lint, tests, database tests and build |
| `npm run test:e2e` | Browser tests on iPhone screen sizes |
| `node scripts/readme-screenshots.mjs` | Retake the README screenshots after `npm run build` |

## Database changes
Add a new file in `supabase/migrations/` instead of editing an old one. Keep row level security on, and add a test in `tests/db/`.
