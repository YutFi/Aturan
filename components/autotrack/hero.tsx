import { Banknote, Bell, CreditCard, Wallet } from "lucide-react";
import { LogoMark } from "@/components/ui/logo";

/** Friendly welcome illustration: a rounded phone with a notification arriving, and things floating around it. */
export function Hero() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-64 w-full max-w-xs">
      <span className="orb orb-a !left-6 !top-6 !h-32 !w-32 opacity-40" />
      <span className="orb orb-b !bottom-4 !right-4 !h-28 !w-28 opacity-40" />
      <div className="at-phone absolute left-1/2 top-3 h-56 w-32 -translate-x-1/2 rounded-[2rem] p-2">
        <div className="relative h-full overflow-hidden rounded-[1.5rem] bg-surface p-2.5">
          <div className="mx-auto mb-3 h-3 w-10 rounded-full bg-black/80" />
          <div className="flex justify-center"><LogoMark size={34} /></div>
          <div className="mt-3 space-y-1.5">
            <span className="block h-2 rounded bg-border" />
            <span className="block h-2 w-3/4 rounded bg-border" />
            <span className="block h-2 w-1/2 rounded bg-border" />
          </div>
          <div className="at-bubble absolute inset-x-2 bottom-3 flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 p-1.5 shadow">
            <span className="grid size-5 shrink-0 place-items-center rounded-md bg-accent text-accent-ink"><Bell size={11} /></span>
            <span className="text-[0.55rem] font-semibold leading-tight">RM12.50 spent<br /><span className="font-normal text-muted">saved by Aturan</span></span>
          </div>
        </div>
      </div>
      <span className="at-float absolute left-2 top-10 grid size-12 place-items-center rounded-2xl bg-accent text-accent-ink shadow-lg" style={{ "--r": "-12deg", "--dur": "5.5s" } as React.CSSProperties}><CreditCard size={22} /></span>
      <span className="at-float absolute right-1 top-4 grid size-11 place-items-center rounded-2xl bg-warning/90 text-white shadow-lg" style={{ "--r": "10deg", "--dur": "4.5s", "--delay": "-1s" } as React.CSSProperties}><Banknote size={20} /></span>
      <span className="at-float absolute bottom-6 left-4 grid size-10 place-items-center rounded-full bg-warning text-white shadow-lg" style={{ "--dur": "4s", "--delay": "-2s" } as React.CSSProperties}>RM</span>
      <span className="at-float absolute bottom-10 right-3 grid size-12 place-items-center rounded-2xl bg-surface-2 text-accent-strong shadow-lg border border-border" style={{ "--r": "8deg", "--dur": "6s", "--delay": "-3s" } as React.CSSProperties}><Wallet size={22} /></span>
    </div>
  );
}
