/**
 * The iCloud share link of the Aturan Shortcut template. It contains no secret and asks nothing on import.
 * The setup page's Connect button hands it the key (see lib/shortcut-connect.ts), and it saves the key in a file
 * to use as webhook_secret. It has the notification trigger for MAE, TNG eWallet and Setel, and shows the
 * friendly `message` from the API. Never replace it with a link
 * from a Shortcut that has a real key typed into it, because a shared Shortcut carries that key.
 * NEXT_PUBLIC_SHORTCUT_URL can override it. Only real iCloud Shortcuts links are accepted, so a typo
 * or a bad value can never turn the "Add Shortcut" button into a link to somewhere else.
 */
export const DEFAULT_SHORTCUT_URL = "https://www.icloud.com/shortcuts/88489fee0527425baaf99faffc27b4f4";

export function parseShortcutUrl(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const hostOk = url.hostname === "www.icloud.com" || url.hostname === "icloud.com";
    if (url.protocol !== "https:" || !hostOk || !url.pathname.startsWith("/shortcuts/") || url.pathname.length < 14) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function getShortcutUrl(): string | null {
  return parseShortcutUrl(process.env.NEXT_PUBLIC_SHORTCUT_URL) ?? parseShortcutUrl(DEFAULT_SHORTCUT_URL);
}
