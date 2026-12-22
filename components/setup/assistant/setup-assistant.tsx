"use client";

import { ArrowRight, Check, CheckCircle2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FirstPaymentCheck } from "@/components/autotrack/first-payment-check";
import { usePlatform } from "@/components/autotrack/use-platform";
import { useTicks } from "@/components/setup/assistant/use-ticks";
import { Notice } from "@/components/ui/notice";
import { FAQ, getProgress } from "@/lib/setup-assistant";

const button = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-semibold";

export function SetupAssistant({ userId, hasKey, keyUsed, capturedCount }: { userId: string; hasKey: boolean; keyUsed: boolean; capturedCount: number }) {
  const router = useRouter();
  const platform = usePlatform();
  const { ticks, tick } = useTicks(userId);
  const progress = getProgress({ platform, hasKey, keyUsed, capturedCount, confirmed: ticks });
  const { steps, next } = progress;

  return (
    <div className="space-y-5">
      {platform === "other" && (
        <Notice tone="info">You are on a computer. These steps are done on your phone, so you can open this page there too.</Notice>
      )}

      {next ? (
        <section aria-labelledby="next-heading" className="card space-y-4 border-accent/50 p-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-strong">Your next step · {progress.doneCount + 1} of {steps.length}</p>
            <h2 id="next-heading" className="text-2xl font-bold tracking-tight">{next.title}</h2>
            <p className="text-muted">{next.how}</p>
          </div>
          {progress.warning && <Notice tone="info">{progress.warning}</Notice>}
          {next.action && (
            <Link href={next.action.href} className={`${button} bg-accent text-accent-ink hover:bg-accent-strong`}>
              {next.action.label} <ArrowRight size={18} aria-hidden="true" />
            </Link>
          )}
          {next.id === "payment" && <FirstPaymentCheck onReceived={() => router.refresh()} />}
          {next.canTick && next.id !== "payment" && (
            <button type="button" onClick={() => tick(next.id as Exclude<typeof next.id, "payment">)} className={`${button} border border-border bg-surface-2 font-medium hover:border-accent/60`}>
              <Check size={18} aria-hidden="true" /> I did this
            </button>
          )}
          <p className="text-xs text-muted">Aturan cannot look inside the Shortcuts app, so you tick the steps it cannot see. Your ticks stay on this phone.</p>
        </section>
      ) : (
        <section role="status" className="card flex gap-3 border-good/40 bg-good/10 p-5">
          <CheckCircle2 size={24} className="mt-0.5 shrink-0 text-good" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-xl font-bold">You&apos;re all set!</h2>
            <p className="text-sm">Aturan has received a payment from your phone, so every step works. New payments will show up on your Home page by themselves.</p>
          </div>
        </section>
      )}

      <section aria-labelledby="steps-heading" className="space-y-2">
        <h2 id="steps-heading" className="text-lg font-semibold">Your steps</h2>
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.id} className="card flex items-center gap-3 px-4 py-3" aria-current={s.state === "next" ? "step" : undefined}>
              <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${s.state === "done" ? "bg-good/15 text-good" : s.state === "next" ? "bg-accent text-accent-ink" : "bg-surface-2 text-muted"}`}>
                {s.state === "done" ? <Check size={16} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${s.state === "later" ? "text-muted" : ""}`}>{s.title}</span>
                <span className="block text-xs text-muted">
                  {s.state === "done" ? (s.proven ? "Done. Aturan can tell it works." : "Done") : s.state === "next" ? "Do this next" : "Later"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="faq-heading" className="space-y-2">
        <h2 id="faq-heading" className="text-lg font-semibold">Common questions</h2>
        <div className="space-y-2">
          {FAQ.map((f) => (
            <details key={f.id} className="card group px-4">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                <span>{f.q}</span>
                <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-3 pb-4 text-sm">
                <p className="text-muted">{f.a}</p>
                {f.link && <Link href={f.link.href} className="inline-flex min-h-11 items-center font-medium text-accent-strong underline">{f.link.label}</Link>}
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
