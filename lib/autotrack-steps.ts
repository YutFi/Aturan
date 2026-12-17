import type { MethodId } from "@/lib/autotrack";

/** A drawn, simplified iPhone screen. These are illustrations, not screenshots. */
export type MockScreen = {
  title: string;
  tabs?: string[];
  activeTab?: number;
  rows: { label: string; sub?: string; highlight?: boolean; toggle?: boolean }[];
  /** Show a "+" button; highlighted when true. */
  plus?: boolean;
  plusHighlight?: boolean;
};

/** A real iPhone screenshot (cropped, with the important part circled). Files live in public/guide. */
export type GuideImage = { src: string; width: number; height: number; alt: string; /** Short label shown under the picture. */ caption?: string };

/** One numbered job inside a step that holds several jobs on one scrollable page. */
export type TutorialPart = {
  title: string;
  body: string;
  /** A short extra tip, shown in a quiet box. */
  why?: string;
  panel?: "add" | "connect";
  /** Lists the apps the person picked earlier, so they know which ones to tick. */
  showApps?: boolean;
  images?: GuideImage[];
};

export type TutorialStep = {
  title: string;
  body: string;
  /** Why this step is needed, in plain words. */
  why?: string;
  /** A real screenshot. Used instead of the drawn phone when there is one. */
  image?: GuideImage;
  /** A built-in panel instead of a picture: "codes" makes and copies the key, "add" opens the Shortcut. */
  panel?: "codes" | "add";
  /** Several numbered jobs on one page, in order. Shown as numbered cards under the step's text. */
  parts?: TutorialPart[];
  mock: MockScreen | null;
  optional?: boolean;
};

export const GUIDE_IMAGES = {
  key: { src: "/guide/key.png", width: 860, height: 273, alt: "A box in the Shortcut that says PASTE-KEY-HERE. Your key goes there." },
  bankApps: { src: "/guide/bank-apps.png", width: 860, height: 287, alt: "The Shortcut's notification trigger. The circled box lists your bank and wallet apps, for example MAE and TNG eWallet." },
  automationOff: { src: "/guide/automation-off.png", width: 860, height: 530, alt: "The Shortcut's notification trigger when it is off. The circled label says Automation is turned off and the circled Automation switch is grey." },
  automationOn: { src: "/guide/automation-on.png", width: 860, height: 624, alt: "The same trigger when it is on. The circled Automation switch is green." },
  message: { src: "/guide/message.png", width: 860, height: 360, alt: "The Shortcut's last two steps. The circled word says message, which is what makes the friendly sentence appear." },
} satisfies Record<string, GuideImage>;

const codesStep: TutorialStep = {
  title: "Make your key",
  body: "Tap the button. Aturan makes a private key for you and copies it. You will paste it into the Shortcut in the next step.",
  why: "The key tells Aturan a payment really came from you. Never share it.",
  panel: "codes",
  mock: null,
};

const shortcutStep: TutorialStep = {
  title: "Set up the Shortcut",
  body: "Do these three things in order. Everything is on this one page, so scroll down as you go.",
  parts: [
    {
      title: "Add the Shortcut and paste your key",
      body: "Tap the button, then tap Add Shortcut. When your iPhone asks “Paste your Aturan key.”, press and hold the box, tap Paste, then tap Add Shortcut. Skipped it? Open the Shortcut and paste your key in the box that says PASTE-KEY-HERE.",
      panel: "add",
      images: [GUIDE_IMAGES.key],
    },
    {
      title: "Pick your bank and wallet apps",
      body: "In the Shortcuts app, tap ••• on the Aturan card to edit it. Find “When I receive a notification from”, tap the circled box, then tick every app you pay with. Only alerts from the apps you tick are sent to Aturan.",
      showApps: true,
      images: [GUIDE_IMAGES.bankApps],
    },
    {
      title: "Switch the Automation on",
      body: "Look at the same box. If it says “Automation is turned off” and the Automation switch is grey, tap the switch until it turns green. Then go back and open the Shortcut again to check it stayed green. Leave the other switches as they are, and keep Confirm Before Run off.",
      why: "iPhone often switches it off after you choose the apps. While it is off, Aturan gets nothing.",
      images: [{ ...GUIDE_IMAGES.automationOff, caption: "Off. Tap the switch." }, { ...GUIDE_IMAGES.automationOn, caption: "On. This is what you want." }],
    },
  ],
  mock: null,
};

const messageStep: TutorialStep = {
  title: "Check the friendly message",
  body: "Scroll to the last two steps. Where it says Get Value for, it should say message, like in the picture. If it says status, tap it and type message. Then every saved payment shows “Successfully entered RM 12.50 from Shop into Aturan!”.",
  why: "Only needed if your Shortcut shows a short code word such as “success”. The newest Shortcut already does this.",
  image: GUIDE_IMAGES.message,
  optional: true,
  mock: null,
};

/** The newer way: nothing to copy or paste. The Connect button hands the key to the Shortcut by itself. */
const connectShortcutStep: TutorialStep = {
  title: "Set up the Shortcut",
  body: "Do these three things in order. Everything is on this one page, so scroll down as you go. There is nothing to copy or type.",
  parts: [
    {
      title: "Add the Shortcut",
      body: "Tap the button, then tap Add Shortcut. Your iPhone will not ask you for anything else.",
      panel: "add",
    },
    {
      title: "Connect it to your Aturan account",
      body: "Tap Make my key. Then tap the Connect button that appears. The Shortcuts app opens, saves your key by itself and tells you it is connected. Then come back here.",
      why: "The key goes straight from this page to the Shortcuts app on your iPhone. You never see it or type it.",
      panel: "connect",
    },
    shortcutStep.parts![1],
    shortcutStep.parts![2],
  ],
  mock: null,
};

export const TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [codesStep, shortcutStep, messageStep],
};

export const CONNECT_TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [connectShortcutStep, messageStep],
};

/** The steps for a way of capturing payments. `connect` picks the no-paste Shortcut flow. */
export function tutorialFor(method: MethodId, connect = false): TutorialStep[] {
  return (connect ? CONNECT_TUTORIALS : TUTORIALS)[method];
}
