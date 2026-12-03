# Aturan

**Your Money. Your Rules.**

**Live app: [https://aturan.vercel.app](https://aturan.vercel.app)**

Aturan is a private, mobile-first expense tracker for iPhone, built for Malaysia. Payment messages from your bank, Apple Pay, Touch 'n Go, Setel, GrabPay and similar apps are sent to Aturan by an iPhone Shortcut, read automatically, and shown as spending, money received or wallet top-ups. It runs as an installable web app (PWA), costs RM0 to run, and keeps a safe copy of every month in your own Google Drive.

## What it does
- **Reads payment messages** with a built-in parser (no AI service, no paid API). It tells apart money you **spent**, money you **received** and your own **top-ups** (for example bank to Touch 'n Go), and keeps them separate so only real spending counts in your totals and budgets.
- **Dashboard, analytics and budgets** with Malaysian categories such as Fuel and Tolls & Parking.
- **Light and dark purple design**, a welcome splash that greets you by name, and an Add to Home Screen button with a step-by-step guide.
- **Google Drive backup:** each month is saved as a PDF report, a CSV and a JSON backup in `Aturan Archive/<year>/` in your own Drive. Records older than 60 days are removed from the database only after the backup has been downloaded back and verified.
- **Private by design:** each person has their own account and their own private key for the Shortcut. The app never caches your expenses on the phone, and your private key is shown only once, when you create it.

## Getting started (for you or a friend)
1. Open **https://aturan.vercel.app** on your iPhone in Safari and register.
2. Open **Setup** and follow the five steps: install the Shortcut, make your private key, connect the two, make it run by itself, and connect Google Drive.
3. Tap **Add to Home Screen** on the Dashboard to get the Aturan icon on your phone.

Use invented messages when testing. Never paste a real bank message into a public place.

## Status
| Phase | Scope | State |
| --- | --- | --- |
| 1 | Repository inspection | Done |
| 2 | Foundation: Next.js, Tailwind, Supabase auth, migrations, RLS | Done |
| 3 | Transaction parser and `/api/ingest` | Done |
| 4 | Dashboard, expenses, analytics, budgets, setup, settings | Done |
| 5 | PWA and iOS Shortcuts | Done |
| 6 | Google Drive backups and 60-day retention | Done |
| 7 | QA, security review, end-to-end tests, production guide | Done, live |
| 8 | Malaysian merchants, money in and top-ups, purple light/dark design, splash greeting, plain-language setup, new logo | Done, live |
| Next | Real-world testing with synthetic messages, then wider use | Ongoing |

Production runs on Vercel (Hobby plan) with a separate production Supabase project (`aturan-prod`). Google Drive stays in Google's Testing mode, so the connection is renewed about once a week.

## Built with
Next.js (App Router) and TypeScript, Tailwind CSS, Supabase (Auth, Postgres, Row Level Security), Vercel, Google Drive API, Vitest and Playwright. Everything is on free tiers, no card needed.

## Tech and hosting
| Part | What it is |
| --- | --- |
| Code | GitHub repository `YutFi/YExpenses_Tracker`. `main` only gets tested changes. |
| App | Next.js (App Router) and TypeScript, installable as a phone web app (PWA). |
| Hosting | Vercel (Hobby plan) at https://aturan.vercel.app. Every push to `main` deploys. |
| Database and sign-in | Supabase (Auth, Postgres, Row Level Security). `aturan-prod` is the live project; a separate dev project is used for testing. |
| Backups | Google Drive, in your own Drive under `Aturan Archive/<year>/`. |
| Capture | An iPhone Shortcut posts each payment message to `/api/ingest`. |
| Cost | Everything runs on free tiers, RM0, no card needed. |

Keys and secrets live only in Vercel and Supabase settings. They are never stored in this repository.

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment (browser-only)](docs/DEPLOYMENT.md)
- [Going to production](docs/PRODUCTION_GUIDE.md)
- [iPhone install and iOS Shortcuts](docs/IOS_SHORTCUTS.md)
- [Google Drive backup, retention and restore](docs/GOOGLE_DRIVE_INTEGRATION.md)
- [Free-tier compliance](docs/FREE_TIER_COMPLIANCE.md)
- [Security review](docs/SECURITY_REVIEW.md)
- [QA checklist](docs/QA_CHECKLIST.md)

## Commands
`npm run dev` · `npm run verify` (typecheck, lint, unit tests, DB isolation tests, production build) · `npm run test:e2e` (browser tests across iPhone screen sizes)

Work happens on feature branches; `main` only receives tested changes, and every push to `main` deploys to the live app.
