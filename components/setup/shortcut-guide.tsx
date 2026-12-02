import { getShortcutUrl } from "@/lib/shortcut-link";

const code = "rounded bg-bg px-1";

/** In-app version of docs/IOS_SHORTCUTS.md, kept on the Setup page so the steps are at hand on the phone. */
export function ShortcutGuide() {
  const shortcutUrl = getShortcutUrl();
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold">5. Add the iPhone Shortcut</h2>
      <p className="text-sm text-muted">
        iOS can&apos;t read every app notification. It can react to <strong className="text-text">Apple Pay</strong> payments
        (trigger: Transaction) and to <strong className="text-text">SMS</strong> messages (trigger: Message). Anything else you can add by hand.
        Do this on your iPhone, with this page open in Safari.
      </p>

      {shortcutUrl && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Easy way: add the ready-made shortcut</h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Copy your <strong>endpoint</strong> (step 1) and your <strong>secret</strong> (step 2, after Generate secret). Keep this page open.</li>
            <li>Tap the button below. The Shortcuts app opens and shows <strong>Aturan Send</strong>.</li>
            <li>Tap <strong>Set Up Shortcut</strong> (or <strong>Add Shortcut</strong>). It asks two questions:
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
                <li><em>Endpoint / URL</em>: paste the endpoint you copied.</li>
                <li><em>Webhook secret</em>: paste your secret, replacing <code className={code}>PASTE-SECRET-HERE</code>.</li>
              </ul>
            </li>
            <li>Tap <strong>Add Shortcut</strong> to finish.</li>
            <li><strong>Test it:</strong> type this invented message in Notes, select it, tap Share, then <strong>Aturan Send</strong> (scroll to the bottom of the share sheet and tap <em>Edit Actions</em> if it isn&apos;t listed): <code className={code}>RM7.00 spent at Test Cafe using card ending 1234.</code> You should get a <strong>success</strong> notification and see the expense on the Dashboard.</li>
          </ol>
          <a href={shortcutUrl} rel="noopener noreferrer" className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong">
            Add Shortcut to my iPhone
          </a>
          <p className="text-xs text-muted">
            If the Shortcut doesn&apos;t ask for the endpoint and secret, open <strong>Aturan Send</strong> in the Shortcuts app, tap its
            <strong> Get contents of</strong> step and fill in the URL and the <code className={code}>webhook_secret</code> field by hand.
            If the notification says <em>unauthorized</em>, the secret is wrong; if it shows a Vercel login page, preview protection is blocking it (see the guide).
          </p>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Then: make it run automatically</h3>
        <p className="text-sm text-muted">In the Shortcuts app open the <strong className="text-text">Automation</strong> tab, tap <strong className="text-text">+</strong>, and create a Personal Automation:</p>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li><strong>Apple Pay:</strong> trigger <strong>Transaction</strong>, pick your cards, choose <strong>Run Immediately</strong>. Add a <strong>Text</strong> action: type <em>Purchase of RM</em>, insert the <em>Amount</em>, type <em> at </em>, insert the <em>Merchant</em>, type <em> using Apple Pay.</em> Then add <strong>Run Shortcut → Aturan Send</strong> with that Text as input.</li>
          <li><strong>SMS:</strong> trigger <strong>Message</strong>. Set <strong>Sender</strong> to your bank&apos;s SMS sender and <strong>Message Contains</strong> to a word from its purchase alerts. Choose <strong>Run Immediately</strong>, then add <strong>Run Shortcut → Aturan Send</strong> with the <em>Message</em> as input.</li>
        </ul>
      </div>

      <details className="rounded-xl border border-border bg-surface-2 px-4 py-3">
        <summary className="min-h-8 cursor-pointer font-medium">Build the shortcut yourself instead</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>Create a shortcut named <strong>Aturan Send</strong> with <strong>Get Contents of URL</strong>: the endpoint above, Method <strong>POST</strong>, header <code className={code}>Content-Type: application/json</code>, body type <strong>JSON</strong>.</li>
          <li>JSON fields: <code className={code}>webhook_secret</code> (your secret), <code className={code}>raw_text</code> (the variable <em>Shortcut Input</em>), <code className={code}>source</code> (for example &ldquo;iOS Shortcut&rdquo;).</li>
          <li>Add <strong>Get Dictionary Value</strong> for <code className={code}>status</code>, then <strong>Show Notification</strong> with it.</li>
        </ol>
      </details>

      <p className="text-xs text-muted">
        Keep the secret private: never share your own copy of the shortcut or post screenshots showing the secret. If it leaks, rotate it above and update the shortcut.
        Full guide: <code>docs/IOS_SHORTCUTS.md</code> in the repository.
      </p>
    </section>
  );
}
