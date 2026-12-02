import Link from "next/link";
import { Logo } from "@/components/ui/logo";

export default function HomePage() {
  return (
    <main className="safe-top safe-bottom safe-x mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-10 py-10">
      <Logo tagline />
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Know where every ringgit goes.</h1>
        <p className="text-muted">
          A private, mobile-first expense tracker. Add spending by hand or send it from your iPhone with Shortcuts.
        </p>
      </div>
      <Link href="/login" className="inline-flex h-12 items-center justify-center rounded-xl bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-strong">
        Get started
      </Link>
    </main>
  );
}
