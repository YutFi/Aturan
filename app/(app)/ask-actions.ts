"use server";

import { nowMs } from "@/lib/clock";
import { answerQuestion, type AskReply } from "@/lib/ask";
import { requireUser } from "@/lib/auth";
import { loadExpenses, loadProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

/** Answers one typed question from the signed-in person's own records. Fixed rules, no outside service. */
export async function askQuestionAction(question: string): Promise<AskReply | { kind: "error"; text: string }> {
  const user = await requireUser();
  const text = typeof question === "string" ? question.trim().slice(0, 200) : "";
  if (!text) return { kind: "error", text: "Type a question first." };
  const supabase = await createClient();
  const [{ profile }, expenses] = await Promise.all([loadProfile(supabase, user.id), loadExpenses(supabase)]);
  if (expenses.error) return { kind: "error", text: "I couldn't read your records just now. Please try again." };
  const reply = answerQuestion(text, expenses.entries, { now: nowMs(), timeZone: profile.timezone, currency: "MYR" });
  if (reply.kind === "answer" && expenses.truncated) {
    return { kind: "answer", text: `${reply.text} (Only your newest records were checked.)` };
  }
  return reply;
}
