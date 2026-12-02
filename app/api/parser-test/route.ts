import { NextResponse, connection } from "next/server";
import { readJsonBody } from "@/lib/api/request";
import { parseTransaction } from "@/lib/parser";
import { createClient } from "@/lib/supabase/server";
import { MAX_INGEST_BODY_BYTES, parserTestPayloadSchema } from "@/lib/validation";

/**
 * POST /api/parser-test
 * Preview how a message would be parsed. Signed-in users only. This endpoint NEVER saves
 * anything; saving happens separately after the person confirms or corrects the result.
 */
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  await connection();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return NextResponse.json({ status: "unauthorized" }, { status: 401, headers });

  const body = await readJsonBody(request, MAX_INGEST_BODY_BYTES);
  if (!body.ok) return NextResponse.json({ status: "invalid_request", code: body.code }, { status: body.status, headers });

  const payload = parserTestPayloadSchema.safeParse(body.json);
  if (!payload.success) {
    return NextResponse.json({ status: "invalid_request", message: payload.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers });
  }

  const profile = await supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  const result = parseTransaction(payload.data.raw_text, {
    source: payload.data.source,
    timeZone: profile.data?.timezone ?? "Asia/Kuala_Lumpur",
  });
  return NextResponse.json({ status: "ok", saved: false, result }, { headers });
}

async function methodNotAllowed() {
  await connection();
  return NextResponse.json({ status: "method_not_allowed" }, { status: 405, headers: { ...headers, Allow: "POST" } });
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
