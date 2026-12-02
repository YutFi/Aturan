/**
 * The current time for server pages. Pages are rendered once per request, so reading the clock
 * is fine there; keeping it behind a function also makes it easy to replace in tests.
 */
export function nowMs(): number {
  return Date.now();
}
