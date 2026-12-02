/**
 * Optional link to a shared Aturan Shortcut (an iCloud share link), set in NEXT_PUBLIC_SHORTCUT_URL.
 * Only real iCloud Shortcuts links are accepted, so a typo or a bad value can never turn the
 * "Add Shortcut" button into a link to somewhere else.
 */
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
  return parseShortcutUrl(process.env.NEXT_PUBLIC_SHORTCUT_URL);
}
