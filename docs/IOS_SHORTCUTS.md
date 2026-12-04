# iOS Shortcuts and installing Aturan on your iPhone

Everything here uses the Shortcuts app and Safari that come with iOS. No installs, no paid services.

> **Use invented messages while testing.** Never paste a real bank message into the parser test page, a chat or an issue. The Setup page has a built-in test that sends a made-up message.

## 1. Add Aturan to your Home Screen
1. Open your Aturan address in **Safari** (not inside another app).
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the new icon. It runs full-screen like an app. Sign in once more there: the Home Screen app keeps its own sign-in, separate from Safari.

What works offline: the app opens and shows an "You're offline" page. Your expenses, budgets and totals always come from the server and are never stored on the phone by the service worker, so a lost or shared phone can't leak them from a cache.

## 2. What iOS can and can't trigger on
On iOS 26 and older there is **no** automation trigger for "an app notification arrived". iOS 27 adds one: **When I receive a notification from** (pick the apps, add filters such as *Title contains payment*), which can sit at the top of the Aturan Shortcut itself. The guided setup in the app (AutoTrack) shows it with real screenshots. For older iPhones these options exist:

| Source | How | Good for |
| --- | --- | --- |
| **Apple Pay / Wallet** | Automation trigger **Transaction** ("When I tap one of my cards or passes") | Anything paid with Apple Pay |
| **SMS** | Automation trigger **Message** (filter by sender or "Message Contains") | Banks that send transaction SMS |
| **Share Sheet** | A shortcut that accepts text from the Share menu | Text you can select in Messages, Mail or Notes |
| **Manually** | **Add** on the Dashboard | Everything else |

The Transaction trigger passes the merchant and amount to the Shortcut as variables. Which fields appear, and how the amount is written (with or without a currency symbol), depends on your iOS version and bank, so **check your own result with the Test step in section 4** and adjust the text accordingly.

## 3. Add the Shortcut
### Easy way: the ready-made template
The Setup page has an **Add Shortcut to my iPhone** button that opens a shared copy of **Aturan Send**. It contains no secret. On your iPhone, with Setup open in Safari:
1. Copy your **endpoint** (Setup, step 1) and generate and copy your **secret** (step 2).
2. Tap **Add Shortcut to my iPhone**. The Shortcuts app opens. Tap **Set Up Shortcut**.
3. It asks for the **endpoint** and the **secret**. Paste each, replacing the `PASTE-SECRET-HERE` placeholder, then tap **Add Shortcut**.
4. Test it (section 4). If it never asked for the endpoint and secret, open Aturan Send, tap the **Get contents of** step and fill in the URL and the `webhook_secret` field by hand.
5. Create the automation in section 3b.

Each person must do this on their own phone with their own secret: iOS doesn't let a website create Shortcuts or automations for you.

### Or build it yourself

Build one reusable shortcut called **Aturan Send** that sends any text to Aturan, then let your automations call it.

#### 3a. Aturan Send
1. Shortcuts tab → **+**, and name it `Aturan Send`.
2. Add **Get Contents of URL**:
   - URL: the endpoint shown on the **Setup** page (`https://<your-address>/api/ingest`). Use your **production** address once you have one.
   - Show More → Method **POST**.
   - Headers: `Content-Type` = `application/json`.
   - Request Body **JSON** with three Text fields: `webhook_secret` (your secret from Setup), `raw_text` (the variable **Shortcut Input**) and `source` (for example `iOS Shortcut`).
3. Add **Get Dictionary Value** for `message` from **Contents of URL**, then **Show Notification** with it. `message` is a ready-made friendly sentence such as "Successfully entered RM 12.50 from Grab into Aturan!", or a short plain explanation when something was not saved. (`status` is the short code in the table below. Use it only if you want to react to the result in your own way.) If your Shortcut still reads `status`, tap that word in the step and type `message`.
4. In the shortcut's details, turn on **Show in Share Sheet** (Text), so you can test by sharing text to it.

#### 3b. Automations that call it
In the **Automation** tab create a **Personal Automation**, choose **Run Immediately** (if it asks for confirmation each time, switch from "Ask Before Running"), and add **Run Shortcut → Aturan Send**:
- **Apple Pay:** trigger **Transaction**, pick your cards. First add a **Text** action: type `Purchase of RM`, insert the **Amount**, type ` at `, insert the **Merchant**, type ` using Apple Pay.` Use that Text as the input to Run Shortcut. If your Amount already includes a currency symbol such as `RM`, leave out the `RM` you typed; use `S$` for Singapore dollars. A bare `$` is ambiguous and is not saved automatically.
- **SMS:** trigger **Message** (a sender, or **Message Contains** such as `spent`). Use the **Message** as the input to Run Shortcut.

### Optional: share the Shortcut as a one-tap template
A website can't create a Shortcut on your iPhone, but it can link to one. To offer an "Add Shortcut" button on the Setup page:
1. Build **Aturan Send** as in 3a, but put a placeholder such as `PASTE-SECRET-HERE` in `webhook_secret` (never your real secret: whatever is in the shortcut when you share it goes into the link).
2. In the Shortcut's settings, open **Setup** and add **Import Questions** for the endpoint and the secret, so whoever adds it is asked for them and none are stored in the shared copy.
3. Tap **Share → Copy iCloud Link** and set that link as `NEXT_PUBLIC_SHORTCUT_URL` in Vercel (see `DEPLOYMENT.md`). The button appears on Setup after the next deploy.
4. The automation (Apple Pay or Message trigger) can't be shared; each person still creates it once in the Automation tab.

### Keep the secret secret
- The secret lives inside the Shortcut. **Don't share the Shortcut** (a shared link includes the secret) and don't post screenshots of it.
- If it leaks, open **Setup → Rotate secret**, then update the Shortcut. The old secret stops working immediately.
- Aturan stores only a hash of the secret, so it can't show it to you again.

## What Aturan tells apart (Phase 8)
Aturan reads each message as one of three things, and keeps them apart:

| Type | Example (invented) | Counted as spending? |
| --- | --- | --- |
| Spent | `RM12.50 spent at Test Cafe using card ending 1234.` | Yes |
| Received | `RM250.00 received from Test Person.` | No. Shown as money in. |
| Top-up | `You have topped up RM50.00 into your Touch 'n Go eWallet from Maybank.` | No. It is your own money moving into a wallet. |

For each one Aturan also saves **from** and **to**: where the money came from and where it went. It gets the bank or app name from the Shortcut's `source` field. If your Shortcut doesn't name the bank, type it in square brackets in front of the message, for example `[Maybank] RM12.50 spent at Test Cafe`. A message that is unclear is never saved by guessing; add it by hand with the Add button (choose Spent, Received or Top-up).

Setel, Petronas and Shell go to **Fuel**. Touch 'n Go toll and parking payments go to **Tolls & Parking**. GrabFood and foodpanda go to **Food & Drink**, GrabMart and pandamart to **Groceries**, and Grab rides to **Transport**.

## 4. Test it
1. On **Setup**, tap **Generate secret** and copy it into your Shortcut.
2. Still on Setup, tap **Send test request**. You should see a success message and a RM1.00 "Aturan Setup Test" expense marked *test* on the Dashboard.
3. In Notes, type a made-up message such as `RM7.00 spent at Test Cafe using card ending 1234.`, select it and use Share → Aturan Send.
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
