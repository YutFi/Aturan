/** Time-of-day greeting and a friendly first name. Pure functions, easy to test. */

export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Hello";
}

/** "arif.lutfi123@x.com" -> "Arif". Returns null when nothing sensible can be made of it. */
export function friendlyName(email: string | null | undefined): string | null {
  if (!email) return null;
  const first = email.split("@")[0]?.split(/[._\-+]/)[0] ?? "";
  const letters = first.replace(/[^A-Za-z]/g, "");
  if (letters.length < 2) return null;
  return letters.charAt(0).toUpperCase() + letters.slice(1).toLowerCase();
}

/** Keeps a typed name short and plain: letters, spaces, apostrophes, hyphens and dots. */
export function cleanDisplayName(value: string): string {
  return value.replace(/[^\p{L}\p{M} '’.\-]/gu, "").replace(/\s{2,}/g, " ").trim().slice(0, 40);
}
