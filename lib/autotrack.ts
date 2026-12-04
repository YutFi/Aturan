/**
 * Aturan AutoTrack: pure helpers for the onboarding wizard and the dashboard status.
 * Nothing here touches the network, so all of it is unit-tested.
 *
 * Honesty rules: a website cannot read another app's notifications, and Shortcuts can only
 * react to the triggers Apple provides. Only methods that really exist are offered.
 */

export type Platform = "ios" | "android" | "other" | "unknown";

export type Bank = { id: string; name: string; short: string; color: string; text: string };

/** Letter badges in each brand's usual colour. These are not the official logos. */
export const BANKS: Bank[] = [
  { id: "maybank", name: "Maybank", short: "M", color: "#fcc200", text: "#1b1530" },
  { id: "cimb", name: "CIMB", short: "C", color: "#c8102e", text: "#ffffff" },
  { id: "public-bank", name: "Public Bank", short: "PB", color: "#d6001c", text: "#ffffff" },
  { id: "rhb", name: "RHB", short: "R", color: "#0069b4", text: "#ffffff" },
  { id: "hong-leong", name: "Hong Leong Bank", short: "HL", color: "#e30613", text: "#ffffff" },
  { id: "tng", name: "Touch 'n Go eWallet", short: "TnG", color: "#005abb", text: "#ffffff" },
  { id: "grabpay", name: "GrabPay", short: "G", color: "#00b14f", text: "#ffffff" },
  { id: "other", name: "Other app", short: "+", color: "#7c3aed", text: "#ffffff" },
];

export const BANK_IDS = new Set(BANKS.map((b) => b.id));

export type MethodId = "ios-notification" | "sms" | "email" | "apple-pay";

export type Method = { id: MethodId; name: string; blurb: string };

export const METHODS: Method[] = [
  { id: "ios-notification", name: "App notification", blurb: "Runs when your bank app sends a banner. Needs iOS 27 or later." },
  { id: "sms", name: "Text message (SMS)", blurb: "Runs when your bank sends you an SMS about a payment." },
  { id: "email", name: "Email", blurb: "Runs when your bank emails you about a payment." },
  { id: "apple-pay", name: "Apple Pay", blurb: "Runs when you pay with a card in Apple Wallet." },
];

export const METHOD_IDS = new Set<string>(METHODS.map((m) => m.id));

export type Device = {
  platform: Platform;
  /** Whatever the browser says. Safari freezes its iOS number, so it is never trusted on its own. */
  reportedVersion: string | null;
  isStandalone: boolean;
};

/** Reads the platform from the browser. Pure: pass in navigator values. */
export function detectDevice(userAgent: string, maxTouchPoints = 0, standalone = false): Device {
  const ua = userAgent || "";
  // iPadOS pretends to be a Mac, but a Mac has no touch screen.
  const isIpadOnMac = /Macintosh/.test(ua) && maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || isIpadOnMac) {
    const m = ua.match(/OS (\d+)[_.](\d+)/);
    return { platform: "ios", reportedVersion: m ? `${m[1]}.${m[2]}` : null, isStandalone: standalone };
  }
  if (/Android/.test(ua)) return { platform: "android", reportedVersion: null, isStandalone: standalone };
  if (ua) return { platform: "other", reportedVersion: null, isStandalone: standalone };
  return { platform: "unknown", reportedVersion: null, isStandalone: standalone };
}

/** What the person says about their iPhone, because the browser cannot tell us reliably. */
export type IosVersionChoice = "27-plus" | "26-or-older" | "not-sure";

export type MethodOption = {
  method: Method;
  available: boolean;
  recommended: boolean;
  /** Why it is not available, or a caution for the ones that are. */
  note: string;
};

