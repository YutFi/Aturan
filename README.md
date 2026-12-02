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
| 6 | Google Drive backups and 60-day retention | Done |
| 7 | QA and production deploy | In review |
| 8 | Malaysian merchants, money in and top-ups, light/dark design, splash, plain-language setup | In review |

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment (browser-only)](docs/DEPLOYMENT.md)
- [iPhone install and iOS Shortcuts](docs/IOS_SHORTCUTS.md)
- [Google Drive backup, retention and restore](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [Free-tier compliance](docs/FREE_TIER_COMPLIANCE.md)
- [Going to production](docs/PRODUCTION_GUIDE.md)
- [Security review](docs/SECURITY_REVIEW.md)
- [QA checklist](docs/QA_CHECKLIST.md)

## Commands
`npm run dev` · `npm run verify` (typecheck, lint, unit tests, DB isolation tests, production build)
