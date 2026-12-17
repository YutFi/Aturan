/**
 * "Connect" lets the Shortcut keep the Aturan key by itself, so nobody has to copy and paste it.
 *
 * How it works: the setup page makes a key, then opens the Shortcut named "Aturan" with the key as its
 * input, using the Shortcuts app's own link format. The Shortcut notices the input starts with
 * CONNECT_PREFIX, saves the key in its own file and stops. Later, when a payment alert arrives, the
 * Shortcut reads that file. The key goes from this page to the Shortcuts app on the same phone and is
 * never sent anywhere else.
 */
export const SHORTCUT_NAME = "Aturan";
export const CONNECT_PREFIX = "aturan-key:";

/** The link that runs the Aturan Shortcut with the key as its input. Returns null for an empty key. */
export function buildConnectUrl(key: string): string | null {
  const clean = key.trim();
  if (!clean) return null;
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(CONNECT_PREFIX + clean)}`;
}
