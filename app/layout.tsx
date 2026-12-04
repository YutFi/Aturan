import type { Metadata, Viewport } from "next";
import "./globals.css";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { Splash } from "@/components/ui/splash";

export const metadata: Metadata = {
  title: { default: "Aturan", template: "%s · Aturan" },
  description: "Aturan: Your Money. Your Rules. A private, mobile-first expense tracker.",
  applicationName: "Aturan",
  appleWebApp: { capable: true, title: "Aturan", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0914" },
    { media: "(prefers-color-scheme: light)", color: "#f8f6fd" },
  ],
  colorScheme: "dark light",
};

// Runs before first paint so a saved light theme never flashes dark.
// With no saved choice the look follows the phone's setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("aturan-theme");var l=t==="light"||((t===null||t==="system")&&matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.dataset.theme=l?"light":"dark";document.documentElement.style.colorScheme=l?"light":"dark"}catch(e){}try{var g=localStorage.getItem("aturan-glass");if(g==="off"||(g!=="on"&&matchMedia("(prefers-reduced-transparency: reduce)").matches))document.documentElement.dataset.glass="off"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <Splash />
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
