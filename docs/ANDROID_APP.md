# Aturan AutoTrack for Android

A small native companion app (Kotlin, Jetpack Compose, Material 3) that reads payment
notifications on an Android phone and sends them to the person's Aturan account. It replaces
the iPhone Shortcut on Android: no Shortcuts, no automations, no manual forwarding.

Source: [`android/`](../android). Server API: [ANDROID_API.md](ANDROID_API.md).

## How it works

```
Android notification ──► PaymentListenerService (NotificationListenerService, every app)
                              │  background coroutine, never the main thread
                              ▼
                         CaptureProcessor (in memory)
                           • paused or signed out → ignore
                           • chat / SMS / email → skip (unless "Include SMS bank alerts")
                           • muted app → skip
                           • OTP / TAC / password → drop  (SensitiveFilter)
                           • not a payment → drop          (TransactionDetector)
                              │ payments only
                              ▼
                         Room queue (text encrypted with an Android Keystore key)
                              │ WorkManager, needs network, exponential backoff
                              ▼
                         POST /api/android/transactions  (idempotency key per notification)
                              │
                              ▼
                         Aturan parses again, saves to the same expenses table → dashboard
```

- **Nothing that isn't a payment is stored or sent.** It is checked in memory and dropped.
- **One-time codes are dropped on the phone and refused again by the server.**
- **Payment text is wiped from the phone as soon as Aturan saves it.** A short summary
  (amount, shop, status) stays in the History tab for 30 days.
- **Unclear payments are not guessed.** The server returns `needs_review` and the app shows them
  under History › Review, where the person corrects and saves them, or marks them "Not a payment".
- **Duplicates:** the same notification posted again or updated has the same key and is sent
  once. The same text from the same app within 2 minutes is marked "Duplicate, skipped". The
  server's 60-second duplicate check and 30-day idempotency keys catch the rest.

### The detector

`android/core` is plain Kotlin with no Android code, so it is unit tested on the JVM.
A notification counts as a payment only when it has an amount with a currency (RM, MYR, S$, SGD,
US$, USD, Rp, IDR, or EUR, GBP, JPY and a few other codes; those are converted to ringgit when saved) **and** wording that says money moved (spent, paid, received, transfer,
DuitNow, QR payment, withdrawal, refund, top-up, Malay equivalents and so on). Balances,
promotions and failed or declined payments are ignored. The wording lives in
`ParsingRules.kt` as data so new banks' phrasing can be added without changing the logic.

### Sign-in and security

- Signs in with the normal Aturan email and password. No separate account.
- The Supabase access token lasts about an hour; the refresh token rotates on every refresh.
  Both are encrypted (AES-256-GCM, key in the Android Keystore) before being saved.
- HTTPS only (`usesCleartextTraffic=false`). App backups are off, so tokens and the queue never
  go to cloud backups.
- **Disconnect and sign out** tells Aturan to disconnect the phone, signs the session out, and
  deletes everything the app stored, including payments not yet sent (the app warns first and
  offers Sync now).

### Background behaviour, honestly

- Keeps working when the app is closed, in the background or the screen is locked, as long as
  Notification Access is on. Android starts the listener itself.
- No internet: payments wait in the queue and are sent when the connection is back.
- After a phone restart Android normally reconnects the listener by itself, and WorkManager
  jobs survive restarts. This is Android's behaviour, not something the app can guarantee.
- **Not guaranteed** after a force-stop, after Notification Access is turned off, or on phones
  whose maker limits background apps. The app shows the real state on its Status screen and
  offers a shortcut to the battery settings.
- Some apps or Android versions hide notification content. Those can't be read; the app counts
  them so the person knows.

## Installing (for testers)

1. On the Android phone, open the APK link from the Aturan AutoTrack page.
2. When Android asks, allow your browser (or Files app) to **install unknown apps**. This is a
   setting for that one app only. Don't turn off any other security setting.
