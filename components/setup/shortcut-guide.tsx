import Link from "next/link";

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

/** Extra help for people who want more detail. The main setup is the picture guide on the AutoTrack page. */
export function ShortcutGuide() {
  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="drive-heading">
        <div>
          <h2 id="drive-heading" className="text-lg font-semibold">Keep a safe copy in Google Drive</h2>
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

      <section className="card space-y-2 p-4 sm:p-5" aria-labelledby="bank-heading">
        <h2 id="bank-heading" className="text-lg font-semibold">Tell Aturan which bank it came from</h2>
        <p className="text-sm text-muted">Aturan reads where the money came from and where it went. If you type the bank name in square brackets in front of the message, it uses that name, for example <code className={code}>[Maybank] RM12.50 spent at Test Cafe</code>. In your Shortcut, add a <strong className="text-text">Text</strong> action: type <code className={code}>[Maybank] </code> then insert the message.</p>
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
          <li>Add <strong>Get Dictionary Value</strong> for <code className={code}>message</code> (a friendly sentence like “Successfully entered RM12.50 from Shop into Aturan!”), then <strong>Show Notification</strong> with only that value. Do not add <strong>Contents of URL</strong> to the notification text, or the raw reply shows up under your sentence.</li>
        </ol>
      </details>
    </div>
  );
}
