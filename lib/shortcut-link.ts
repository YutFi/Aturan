/**
 * The iCloud share link of the Aturan Send shortcut template. It contains no secret: the template
 * asks each person for the endpoint and their own webhook secret when they add it.
 * NEXT_PUBLIC_SHORTCUT_URL can override it. Only real iCloud Shortcuts links are accepted, so a typo
 * or a bad value can never turn the "Add Shortcut" button into a link to somewhere else.
 */
export const DEFAULT_SHORTCUT_URL = "https://www.icloud.com/shortcuts/bf4a6fbbe5ec4d9c97e7f0a6296f44b5";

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
