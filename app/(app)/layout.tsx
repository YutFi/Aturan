import { AppNav } from "@/components/layout/app-nav";
import { LogoMark } from "@/components/ui/logo";
import { signOutAction } from "../login/actions";
import { LogOut } from "lucide-react";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="safe-top safe-x sticky top-0 z-20 border-b border-border/70 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LogoMark size={28} />
            <span className="font-semibold tracking-tight">Aturan</span>
          </div>
          <AppNav variant="top" />
          <form action={signOutAction}>
            <button type="submit" className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-muted hover:text-text" aria-label="Sign out">
              <LogOut size={18} aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </div>
      </header>
      <main className="safe-x mx-auto w-full max-w-5xl flex-1 pt-6 pb-28 md:pb-10">{children}</main>
      <AppNav variant="bottom" />
    </div>
  );
}
