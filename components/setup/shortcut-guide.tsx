import Link from "next/link";

const code = "rounded bg-surface-2 px-1.5 py-0.5 text-[0.85em]";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Short extra help. The main setup is the picture guide on the AutoTrack page. */
export function ShortcutGuide() {
  return (
    <div className="space-y-5 text-sm">
      <Block title="Keep a safe copy in Google Drive">
        <ol className="list-decimal space-y-1.5 pl-5 text-muted">
          <li>Open <Link href="/settings" className="font-medium text-accent-strong underline">Settings</Link> and tap <strong className="text-text">Connect Google Drive</strong>.</li>
          <li>Pick your Google account. If Google says it has not checked Aturan, tap <strong className="text-text">Continue</strong>. This is normal.</li>
          <li>Keep every box ticked, tap <strong className="text-text">Continue</strong>, then tap <strong className="text-text">Back up now</strong>.</li>
        </ol>
        <p className="text-xs text-muted">About once a week Google asks you to connect again. Tap <strong className="text-text">Reconnect Google Drive</strong> in Settings. Nothing is deleted while it is disconnected.</p>
      </Block>

      <Block title="Choose the bank yourself">
        <p className="text-muted">Aturan reads the bank from the alert. To set it yourself, start the message with the bank in brackets, like <code className={code}>[Maybank] RM12.50 spent at Test Cafe</code>.</p>
      </Block>

      <Block title="What Aturan understands">
        <ul className="space-y-1.5">
          <li><strong>Spent</strong> <span className="text-muted">counts in your spending.</span></li>
          <li><strong>Received</strong> <span className="text-muted">shows as money in.</span></li>
          <li><strong>Top-up</strong> <span className="text-muted">is your own money moving to a wallet, so it is not spending.</span></li>
        </ul>
        <p className="text-xs text-muted">Adverts are ignored. If Aturan is not sure, it leaves the message out. You can add it by hand.</p>
      </Block>

      <details className="rounded-xl border border-border px-4 py-1">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Build the Shortcut yourself (advanced)</summary>
        <ol className="list-decimal space-y-2 pb-3 pl-5">
          <li>Make a shortcut named <strong>Aturan Send</strong> with <strong>Get Contents of URL</strong>: your address, Method <strong>POST</strong>, header <code className={code}>Content-Type: application/json</code>, body type <strong>JSON</strong>.</li>
          <li>JSON fields: <code className={code}>webhook_secret</code> (your key), <code className={code}>raw_text</code> (<em>Shortcut Input</em>), <code className={code}>source</code> (for example “Maybank Notification”).</li>
          <li>Add <strong>Get Dictionary Value</strong> for <code className={code}>message</code>, then <strong>Show Notification</strong> with only that value. Do not add <strong>Contents of URL</strong> to the notification.</li>
        </ol>
      </details>
    </div>
  );
}