export function availableMethods(platform: Platform, version: IosVersionChoice): MethodOption[] {
  if (platform === "android") {
    return METHODS.map((method) => ({
      method,
      available: false,
      recommended: false,
      note: "Shortcuts is an iPhone app, so this does not work on Android yet. You can still add payments by hand in Aturan.",
    }));
  }
  if (platform === "other" || platform === "unknown") {
    return METHODS.map((method) => ({
      method,
      available: method.id !== "ios-notification" || version === "27-plus",
      recommended: false,
      note: "Set this up on your iPhone. You can continue here to see the steps.",
    }));
  }
  const notificationOk = version === "27-plus";
  return METHODS.map((method) => {
    if (method.id === "ios-notification") {
      return {
        method,
        available: notificationOk,
        recommended: notificationOk,
        note: notificationOk
          ? "Best choice: it catches the banner your bank app shows."
          : version === "not-sure"
            ? "Check Settings > General > About. This needs iOS 27 or later."
            : "Your iPhone needs iOS 27 or later for this. Pick text message, email or Apple Pay instead.",
      };
    }
    const note =
      method.id === "sms"
        ? "Works only if your bank texts you about payments. Check your Messages after a payment."
        : method.id === "email"
          ? "Works only if your bank emails you about payments, in the Mail app."
          : "Works for cards added to Apple Wallet. It does not cover bank transfers.";
    return { method, available: true, recommended: false, note };
  });
}

export type SetupRow = {
  current_step: number;
  skipped: boolean;
  completed_at: string | null;
  banks: string[];
  methods: string[];
  platform: string;
  os_version: string | null;
  test_code: string | null;
  test_started_at: string | null;
  verify_failed: boolean;
  verified_at: string | null;
};

export type SetupStatus = "not_configured" | "in_progress" | "waiting" | "connected" | "failed";

export const STATUS_LABEL: Record<SetupStatus, string> = {
  not_configured: "Not configured",
  in_progress: "Setup in progress",
  waiting: "Waiting for verification",
  connected: "Connected",
  failed: "Connection failed",
};

/** Connected only when the server has verified a real test message. Finishing the tutorial is not enough. */
export function computeStatus(row: SetupRow | null): SetupStatus {
  if (!row) return "not_configured";
  // A test that was sent and not received is a failure, even if an earlier test worked.
  if (row.test_code && row.verify_failed) return "failed";
  if (row.verified_at) return "connected";
  if (row.test_code && row.test_started_at) return "waiting";
  if (row.current_step > 1 || row.banks.length > 0 || row.methods.length > 0) return "in_progress";
  return "not_configured";
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I, easy to read out

/** A short random code the person sends in a test message, so we know it was this test. */
export function makeTestCode(random: (max: number) => number = (n) => Math.floor(Math.random() * n)): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_CHARS[random(CODE_CHARS.length)];
  return out;
}

/** The made-up message to send through the Shortcut. It reads as a normal small payment. */
export function testMessage(code: string): string {
  return `RM1.00 spent at Aturan Test ${code} using card ending 0000.`;
}

/**
 * A link that opens the person's "Aturan" Shortcut with the test message already filled in, then
 * brings them back to the wizard. One tap, nothing to copy or paste.
 */
export function testShortcutUrl(code: string, origin: string): string {
  const back = `${origin}/autotrack?tested=1`;
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent("Aturan")}&input=text&text=${encodeURIComponent(testMessage(code))}&x-success=${encodeURIComponent(back)}&x-cancel=${encodeURIComponent(back)}`;
}

export const WIZARD_STEPS = 6;

/** "3 Dec, 9:41 am" in the person's own time zone, or null when there is nothing to show. */
export function describeCapture(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone }).format(when);
  } catch {
    return null;
  }
}

/** Reads ?step= from the address and keeps it inside the wizard. */
export function parseStep(value: string | string[] | undefined, fallback: number | null = null): number | null {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n >= 1 && n <= WIZARD_STEPS ? n : fallback;
}

export function iosChoiceFromStored(value: string | null | undefined): IosVersionChoice {
  return value === "27+" ? "27-plus" : value === "older" ? "26-or-older" : "not-sure";
}

/** Accepts only known ids, drops repeats and caps the list, so bad input never reaches the database. */
export function cleanIds(values: unknown, allowed: Set<string>, max = 20): string[] {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  for (const v of values) {
    if (typeof v === "string" && allowed.has(v) && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

export function bankNames(ids: string[]): string[] {
  return ids.map((id) => BANKS.find((b) => b.id === id)?.name).filter((n): n is string => Boolean(n));
}
