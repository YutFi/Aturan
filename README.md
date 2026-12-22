<div align="center">

<img src="docs/assets/banner.png" alt="Aturan: Your Money. Your Rules. The wallet home in night mode and Money health in day mode, on two iPhone mockups." width="100%" />

<br />

# Aturan

**A private, mobile-first expense tracker for iPhone and Android, built for Malaysia.**
Payment notifications from your bank and wallet apps (Maybank, CIMB, Touch 'n Go, Setel, GrabPay and more) are sent to Aturan by an iPhone Shortcut or the Aturan AutoTrack Android app, read automatically, and turned into tidy spending.

<br />

[![Install on Android](https://img.shields.io/badge/Install_on_Android-APK_1.0.0-3ddc84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/YutFi/Aturan/releases/download/android-v1.0.0/aturan-autotrack-v1.0.0-test.apk)
[![Live app](https://img.shields.io/badge/Live_app-aturan.vercel.app-8b5cf6?style=for-the-badge&logo=vercel&logoColor=white)](https://aturan.vercel.app)
[![CI](https://img.shields.io/github/actions/workflow/status/YutFi/Aturan/verify.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/YutFi/Aturan/actions/workflows/verify.yml)
[![Cost](https://img.shields.io/badge/Cost-RM0-16a34a?style=for-the-badge)](docs/FREE_TIER_COMPLIANCE.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)](LICENSE)

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ecf8e?style=flat-square&logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5a0fc8?style=flat-square&logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6e9f18?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2ead33?style=flat-square&logo=playwright&logoColor=white)

[Screenshots](#screenshots) · [Features](#features) · [How it works](#how-it-works) · [Get started](#get-started) · [Tech stack](#tech-stack) · [Docs](#docs)

<sub>Android: the button downloads a test build of Aturan AutoTrack. Allow your browser to install unknown apps when asked, then follow the steps on the AutoTrack page after you sign in.</sub>

</div>

<br />

## Screenshots

All screenshots are taken from the real app with invented demo data, in the frosted **glass look** (which can be switched off in Settings). No real bank message or account is shown.

### Night mode
<table>
  <tr>
    <th>Dashboard</th><th>Analytics</th><th>Budgets</th><th>AutoTrack setup</th><th>Monthly archive</th>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/dashboard-dark.png" width="170" alt="Dashboard in night mode" /></td>
    <td><img src="docs/assets/screens/analytics-dark.png" width="170" alt="Analytics in night mode" /></td>
    <td><img src="docs/assets/screens/budgets-dark.png" width="170" alt="Budgets in night mode" /></td>
    <td><img src="docs/assets/screens/autotrack-dark.png" width="170" alt="AutoTrack setup in night mode" /></td>
    <td><img src="docs/assets/screens/archive-dark.png" width="170" alt="Monthly archive in night mode" /></td>
  </tr>
</table>

### Day mode
<table>
  <tr>
    <th>Dashboard</th><th>Analytics</th><th>Budgets</th><th>AutoTrack setup</th><th>Monthly archive</th>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/dashboard-light.png" width="170" alt="Dashboard in day mode" /></td>
    <td><img src="docs/assets/screens/analytics-light.png" width="170" alt="Analytics in day mode" /></td>
    <td><img src="docs/assets/screens/budgets-light.png" width="170" alt="Budgets in day mode" /></td>
    <td><img src="docs/assets/screens/autotrack-light.png" width="170" alt="AutoTrack setup in day mode" /></td>
    <td><img src="docs/assets/screens/archive-light.png" width="170" alt="Monthly archive in day mode" /></td>
  </tr>
</table>

## Features

| | |
| --- | --- |
| 🧠 **Reads payment messages** | A built-in parser in plain TypeScript. No AI service and no paid API. It tells apart money you **spent**, money you **received** and your own **top-ups** (for example bank to Touch 'n Go), so only real spending counts. |
| ⚡ **AutoTrack setup** | A friendly guide with one step per screen and real pictures. Pick your bank apps, add the Shortcut, and paste your key into the Shortcut. That is all, with no test step. Android has its own guided app setup. |
| 📊 **Dashboard, analytics, budgets** | Monthly totals, top categories, plain-language insights and budgets, with Malaysian categories such as Fuel and Tolls & Parking. Brand badges (Shopee, Grab, Petronas and more) mark each payment. Different spellings of one shop ("GRAB*A-123", "Grab Malaysia") are shown and counted as one, with the original text kept underneath. Change a category once and Aturan remembers it for that shop, with no outside service. Everything is shown in ringgit (MYR): money paid or received in another currency is converted automatically, and the original amount is kept. |
| 👛 **Wallet home** | The home screen opens on a swipeable wallet: the whole month first, then one card per bank or e-wallet filled in from your payments. Tap a card to filter your transactions. Quick tiles lead to Bills, Budgets, Money health and the Loan calculator. |
| 💚 **Money health and loan calculator** | A score out of 100 for how much of the money that came in you kept, and a loan calculator for reducing-balance and flat-rate loans. Budgets also suggests a limit per category from your last three months. |
| 🏛️ **Tax and payments** | A Payments tab with a Malaysian income tax estimate and filing reminder, a zakat calculator and a road tax lookup. Nothing new is stored. These are estimates to help you plan, not tax advice. |
| 🧾 **Receipt scanning and questions** | Take or choose a receipt photo and Aturan reads the total, shop and date on your phone (open-source OCR served from the app itself). You confirm the amount before it is saved, and the photo is never uploaded. A question box on the dashboard answers things like "how much on Grab in November?" from your own records with fixed rules, no AI service. |
| 🔁 **Recurring bills** | Add things you pay regularly (Unifi, Netflix, rent) and Aturan reminds you on the dashboard before each one is due, and tells you when a bill's price goes up. |
| 🔎 **Second-look alerts** | A payment far above a shop's usual amount, or the same amount charged twice within minutes, shows on the dashboard for a week. Worked out from your own payments only, with no outside service. |
| 🪟 **Glass look, light and dark** | Frosted, translucent cards, a floating tab bar and glass pop-up sheets. Real blur is used on only three surfaces to stay smooth, the welcome screen is a still greeting, and a **Glass look** switch in Settings turns it off (it also starts off when your iPhone has Reduce Transparency on). Made for one-handed iPhone use, from the smallest iPhone SE to the Pro Max. Add it to your Home Screen to use it like a native app. |
| ☁️ **Google Drive backups** | Each month is saved as a PDF report, a CSV and a JSON backup in `Aturan Archive/<year>/` in **your own** Drive. Records older than 60 days leave the database only after the backup has been downloaded back and verified. |
| 🔒 **Private by design** | Every person has their own account and their own private key for the Shortcut. Keys are shown once, expenses are never cached on the phone, and row level security protects every row. |
| 💸 **Free to run** | Vercel Hobby, Supabase free tier and Google Drive. RM0, no card needed. |

## How it works

```mermaid
flowchart LR
  A["Bank or wallet app<br/>(payment notification)"] --> B["iPhone Shortcut<br/>personal automation"]
  B -- "HTTPS POST with your private key" --> C["/api/ingest<br/>Next.js on Vercel"]
  C --> D["Parser<br/>spent, received or top-up"]
  D --> E[("Supabase Postgres<br/>row level security")]
  E --> F["Aturan app<br/>dashboard, analytics, budgets"]
  E -- "monthly, then verified" --> G["Google Drive<br/>PDF, CSV and JSON"]
```

1. A payment notification arrives on your iPhone.
2. A Shortcut automation sends the text to Aturan with your private key.
3. The parser reads the amount, merchant and kind of payment, and the expense is saved in your account.
4. You see it in the app straight away, and a monthly backup goes to your Google Drive.

> **Honest about iOS:** a website cannot read your notifications by itself. Aturan uses the one trigger iOS really offers for this: the **app notification** automation in the Shortcuts app (iOS 27 or later). The setup guide walks you through it.

## Get started

**Using the live app (you or a friend)**
1. Open **<https://aturan.vercel.app>** on your iPhone in Safari and register.
2. Follow the **Setup** guide: make your private key, add the Shortcut, and pick your bank apps.
3. Optionally connect Google Drive for monthly backups.
4. Add Aturan to your Home Screen (the guide shows the four taps) to get the icon on your phone.

Use invented messages when testing. Never paste a real bank message into a public place.

**Running your own copy** needs a free Supabase project, a free Vercel account and a Google Cloud OAuth client. The browser-only walkthrough is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and the production checklist is in [docs/PRODUCTION_GUIDE.md](docs/PRODUCTION_GUIDE.md).

```bash
npm install
npm run dev          # http://localhost:3000, needs the environment variables from docs/DEPLOYMENT.md
```

## Tech stack

| Layer | Choice |
| --- | --- |
| App | [Next.js 16](https://nextjs.org) App Router, React 19, TypeScript, installable PWA |
| Styling | [Tailwind CSS 4](https://tailwindcss.com) with design tokens, [Lucide](https://lucide.dev) icons |
| Database and sign-in | [Supabase](https://supabase.com): Postgres, Auth, Row Level Security. `aturan-prod` is live; a separate dev project is used for testing. |
| Hosting | [Vercel](https://vercel.com) Hobby. Every push to `main` deploys. A daily cron runs the backups. |
| Capture | An iPhone Shortcut posts each payment message to `/api/ingest` |
| Parser | Pure TypeScript with Malaysian bank, wallet and merchant rules |
| Backups | Google Drive API, in your own Drive |
| Validation | [Zod](https://zod.dev) |
| Tests | [Vitest](https://vitest.dev), Postgres isolation tests, [Playwright](https://playwright.dev) on iPhone screen sizes |
| Cost | RM0 on free tiers |

Keys and secrets live only in Vercel and Supabase settings. They are never stored in this repository.

## Project structure

```text
app/
├── (app)/              # Signed-in screens: dashboard, analytics, budgets, bills, autotrack, setup, archive, settings
├── api/                # ingest (Shortcut), cron (daily backup), google (Drive OAuth), parser-test
├── auth/ login/        # Sign-in, email confirmation and password reset
components/             # UI by area: autotrack, budgets, charts, dashboard, drive, expenses, setup ...
lib/
├── parser.ts           # Payment message parser
├── autotrack.ts        # AutoTrack status and setup logic
├── backup/ drive/      # Monthly report, verified Drive backup and retention
└── supabase/           # Browser, server and admin clients
supabase/migrations/    # Database schema, RLS policies and functions
tests/                  # unit, api, db (Postgres), e2e (Playwright)
docs/                   # Architecture, deployment, security and guides
```

## Testing and quality

| Command | What it runs |
| --- | --- |
| `npm run verify` | Type check, lint, unit and API tests, database isolation tests, production build |
| `npm run test:e2e` | Browser tests across iPhone screen sizes against an in-memory stand-in for Supabase |
| `npm run test:db` | Row level security and ingestion tests on a real Postgres |

Work happens on feature branches. `main` only receives tested changes, and CI runs the checks on every pull request.

## Docs

| Guide | What is inside |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | How the pieces fit together |
| [Deployment](docs/DEPLOYMENT.md) | Browser-only deployment steps |
| [Going to production](docs/PRODUCTION_GUIDE.md) | The production checklist |
| [iPhone and Shortcuts](docs/IOS_SHORTCUTS.md) | Home Screen install and the Shortcut |
| [Android app](docs/ANDROID_APP.md) | Install Aturan AutoTrack, privacy, signing and the phone checklist |
| [Android API](docs/ANDROID_API.md) | How the app signs in and uploads payments |
| [Google Drive](docs/GOOGLE_DRIVE_INTEGRATION.md) | Backup, 60-day retention and restore |
| [Free-tier compliance](docs/FREE_TIER_COMPLIANCE.md) | Why it costs RM0 |
| [Security review](docs/SECURITY_REVIEW.md) | Threats and how they are handled |
| [QA checklist](docs/QA_CHECKLIST.md) | Manual checks before a release |

## Roadmap

- [x] Foundation, parser, ingest API, dashboard, analytics, budgets
- [x] PWA, iPhone Shortcut and Google Drive backups with verified 60-day retention
- [x] Security review, end-to-end tests and production launch
- [x] Malaysian merchants, money in and top-ups, purple light and dark design
- [x] AutoTrack guided setup and dashboard status
- [x] Android AutoTrack app, recurring bills, smart insights and a friendlier setup guide
- [x] Glass look with a Settings switch
- [ ] Real-world testing with more banks and wallets, then wider use

## Contributing

Ideas and fixes are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, and report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

Aturan is released under the [MIT License](LICENSE). You are free to use, copy and change it, as long as the license notice stays. Please never share your own keys or real bank messages when you ask for help.

<div align="center">

<br />

Made with care in Malaysia 🇲🇾 · **Your Money. Your Rules.**

</div>
