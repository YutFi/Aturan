import Link from "next/link";
import { InstallSteps } from "@/components/setup/install-banner";
import { getShortcutUrl } from "@/lib/shortcut-link";

const code = "rounded bg-surface-2 px-1.5 py-0.5 text-[0.85em]";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent-strong">{n}</span>
      <div className="min-w-0 space-y-1 text-sm">
        <h4 className="text-base font-semibold">{title}</h4>
        {children}
      </div>
    </li>
  );
}

/** Setup help written for someone who has never used Shortcuts. Same content as docs/IOS_SHORTCUTS.md, in plain words. */
export function ShortcutGuide({ stepTwo }: { stepTwo: React.ReactNode }) {
  const shortcutUrl = getShortcutUrl();
  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="install-heading">
        <div>
          <h2 id="install-heading" className="text-lg font-semibold">Step 1. Install the Shortcut</h2>
          <p className="mt-1 text-sm text-muted">The Shortcut is a free helper from Apple that is already on your iPhone. Aturan gives you a ready-made one, so you do not build anything.</p>
        </div>
        <InstallSteps url={shortcutUrl} onSetupPage />
      </section>

      {stepTwo}

      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="connect-heading">
        <div>
          <h2 id="connect-heading" className="text-lg font-semibold">Step 3. Connect the Shortcut to Aturan</h2>
          <p className="mt-1 text-sm text-muted">After you tap “Set Up Shortcut”, it asks two questions. Come back to this page, copy the answers from below, and paste them in.</p>
        </div>
        <ol className="space-y-4">
          <Step n={1} title="Copy your address">
            <p className="text-muted">Use the “Your Aturan address” box in Step 2. Tap <strong className="text-text">Copy</strong>.</p>
          </Step>
          <Step n={2} title="Paste it into the Shortcut">
            <p className="text-muted">Switch to the Shortcuts app. Where it says <em>URL</em> or <em>Endpoint</em>, press and hold, then tap <strong className="text-text">Paste</strong>.</p>
          </Step>
          <Step n={3} title="Do the same with your private key">
            <p className="text-muted">Tap <strong className="text-text">Make my private key</strong> in Step 2, then <strong className="text-text">Copy</strong>. Paste it where the Shortcut says <code className={code}>PASTE-SECRET-HERE</code>.</p>
          </Step>
          <Step n={4} title="Tap “Add Shortcut”">
            <p className="text-muted">That is it. The Shortcut is ready.</p>
          </Step>
        </ol>
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-xs text-muted">
          Your private key is like a password for the Shortcut. Never send it to anyone or put it in a screenshot. If you think someone saw it, tap <strong className="text-text">Make a new key</strong> in Step 2 and paste the new one into the Shortcut.
        </p>
      </section>

      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="auto-heading">
        <div>
          <h2 id="auto-heading" className="text-lg font-semibold">Step 4. Make it run by itself</h2>
          <p className="mt-1 text-sm text-muted">An iPhone can only watch two things on its own: <strong className="text-text">Apple Pay payments</strong> and <strong className="text-text">text messages (SMS)</strong>. Notifications from other apps cannot be read, so add those by hand with the Add button on Home.</p>
        </div>

        <h3 className="text-base font-semibold">For text messages from your bank</h3>
        <ol className="space-y-4">
          <Step n={1} title="Open the Shortcuts app and tap “Automation”"><p className="text-muted">It is the tab at the bottom, next to “Shortcuts”.</p></Step>
          <Step n={2} title="Tap the + button, then “Message”">
            <p className="text-muted">Under <strong className="text-text">Sender</strong>, choose your bank. Under <strong className="text-text">Message Contains</strong>, type a word that is in its alerts, such as <code className={code}>RM</code>.</p>
          </Step>
          <Step n={3} title="Choose “Run Immediately”, then tap Next">
            <p className="text-muted">This lets it work without asking you every time.</p>
          </Step>
          <Step n={4} title="Add the action “Run Shortcut” and pick “Aturan Send”">
            <p className="text-muted">Tap <strong className="text-text">Input</strong> and choose <strong className="text-text">Message</strong>. Tap Done.</p>
          </Step>
        </ol>

        <h3 className="text-base font-semibold">For Apple Pay</h3>
        <p className="text-sm text-muted">Same as above, but in step 2 choose <strong className="text-text">Transaction</strong> and pick your cards. Then add a <strong className="text-text">Text</strong> action that says <em>Purchase of RM</em>, the <em>Amount</em>, <em> at </em> and the <em>Merchant</em>, and give that text to Aturan Send.</p>

        <div className="rounded-xl border border-border bg-surface-2 p-4 text-sm">
          <p className="font-semibold">Tell Aturan which bank it came from</p>
          <p className="mt-1 text-muted">Aturan reads where the money came from and where it went. If you type the bank name in square brackets in front of the message, it uses that name. For example <code className={code}>[Maybank] RM12.50 spent at Test Cafe</code>. In the automation, add a <strong className="text-text">Text</strong> action: type <code className={code}>[Maybank] </code> then insert <em>Message</em>.</p>
        </div>
      </section>

      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="drive-heading">
        <div>
          <h2 id="drive-heading" className="text-lg font-semibold">Step 5. Keep a safe copy in Google Drive</h2>
          <p className="mt-1 text-sm text-muted">Aturan saves a copy of each month in <strong className="text-text">your own</strong> Google Drive: a report, a spreadsheet file and a backup file. Old records are removed from Aturan only after the copy is saved and checked. You can skip this for now, but do it before your records are 60 days old.</p>
        </div>
        <ol className="space-y-4">
          <Step n={1} title="Open Settings and tap “Connect Google Drive”">
            <p className="text-muted">Go to <Link href="/settings" className="font-medium text-accent-strong underline">Settings</Link> and look for the box called <strong className="text-text">Google Drive backup</strong>.</p>
          </Step>
          <Step n={2} title="Choose your Google account">
            <p className="text-muted">Sign in with the Google account whose Drive should keep your copies.</p>
          </Step>
          <Step n={3} title="If Google says it has not checked Aturan, tap “Continue”">
            <p className="text-muted">This message is normal for a personal app. Aturan only asks to manage the files it makes itself. It cannot see your other files.</p>
          </Step>
          <Step n={4} title="Keep every permission box ticked, then tap “Continue”">
            <p className="text-muted">If a box is left empty, Aturan cannot save the copy and will ask you to try again.</p>
          </Step>
          <Step n={5} title="Tap “Check and back up now”">
            <p className="text-muted">Back in Settings, press this button. Open Google Drive: you should see a folder called <strong className="text-text">Aturan Archive</strong>, with a folder for each year inside it.</p>
          </Step>
        </ol>
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-xs text-muted">
          About once a week Google asks you to connect again. Settings then shows a banner with a <strong className="text-text">Reconnect Google Drive</strong> button. Tap it and repeat steps 2 to 4. Nothing is deleted while the connection is down.
        </p>
      </section>

      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="know-heading">
        <h2 id="know-heading" className="text-lg font-semibold">What Aturan can tell apart</h2>
        <ul className="space-y-2 text-sm">
          <li><strong>Spent</strong> <span className="text-muted">like “RM12.50 spent at Test Cafe”. Counted in your spending, budgets and charts.</span></li>
          <li><strong>Received</strong> <span className="text-muted">like “RM250.00 received from Ali”. Shown as money in, never as spending.</span></li>
          <li><strong>Top-up</strong> <span className="text-muted">like “topped up RM50 into Touch &apos;n Go eWallet”. Your own money moving into a wallet, so it is not spending.</span></li>
        </ul>
        <p className="text-xs text-muted">Offers and adverts are ignored. If a message is unclear, Aturan keeps it out instead of guessing. You can add it by hand.</p>
      </section>

      <details className="card px-4 py-3 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Build the Shortcut yourself instead (advanced)</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5">
          <li>Create a shortcut named <strong>Aturan Send</strong> with <strong>Get Contents of URL</strong>: your address, Method <strong>POST</strong>, header <code className={code}>Content-Type: application/json</code>, body type <strong>JSON</strong>.</li>
          <li>JSON fields: <code className={code}>webhook_secret</code> (your private key), <code className={code}>raw_text</code> (<em>Shortcut Input</em>), <code className={code}>source</code> (for example “Maybank Notification”).</li>
          <li>Add <strong>Get Dictionary Value</strong> for <code className={code}>status</code>, then <strong>Show Notification</strong>.</li>
        </ol>
      </details>
    </div>
  );
}
