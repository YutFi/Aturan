/**
 * The guided setup assistant: works out where someone is in setup and which single step comes next.
 * It is plain code with a fixed list of answers. There is no AI service and nothing is sent anywhere.
 *
 * Honesty rule: a website cannot look inside the Shortcuts app. Aturan can only SEE two things for sure:
 * that a key was made, and that a payment arrived through the Shortcut. The other steps (Shortcut added,
 * apps ticked, Automation switched on) are ticked by the person, on their own device. A later step that
 * Aturan can see also proves the earlier ones: a payment that arrived means every step before it works.
 */
import type { Platform } from "@/lib/autotrack";

export type StepId = "shortcut" | "key" | "apps" | "automation" | "payment" | "android-app";

/** What the person has told us by ticking "I did this". Kept on their own device only. */
export type Confirmed = Partial<Record<Exclude<StepId, "payment">, boolean>>;

export type SetupFacts = {
  platform: Platform;
  /** A key was made in Aturan. */
  hasKey: boolean;
  /** The Shortcut has contacted Aturan at least once with this key. */
  keyUsed: boolean;
  /** How many payments arrived through the Shortcut or the Android app. Typed-in payments are not counted. */
  capturedCount: number;
  confirmed: Confirmed;
};

export type StepState = "done" | "next" | "later";

export type AssistantStep = {
  id: StepId;
  title: string;
  /** What to do, in a sentence or two. */
  how: string;
  state: StepState;
  /** Where the button goes. Null when there is nothing to open. */
  action: { label: string; href: string } | null;
  /** Aturan cannot see this one, so the person ticks it. */
  canTick: boolean;
  /** Shown as done only because a later step proved it. */
  proven: boolean;
};

export type Progress = {
  steps: AssistantStep[];
  next: AssistantStep | null;
  doneCount: number;
  allDone: boolean;
  /** A short plain note about something odd, or null. */
  warning: string | null;
};

const GUIDE = "/autotrack?step=3";

type Draft = Omit<AssistantStep, "state" | "proven">;

const IPHONE_STEPS: Draft[] = [
  {
    id: "shortcut",
    title: "Add the Shortcut",
    how: "Open the guide and tap “Add Shortcut to my iPhone”. Then tap Add Shortcut when the Shortcuts app asks.",
    action: { label: "Open the guide", href: GUIDE },
    canTick: true,
  },
  {
    id: "key",
    title: "Connect your key",
    how: "In the guide, tap “Make my key”. Then tap “Connect my Shortcut”. The Shortcuts app saves your key by itself. You never type it.",
    action: { label: "Open the guide", href: GUIDE },
    canTick: false, // Decided below: only tickable once a key exists.
  },
  {
    id: "apps",
    title: "Pick your bank and wallet apps",
    how: "In the Shortcuts app, edit the Aturan Shortcut. Tap the box after “When I receive a notification from” and tick every app you pay with.",
    action: { label: "See how, with pictures", href: GUIDE },
    canTick: true,
  },
  {
    id: "automation",
    title: "Switch the Automation on",
    how: "In the same box, tap the Automation switch until it is green. Then open the Shortcut again to check it stayed green.",
    action: { label: "See how, with pictures", href: GUIDE },
    canTick: true,
  },
  {
    id: "payment",
    title: "Get your first payment",
    how: "Pay for something small with one of the apps you ticked. Aturan notes it down soon after the alert appears. This step turns green by itself.",
    action: null,
    canTick: false,
  },
];

const ANDROID_STEPS: Draft[] = [
  {
    id: "android-app",
    title: "Set up the Aturan Android app",
    how: "Open the guide. It helps you download and install the app, sign in and turn on notification access, so Aturan can read your payment alerts.",
    action: { label: "Open the guide", href: "/autotrack" },
    canTick: true,
  },
  {
    id: "payment",
    title: "Get your first payment",
    how: "Pay for something small with one of your apps. Aturan notes it down soon after the alert appears. This step turns green by itself.",
    action: null,
    canTick: false,
  },
];

