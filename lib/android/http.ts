import "server-only";

import { NextResponse } from "next/server";

export function reply(status: string, httpStatus: number, extra: Record<string, unknown> = {}, headers?: HeadersInit) {
  return NextResponse.json({ status, ...extra }, { status: httpStatus, headers: { "Cache-Control": "no-store", ...headers } });
}

export const rateLimited = () =>
  reply("rate_limited", 429, { message: "Too many requests. Try again later." }, { "Retry-After": "60" });

export const serverError = (message = "Something went wrong. Try again later.") => reply("error", 500, { message });

/** Logs the error type only, never request data, tokens or notification text. */
export function logFailure(where: string, error: unknown) {
  const name = error instanceof Error ? error.name : typeof error;
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  console.error(`[android] ${where} failed: ${name} ${code}`.trim());
}

export const BODY_MESSAGES = {
  bad_content_type: "Send the request with Content-Type: application/json.",
  payload_too_large: "The request body is too large.",
  invalid_json: "The request body is not valid JSON.",
} as const;

export function fieldsOf(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }>) {
  return [...new Set(issues.map((i) => i.path.map(String).join(".") || "body"))];
}
