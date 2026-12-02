/**
 * A short, honest reason for a failed database call, for showing next to "Could not save".
 * It only includes Supabase's own error code and message (no request data is added by us).
 */
export function describeDbError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return "";
  const message = (error.message ?? "").slice(0, 160);
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "Could not reach the database. Check your connection.";
  if (error.code === "42501" || /row-level security|permission denied/i.test(message)) {
    return `The database refused this change (${error.code ?? "permission"}). ${message}`;
  }
  if (error.code === "PGRST301" || /jwt/i.test(message)) return "Your sign-in has expired. Sign out and sign in again.";
  return [error.code, message].filter(Boolean).join(": ");
}