/** Works out each step's state from what Aturan can see and what the person ticked. */
export function getProgress(facts: SetupFacts): Progress {
  const drafts = facts.platform === "android" ? ANDROID_STEPS : IPHONE_STEPS;
  const paid = facts.capturedCount > 0;
  const c = facts.confirmed;

  // Each step is "own" evidence (the person ticked it, or Aturan saw it) and "proven" evidence (a later step worked).
  const own: Record<StepId, boolean> = {
    shortcut: Boolean(c.shortcut),
    key: facts.keyUsed || (facts.hasKey && Boolean(c.key)),
    apps: Boolean(c.apps),
    automation: Boolean(c.automation),
    "android-app": Boolean(c["android-app"]),
    payment: paid,
  };
  // The Shortcut asking Aturan anything proves it was added and holds a key. A payment proves everything before it.
  const provenBy = (id: StepId): boolean => {
    if (paid && id !== "payment") return true;
    if (facts.keyUsed && (id === "shortcut" || id === "key")) return true;
    return false;
  };

  let found = false;
  const steps: AssistantStep[] = drafts.map((d) => {
    const done = own[d.id] || provenBy(d.id);
    const proven = !own[d.id] && provenBy(d.id);
    let state: StepState = "later";
    if (done) state = "done";
    else if (!found) { state = "next"; found = true; }
    const canTick = d.id === "key" ? facts.hasKey : d.canTick;
    const how = d.id === "key" && facts.hasKey && !done
      ? "Your key is made. In the guide, tap “Connect my Shortcut”. When the Shortcuts app says it is connected, tick “I did this”."
      : d.how;
    return { ...d, how, canTick, state, proven };
  });

  const next = steps.find((s) => s.state === "next") ?? null;
  const doneCount = steps.filter((s) => s.state === "done").length;
  return { steps, next, doneCount, allDone: next === null, warning: getWarning(facts, next) };
}

function getWarning(facts: SetupFacts, next: AssistantStep | null): string | null {
  if (next?.id !== "payment") return null;
  if (facts.keyUsed && facts.capturedCount === 0) {
    return "Your Shortcut has reached Aturan, but no payment has been saved yet. Aturan keeps out messages it cannot read as a payment, like adverts. You can paste an alert into “Test the message reader” to see how Aturan reads it.";
  }
  return null;
}

export type Faq = { id: string; q: string; a: string; link?: { label: string; href: string } };

/** The fixed list of common questions. Every answer is written by hand, so nothing here can make things up. */
export const FAQ: Faq[] = [
  {
    id: "nothing-shows",
    q: "I paid, but nothing shows up in Aturan.",
    a: "Check three things. First, the Automation switch in the Shortcut is green. Second, the app you paid with is ticked in the Shortcut. Third, that app is allowed to show notifications in your iPhone Settings, because Aturan can only read an alert that appears. Then pay again.",
    link: { label: "Open the guide", href: GUIDE },
  },
  {
    id: "automation-off",
    q: "The Automation keeps turning itself off.",
    a: "iPhone often switches it off after you choose the apps. Open the Shortcut, tap the circled box and switch it back on until it is green. Open the Shortcut once more to check it stayed on. Keep “Confirm Before Run” off.",
    link: { label: "See the pictures", href: GUIDE },
  },
  {
    id: "key",
    q: "Where is my key? Can I see it again?",
    a: "You do not need to see it. Your Shortcut keeps it for you. If you ever lose track of it, make a new key in the guide and tap Connect again. The old key stops working straight away.",
    link: { label: "Open the guide", href: GUIDE },
  },
  {
    id: "safe",
    q: "Does Aturan see my bank password or all my messages?",
    a: "No. Aturan never asks for your bank login. It only gets the payment alert text that your Shortcut sends, and only from the apps you ticked.",
  },
  {
    id: "which-iphone",
    q: "Which iPhone do I need?",
    a: "iOS 27 or later. To check, open Settings, then General, then About. On an older iPhone you can still add payments by hand in Aturan.",
  },
  {
    id: "android",
    q: "I have an Android phone.",
    a: "Android uses the Aturan Android app instead of Shortcuts. The guide shows you how to install it and turn on notification access.",
    link: { label: "Open the guide", href: "/autotrack" },
  },
  {
    id: "wrong-payment",
    q: "A payment is missing or looks wrong.",
    a: "If Aturan cannot read a message clearly, it keeps it out instead of guessing. Add that payment by hand from the Home page. You can also paste the alert into the message reader to see what Aturan makes of it.",
    link: { label: "Test the message reader", href: "/parser-test" },
  },
  {
    id: "twice",
    q: "Will the same payment be added twice?",
    a: "No. If the same alert arrives again, Aturan sees it is already there and skips it.",
  },
  {
    id: "change-apps",
    q: "How do I add or remove a bank app later?",
    a: "Open the Aturan Shortcut in the Shortcuts app, tap the circled box after “When I receive a notification from”, and tick or untick apps.",
    link: { label: "See the pictures", href: GUIDE },
  },
  {
    id: "drive",
    q: "Google Drive keeps asking me to connect again.",
    a: "This is normal about once a week while Aturan is a personal app. Open Settings and tap Reconnect Google Drive. Nothing is deleted while the connection is down.",
    link: { label: "Open Settings", href: "/settings" },
  },
];
