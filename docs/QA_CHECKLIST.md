# QA checklist

Automated checks run in CI (`npm run verify`, `npm run test:e2e`). This list covers what only a person on a real iPhone can confirm. Use the HTTPS preview URL and **synthetic** data only.

## Automated (must be green)
- [ ] `npm run verify`: typecheck, lint, unit and API tests, database tests, production build
- [ ] `npm run test:e2e`: 27 browser tests on an iPhone-sized screen

## Sign-in
- [ ] Sign up, confirm email, sign in, sign out
- [ ] Visiting `/dashboard` signed out sends you to the login page

## Capturing expenses
- [ ] Setup page shows your secret and the Shortcut guide
- [ ] A synthetic SMS (for example "RM12.50 spent at TEST CAFE") through the Shortcut creates one expense
- [ ] Sending the same message again does not create a duplicate
- [ ] A promotion message is ignored
- [ ] Add, edit and delete an expense by hand

## Reading the data
- [ ] Dashboard totals match the list; different currencies are never added together
- [ ] Analytics and Budgets pages load and update after adding an expense
- [ ] Export CSV opens in Numbers/Excel with correct columns

## PWA
- [ ] Add to Home Screen; the app opens full screen with the Aturan icon
- [ ] Airplane mode shows the offline page, not an error
- [ ] After reconnecting, data is fresh (nothing stale from the cache)

## Google Drive backup
- [ ] Settings → Connect Google Drive shows only "See, edit, create files this app created"
- [ ] Archive → Generate monthly report creates `Aturan Archive/<year>/` in your Drive with PDF, CSV and JSON files named by date range
- [ ] The PDF opens and its totals match the app
- [ ] Records older than 60 days disappear from Aturan only after the backup shows "Verified"
- [ ] Restore from the JSON shows a preview, needs the typed word `RESTORE`, and a second restore adds nothing
- [ ] Disconnect leaves your Drive files untouched

## Production smoke test (after go-live)
- [ ] Production URL opens over HTTPS
- [ ] You can sign up on production and see an empty dashboard
- [ ] One synthetic Shortcut message arrives on production
- [ ] Vercel → Cron Jobs shows `/api/cron/backup` registered
