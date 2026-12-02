import { getShortcutUrl } from "@/lib/shortcut-link";

/** Short in-app version of docs/IOS_SHORTCUTS.md so the steps are at hand while building the Shortcut. */
export function ShortcutGuide() {
  const shortcutUrl = getShortcutUrl();
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold">Build the iPhone Shortcut</h2>
      <p className="text-sm text-muted">
        iOS can&apos;t read every app notification. It can react to <strong className="text-text">Apple Pay</strong> payments
        (trigger: Transaction) and to <strong className="text-text">SMS</strong> messages (trigger: Message). Anything else you can add by hand.
      </p>
      {shortcutUrl && (
        <div className="space-y-2">
          <a href={shortcutUrl} rel="noopener noreferrer" className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong">
            Add Shortcut to my iPhone
          </a>
          <p className="text-xs text-muted">Opens the Shortcuts app. When it asks, paste the endpoint and secret from above. You still create the Apple Pay or SMS automation yourself (step 4).</p>
        </div>
      )}
      <details className="group rounded-xl border border-border bg-surface-2 px-4 py-3">
        <summary className="min-h-8 cursor-pointer font-medium">Steps in the Shortcuts app</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>Create a shortcut named <strong>Aturan Send</strong> with <strong>Get Contents of URL</strong>: the endpoint above, Method <strong>POST</strong>, header <code className="rounded bg-bg px-1">Content-Type: application/json</code>, body type <strong>JSON</strong>.</li>
          <li>JSON fields: <code className="rounded bg-bg px-1">webhook_secret</code> (your secret), <code className="rounded bg-bg px-1">raw_text</code> (the variable <em>Shortcut Input</em>), <code className="rounded bg-bg px-1">source</code> (for example &ldquo;iOS Shortcut&rdquo;).</li>
          <li>Add <strong>Get Dictionary Value</strong> for <code className="rounded bg-bg px-1">status</code>, then <strong>Show Notification</strong> with it.</li>
          <li>In the Automation tab, make a Personal Automation (Transaction for Apple Pay, or Message for SMS), choose <strong>Run Immediately</strong>, and add <strong>Run Shortcut → Aturan Send</strong>. For Apple Pay, first build the text <em>Purchase of RM</em> + Amount + <em> at </em> + Merchant + <em> using Apple Pay.</em> and pass it in; for SMS pass the Message.</li>
        </ol>
        <p className="mt-3 text-xs text-muted">
          Keep the secret private: don&apos;t share the Shortcut or post screenshots of it. Test with an invented message first.
          The full guide, including what each answer means, is <code>docs/IOS_SHORTCUTS.md</code> in the repository.
        </p>
      </details>
    </section>
  );
}
