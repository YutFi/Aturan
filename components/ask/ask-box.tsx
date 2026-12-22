"use client";

import { Search } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { askQuestionAction } from "@/app/(app)/ask-actions";
import { inputClass } from "@/components/ui/field";
import type { AskReply } from "@/lib/ask";

type Shown = AskReply | { kind: "error"; text: string };

/** A small "ask your data" box: type a question, get one plain sentence from your own records. */
export function AskBox({ examples }: { examples: string[] }) {
  const uid = useId();
  const input = useRef<HTMLInputElement>(null);
  const [question, setQuestion] = useState("");
  const [shown, setShown] = useState<{ q: string; reply: Shown } | null>(null);
  const [pending, start] = useTransition();

  function ask(q: string) {
    const text = q.trim();
    if (!text || pending) return;
    start(async () => {
      try {
        setShown({ q: text, reply: await askQuestionAction(text) });
      } catch {
        setShown({ q: text, reply: { kind: "error", text: "I couldn't answer just now. Please try again." } });
      }
    });
  }

  return (
    <section className="card p-4 sm:p-5" aria-labelledby={`${uid}-title`} data-testid="ask-box">
      <h2 id={`${uid}-title`} className="text-base font-semibold">Ask your data</h2>
      <p className="mt-1 text-sm text-muted">Ask about your own spending in plain words. Answers come only from your own records. Nothing is sent to any outside service.</p>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
        <label htmlFor={`${uid}-q`} className="sr-only">Your question</label>
        <input
          ref={input}
          id={`${uid}-q`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={200}
          enterKeyHint="search"
          autoComplete="off"
          placeholder="How much on Grab in November?"
          className={inputClass}
        />
        <button type="submit" disabled={pending || !question.trim()} className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60">
          <Search aria-hidden="true" size={18} />
          <span>{pending ? "Asking…" : "Ask"}</span>
        </button>
      </form>

      <div aria-live="polite" className="mt-3" data-testid="ask-result">
        {shown && shown.reply.kind === "answer" && (
          <p className="rounded-xl bg-surface-2 px-4 py-3 font-medium leading-snug">{shown.reply.text}</p>
        )}
        {shown && shown.reply.kind === "error" && <p role="alert" className="text-sm text-danger">{shown.reply.text}</p>}
        {shown && shown.reply.kind === "unsure" && (
          <div className="rounded-xl bg-surface-2 px-4 py-3">
            <p className="font-medium">{shown.reply.text}</p>
            {shown.reply.note && <p className="mt-1 text-sm text-muted">{shown.reply.note}</p>}
            <p className="mt-2 text-sm text-muted">Try one of these:</p>
          </div>
        )}
      </div>

      {(!shown || shown.reply.kind === "unsure") && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Example questions">
          {examples.map((ex) => (
            <li key={ex}>
              <button type="button" onClick={() => { setQuestion(ex); ask(ex); input.current?.focus(); }} className="min-h-11 rounded-full border border-border px-3 py-2 text-left text-sm text-muted hover:text-text">
                {ex}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
