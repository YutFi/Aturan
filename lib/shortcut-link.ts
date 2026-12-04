/**
 * The iCloud share link of the Aturan Shortcut template. It contains no secret: it asks each person
 * "Paste your Aturan key." (an Import Question) and puts the answer in a Text step that feeds webhook_secret. It has the notification trigger for MAE, TNG
 * eWallet and Setel, and shows the friendly `message` from the API. Never replace it with a link
 * from a Shortcut that has a real key typed into it, because a shared Shortcut carries that key.
 * NEXT_PUBLIC_SHORTCUT_URL can override it. Only real iCloud Shortcuts links are accepted, so a typo
 * or a bad value can never turn the "Add Shortcut" button into a link to somewhere else.
 */
export const DEFAULT_SHORTCUT_URL = "https://www.icloud.com/shortcuts/353a4e4ad01543afaf95f8163e731cdc";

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
