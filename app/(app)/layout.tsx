import { Suspense } from "react";
import { BackupCheck } from "@/components/drive/backup-check";
import { DriveNotice } from "@/components/drive/drive-notice";
import { AddFabLoader, AddFabPlaceholder } from "@/components/layout/add-fab-loader";
import { AppNav } from "@/components/layout/app-nav";
import { NameKeeper } from "@/components/ui/name-keeper";
import { InstallBannerLoader } from "@/components/setup/install-banner-loader";
import { ThemeButton } from "@/components/layout/theme-button";
import { LogoMark, Wordmark } from "@/components/ui/logo";
import { signOutAction } from "../login/actions";
import { LogOut } from "lucide-react";

// The on-open backup check can take a while when several months are waiting.
export const maxDuration = 60;

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="safe-top safe-x glass-header sticky top-0 z-20 border-b border-border/60 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LogoMark size={30} />
            <Wordmark className="text-[1.45rem] leading-none" />
          </div>
          <AppNav variant="top" />
          <div className="flex items-center">
            <ThemeButton />
            <form action={signOutAction}>
              <button type="submit" className="press inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-muted hover:text-text" aria-label="Sign out">
                <LogOut size={18} aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      <Suspense fallback={null}><DriveNotice /></Suspense>
      <Suspense fallback={null}><InstallBannerLoader /></Suspense>
      <Suspense fallback={null}><NameKeeper /></Suspense>
      <BackupCheck />
      <main className="safe-x mx-auto w-full max-w-5xl flex-1 pt-6 pb-28 md:pb-10">{children}</main>
      <AppNav variant="bottom" center={<Suspense fallback={<AddFabPlaceholder />}><AddFabLoader /></Suspense>} />
    </div>
  );
}
