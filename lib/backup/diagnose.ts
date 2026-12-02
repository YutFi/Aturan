/**
 * Safe diagnostics for failures that happen before a backup starts (database, server setup).
 *
 * Shown to the signed-in user and written to logs. It only ever contains the name of the step and a
 * short error code (for example PGRST202 = "database function not found"). It never contains row
 * values, tokens, keys or the database's own message text, because those can echo private data.
 */
export class StepError extends Error {
  constructor(public readonly step: string, public readonly code: string | null) {
    super(`${step} failed`);
    this.name = "StepError";
  }
}

const SETUP_HINTS: Record<string, string> = {
  PGRST202: "a database function is missing - the Drive backup SQL may not have been run",
  PGRST205: "a database table is missing - the Drive backup SQL may not have been run",
  "42883": "a database function is missing - the Drive backup SQL may not have been run",
  "42P01": "a database table is missing - the Drive backup SQL may not have been run",
  "42703": "a database column is missing - the Drive backup SQL may not have been run",
  "42501": "the server key is not allowed to run this - check SUPABASE_SECRET_KEY",
  PGRST301: "the server key was rejected - check SUPABASE_SECRET_KEY",
  PGRST300: "the server key was rejected - check SUPABASE_SECRET_KEY",
};

/** Turns any thrown value into a short, safe sentence for the person using the app. */
export function safeDiagnosis(e: unknown): string {
  if (e instanceof StepError) {
    const hint = e.code ? SETUP_HINTS[e.code] : undefined;
    return `Step "${e.step}" failed${e.code ? ` (code ${e.code})` : ""}${hint ? `: ${hint}` : ""}.`;
  }
  const message = e instanceof Error ? e.message : "";
  if (message.includes("admin access is not configured")) return "The server is missing SUPABASE_SECRET_KEY for this deployment (set it for Preview, then redeploy).";
  if (message.includes("Google Drive is not configured")) return "The server is missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET for this deployment (set them, then redeploy).";
  if (message.includes("TOKEN_ENCRYPTION_KEY")) return "The server is missing or has an invalid TOKEN_ENCRYPTION_KEY for this deployment (set it, then redeploy).";
  return `An unexpected ${e instanceof Error ? e.name : "error"} occurred.`;
}
