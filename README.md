# Aturan

Your Money. Your Rules.

Aturan is a mobile-first personal expense tracker (PWA). Work happens on feature branches; `main` only receives tested, reviewed changes.

## Status

| Phase | Scope | State |
| --- | --- | --- |
| 1 | Repository inspection | Done |
| 2 | Foundation: Next.js, Tailwind, Supabase auth, migrations, RLS | Done |
| 3 | Transaction parser and `/api/ingest` | Done |
| 4 | Dashboard, expenses, analytics, budgets, setup, settings | Done |
| 5 | PWA and iOS Shortcuts | Done |
| 6 | Google Drive backups and 60-day retention | In review |
| 7 | QA and production deploy | Not started |

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment (browser-only)](docs/DEPLOYMENT.md)
- [iPhone install and iOS Shortcuts](docs/IOS_SHORTCUTS.md)
- [Google Drive backup, retention and restore](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [Free-tier compliance](docs/FREE_TIER_COMPLIANCE.md)

## Commands
`npm run dev` · `npm run verify` (typecheck, lint, unit tests, DB isolation tests, production build)
