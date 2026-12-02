# iOS Shortcuts and installing Aturan on your iPhone

Everything here uses the Shortcuts app and Safari that come with iOS. No installs, no paid services.

> **Use invented messages while testing.** Never paste a real bank message into the parser test page, a chat or an issue. The Setup page has a built-in test that sends a made-up message.

## 1. Add Aturan to your Home Screen
1. Open your Aturan address in **Safari** (not inside another app).
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the new icon. It runs full-screen like an app. Sign in once more there: the Home Screen app keeps its own sign-in, separate from Safari.

What works offline: the app opens and shows an "You're offline" page. Your expenses, budgets and totals always come from the server and are never stored on the phone by the service worker, so a lost or shared phone can't leak them from a cache.

## 2. What iOS can and can't trigger on
iOS has **no** automation trigger for "any app notification arrived", so Aturan can't read a banking app's push notification by itself. These options do exist:

| Source | How | Good for |
| --- | --- | --- |
| **Apple Pay / Wallet** | Automation trigger **Transaction** ("When I tap one of my cards or passes") | Anything paid with Apple Pay |
| **SMS** | Automation trigger **Message** (filter by sender or "Message Contains") | Banks that send transaction SMS |
| **Share Sheet** | A shortcut that accepts text from the Share menu | Text you can select in Messages, Mail or Notes |
| **Manually** | **Add** on the Dashboard | Everything else |

The Transaction trigger passes the merchant and amount to the Shortcut as variables. Which fields appear, and how the amount is written (with or without a currency symbol), depends on your iOS version and bank, so **check your own result with the Test step in section 4** and adjust the text accordingly.

## 3. Build the Shortcut
Create a shortcut with these actions (names are as they appear in the Shortcuts app).

1. **Text** (this is the message sent to Aturan). Examples:
   - SMS: choose **Shortcut Input** (the message text).
   - Apple Pay: type `Purchase of RM`, insert the **Amount** variable, type ` at `, insert the **Merchant** variable, type ` using Apple Pay.` If your Amount already includes a currency symbol such as `RM`, leave out the `RM` you typed. Use `S$` for Singapore dollars, and so on. A bare `$` is treated as ambiguous and will not be saved automatically.
2. **Get Contents of URL**
   - URL: the endpoint shown on the **Setup** page (`https://<your-address>/api/ingest`). Use your **production** address once you have one.
   - Show More → Method: **POST**
   - Headers: `Content-Type` = `application/json`
   - Request Body: **JSON**, with three Text fields:
     - `webhook_secret` = your secret from the Setup page
     - `raw_text` = the **Text** from step 1
     - `source` = a label such as `Maybank SMS` or `Apple Pay`
3. **Get Dictionary Value** for `status` from the previous result.
4. **Show Notification** with that status, so you can see what happened.

Then in the **Automation** tab, create a **Personal Automation** with the trigger from section 2, set it to **Run Immediately**, and make it run your shortcut. If it asks for confirmation each time, switch from "Ask Before Running" to "Run Immediately".

### Optional: share the Shortcut as a one-tap template
A website can't create a Shortcut on your iPhone, but it can link to one. To offer an "Add Shortcut" button on the Setup page:
1. Build the Shortcut as above, but leave the endpoint and secret empty.
2. In the Shortcut's settings, open **Setup** and add **Import Questions** for the endpoint and the secret, so whoever adds it is asked for them and none are stored in the shared copy.
3. Tap **Share → Copy iCloud Link** and set that link as `NEXT_PUBLIC_SHORTCUT_URL` in Vercel (see `DEPLOYMENT.md`). The button appears on Setup after the next deploy.
4. The automation (Apple Pay or Message trigger) can't be shared; each person still creates it once in the Automation tab.

### Keep the secret secret
- The secret lives inside the Shortcut. **Don't share the Shortcut** (a shared link includes the secret) and don't post screenshots of it.
- If it leaks, open **Setup → Rotate secret**, then update the Shortcut. The old secret stops working immediately.
- Aturan stores only a hash of the secret, so it can't show it to you again.

## 4. Test it
1. On **Setup**, tap **Generate secret** and copy it into your Shortcut.
2. Still on Setup, tap **Send test request**. You should see a success message and a RM1.00 "Aturan Setup Test" expense marked *test* on the Dashboard.
3. Run your Shortcut by hand with a made-up message, for example `RM7.00 spent at Test Cafe using card ending 1234.`
4. Remove the test rows with **Settings → Delete test expenses**.

### What the answers mean
| `status` | Meaning |
| --- | --- |
| `success` | Saved. |
| `ignored_duplicate_transaction` | Same amount, currency and merchant within 60 seconds of one you already have. Normal when two notifications describe one purchase. |
| `ignored_promotional_message` | Looked like marketing, so it was ignored. |
| `invalid_transaction` | Aturan wasn't sure (no amount, ambiguous `$`, several amounts, money received, a declined payment). Nothing was saved. Add it by hand. |
| `unauthorized` | The secret is wrong or was rotated. Copy the current one. |
| `invalid_request` | The body isn't JSON, a field is missing, or the `Content-Type` header isn't `application/json`. |
| `rate_limited` | Too many requests or too many wrong secrets from one place. Wait a minute. |
| `error` | Server problem. Try again later. |

### Troubleshooting
- **The Shortcut result is a web page, not JSON.** You are probably calling a preview address protected by Vercel Authentication, which blocks Shortcuts. Use the production address, or switch the protection off for testing (see `DEPLOYMENT.md`).
- **Nothing runs after a purchase.** Open Settings → Shortcuts → Automation, check the automation is enabled and set to Run Immediately.
- **Wrong currency or "invalid_transaction" for Apple Pay.** Compare the text you build with the Parser test page and adjust the symbol, as described in step 1.
- **Offline when it fires.** The request fails and is not retried by iOS. Add that expense by hand.
