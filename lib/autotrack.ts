/**
 * Aturan AutoTrack: pure helpers for the onboarding wizard and the dashboard status.
 * Nothing here touches the network, so all of it is unit-tested.
 *
 * Honesty rules: a website cannot read another app's notifications, and Shortcuts can only
 * react to the triggers Apple provides. Only methods that really exist are offered.
 */

export type Platform = "ios" | "android" | "other" | "unknown";

/** `appName` is what the app is usually called in the iPhone's list of apps. */
export type Bank = { id: string; name: string; short: string; color: string; text: string; appName: string };

/** Letter badges in each brand's usual colour. These are not the official logos. */
export const BANKS: Bank[] = [
  { id: "maybank", name: "Maybank", short: "M", color: "#fcc200", text: "#1b1530", appName: "MAE or M2U ID" },
  { id: "cimb", name: "CIMB", short: "C", color: "#c8102e", text: "#ffffff", appName: "OCTO MY" },
  { id: "public-bank", name: "Public Bank", short: "PB", color: "#d6001c", text: "#ffffff", appName: "PB engage" },
  { id: "rhb", name: "RHB", short: "R", color: "#0069b4", text: "#ffffff", appName: "RHB Mobile Banking" },
  { id: "hong-leong", name: "Hong Leong Bank", short: "HL", color: "#e30613", text: "#ffffff", appName: "HLB Connect" },
  { id: "tng", name: "Touch 'n Go eWallet", short: "TnG", color: "#005abb", text: "#ffffff", appName: "TNG eWallet" },
  { id: "grabpay", name: "GrabPay", short: "G", color: "#00b14f", text: "#ffffff", appName: "Grab" },
  { id: "other", name: "Other app", short: "+", color: "#7c3aed", text: "#ffffff", appName: "your bank or wallet app" },
];

export const BANK_IDS = new Set(BANKS.map((b) => b.id));

/** Only the notification way is offered now. Older rows may still hold "sms", "email" or "apple-pay"; they are ignored. */
export type MethodId = "ios-notification";

export type Method = { id: MethodId; name: string; blurb: string };

export const METHODS: Method[] = [
  { id: "ios-notification", name: "App notification", blurb: "Catches the banner your bank or wallet app shows. Needs iOS 27 or later." },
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
      available: version === "27-plus",
      recommended: false,
      note: "Set this up on your iPhone. You can continue here to see the steps.",
    }));
  }
  const ok = version === "27-plus";
  return METHODS.map((method) => ({
    method,
    available: ok,
    recommended: ok,
    note: ok
      ? "Catches the banner your bank app shows."
      : version === "not-sure"
        ? "Check Settings > General > About. This needs iOS 27 or later."
        : "Your iPhone needs iOS 27 or later for this. Until then you can add payments by hand.",
  }));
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

export type SetupStatus = "not_configured" | "in_progress" | "connected";

export const STATUS_LABEL: Record<SetupStatus, string> = {
  not_configured: "Not configured",
  in_progress: "Setup in progress",
  connected: "Set up",
};

/**
 * On iPhone, "Set up" means the person finished the guide: picked their apps and added the Shortcut with their key.
 * There is no test message any more. On Android the app itself reports in, so that still needs a verified phone.
 */
export function computeStatus(row: SetupRow | null): SetupStatus {
  if (!row) return "not_configured";
  if (row.verified_at) return "connected";
  if (row.completed_at && row.platform !== "android") return "connected";
  if (row.current_step > 1 || row.banks.length > 0 || row.methods.length > 0) return "in_progress";
  return "not_configured";
}

/** The iPhone guide: welcome, iPhone, Shortcut steps, done. */
export const WIZARD_STEPS = 4;
/** The Android guide has its own extra check that the app is tracking. */
export const ANDROID_WIZARD_STEPS = 6;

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

/** Reads ?step= from the address and keeps it inside the longest wizard (Android); the iPhone one clamps it again. */
export function parseStep(value: string | string[] | undefined, fallback: number | null = null): number | null {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n >= 1 && n <= ANDROID_WIZARD_STEPS ? n : fallback;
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

/**
 * Links such as /autotrack?step=4 were written when the iPhone guide had a separate "Which apps do you use?" page
 * (step 2) and the Shortcut steps were step 4. Android still counts that way, so the iPhone guide shifts any
 * number past 2 down by one and stays inside its own length.
 */
export function iosStepFromUrl(step: number): number {
  return Math.min(Math.max(step > 2 ? step - 1 : step, 1), WIZARD_STEPS);
}

/**
 * Where an iPhone person starts when no ?step= is given. Someone who finished goes to the first editable page.
 * Someone part way never lands on the finish page, and never on the Shortcut steps before saying which iPhone they have.
 */
export function resumeStep(row: Pick<SetupRow, "current_step" | "completed_at" | "methods"> | null | undefined): number {
  if (!row) return 1;
  if (row.completed_at) return 2;
  const step = Math.min(Math.max(row.current_step, 1), WIZARD_STEPS - 1);
  return step === 3 && row.methods.length === 0 ? 2 : step;
}
