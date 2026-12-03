import { ArrowRight, Plus } from "lucide-react";
import type { MockScreen } from "@/lib/autotrack-steps";

/**
 * A drawn phone screen (iPhone by default) for the tutorial. The highlighted part pulses and an arrow points at it.
 * It is an illustration, not a screenshot, so it never goes out of date with iOS wording.
 */
export function PhoneMock({ screen, device = "iPhone" }: { screen: MockScreen; device?: "iPhone" | "Android phone" }) {
  return (
    <div className="at-phone relative mx-auto w-[15.5rem] rounded-[2.4rem] p-2.5" role="img" aria-label={`Illustration of an ${device} screen called ${screen.title}`}>
      <div className="relative min-h-[19rem] overflow-hidden rounded-[1.9rem] bg-surface px-3 pb-3 pt-2.5">
        <div aria-hidden="true" className="mx-auto mb-2 h-4 w-16 rounded-full bg-black/80" />
        <div className="mb-3 flex items-center justify-between">
          <span className="text-base font-semibold">{screen.title}</span>
          {screen.plus && (
            <span className={`inline-flex size-7 items-center justify-center rounded-full bg-accent text-accent-ink ${screen.plusHighlight ? "at-pulse" : ""}`}>
              <Plus size={16} aria-hidden="true" />
            </span>
          )}
        </div>
        <ul className="space-y-1.5">
          {screen.rows.map((row) => (
            <li key={row.label} className="relative">
              <div
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[0.8rem] ${row.highlight ? "at-pulse mr-6 border-accent bg-accent/10" : "border-border bg-surface-2"}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{row.label}</span>
                  {row.sub && <span className="block truncate text-[0.7rem] text-muted">{row.sub}</span>}
                </span>
                {row.toggle && (
                  <span aria-hidden="true" className={`ml-2 h-4 w-7 shrink-0 rounded-full ${row.highlight ? "bg-accent" : "bg-border"}`}>
                    <span className={`block size-4 rounded-full bg-white shadow ${row.highlight ? "translate-x-3" : ""}`} />
                  </span>
                )}
              </div>
              {row.highlight && (
                <span aria-hidden="true" className="at-arrow absolute right-0 top-1/2 -translate-y-1/2 text-accent-strong">
                  <ArrowRight size={20} className="rotate-180" />
                </span>
              )}
            </li>
          ))}
        </ul>
        {screen.tabs && (
          <div className="absolute inset-x-3 bottom-3 flex justify-between rounded-2xl border border-border bg-surface-2 p-1 text-[0.7rem]">
            {screen.tabs.map((tab, i) => (
              <span key={tab} className={`flex-1 rounded-xl px-1 py-1.5 text-center font-medium ${screen.activeTab === i ? "at-pulse bg-accent text-accent-ink" : "text-muted"}`}>
                {tab}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