3. Open Aturan AutoTrack, sign in, read the disclosure, and turn on Notification Access.
4. On Android 13 and later, if the Notification Access switch is greyed out ("restricted
   setting"), open Settings › Apps › Aturan AutoTrack › ⋮ › **Allow restricted settings**, then try again.

## Building

Everything builds in GitHub Actions (`.github/workflows/android.yml`); nothing needs to be
installed on a laptop.

- Every pull request and push to `main` that touches `android/` runs the unit tests and builds
  an APK. Download it from the workflow run's **Artifacts**.
- To publish a **GitHub Release** (tag `android-v<versionName>`, which the website links to):
  run the workflow by hand from the Actions tab with **publish** ticked, push a tag
  `android-vX.Y.Z`, or push a commit whose message contains `[android-release]`.
- The version is in `android/version.properties`. Raise `versionCode` for every release.

### Signing

Without signing secrets, CI signs the APK with a temporary debug key and names it
`aturan-autotrack-vX.Y.Z-test.apk`. It installs and works, and the app shows "Test build".
Because the key changes on every CI run, **a newer test build can't install over an older one;
uninstall the old one first.**

For a proper release (`aturan-autotrack-vX.Y.Z.apk`) that updates in place, add these four
repository secrets in GitHub › Settings › Secrets and variables › Actions:

| Secret | What it is |
|---|---|
| `ATURAN_KEYSTORE_BASE64` | The release keystore file, base64-encoded |
| `ATURAN_KEYSTORE_PASSWORD` | The keystore password |
| `ATURAN_KEY_ALIAS` | The key's alias |
| `ATURAN_KEY_PASSWORD` | The key's password |

Creating a keystore needs `keytool`, which comes with Java. Without installing anything, open a
free GitHub Codespace on this repository (Code › Codespaces) and run:

```bash
keytool -genkeypair -v -keystore aturan-release.jks -alias aturan -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 aturan-release.jks > keystore.txt
```

Paste the contents of `keystore.txt` into `ATURAN_KEYSTORE_BASE64`, then download
`aturan-release.jks` somewhere safe (a password manager) and delete both files from the
Codespace. **Never commit the keystore.** If it's lost, future versions can't update the
installed app; people would have to uninstall and reinstall.

## Testing

| Scenario | How it was checked |
|---|---|
| Payments recognised (card, online, DuitNow, QR, transfer, ATM, e-wallet, refund, received) | Unit tests in `android/core` (JVM) |
| Non-financial notifications dropped | Unit tests (`dropsNonFinancial`) |
| OTP / TAC / passwords dropped | Unit tests on the phone side and the server side |
| Duplicate notifications | Unit tests for keys; server idempotency covered by API and database tests |
| Expired session, disconnected phone, bad input, rate limits | Server API tests (`tests/api/android.test.ts`) |
| Upload replay safety, one person's keys and phones isolated | Database tests (`tests/db/android.test.ts`) |
| Access granted / denied / revoked, listener connect and reconnect, hidden content, no internet, app restart, phone restart, battery restrictions | **Needs a real phone.** See the checklist below. |

### Real-phone checklist

Use invented test notifications only (for example from a notification-test app), never real
bank messages.

1. Install, sign in, and accept the disclosure. Deny Notification Access: the app should stay on
   "Enable Automatic Tracking".
2. Grant access and come back: the Status screen should show Notification Access On and
   Listener Connected.
3. Post a test payment notification such as `RM12.50 spent at Test Cafe`. It should appear in
   History and on the Aturan dashboard within a minute.
4. Post a chat message and a code such as `Your TAC is 123456`. Neither should appear anywhere.
5. Turn on airplane mode, post a payment, turn airplane mode off: it should send by itself.
6. Post the same payment twice: only one entry on the dashboard.
7. Pause tracking, post a payment: nothing should be detected. Resume.
8. Restart the phone without opening the app, then post a payment.
9. Turn Notification Access off: the Status screen should say so.
10. Disconnect and sign out: History is emptied and the app returns to sign-in.
