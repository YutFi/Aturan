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
  /** A built-in panel instead of a picture. */
  panel?: "add" | "connect";
  /** Several numbered jobs on one page, in order. Shown as numbered cards under the step's text. */
  parts?: TutorialPart[];
  mock: MockScreen | null;
  optional?: boolean;
};

export const GUIDE_IMAGES = {
  bankApps: { src: "/guide/bank-apps.png", width: 860, height: 287, alt: "The Shortcut's notification trigger. The circled box lists your bank and wallet apps, for example MAE and TNG eWallet." },
  automationOff: { src: "/guide/automation-off.png", width: 860, height: 530, alt: "The Shortcut's notification trigger when it is off. The circled label says Automation is turned off and the circled Automation switch is grey." },
  automationOn: { src: "/guide/automation-on.png", width: 860, height: 624, alt: "The same trigger when it is on. The circled Automation switch is green." },
} satisfies Record<string, GuideImage>;

const shortcutStep: TutorialStep = {
  title: "Set up the Shortcut",
  body: "Do these four things in order. Everything is on this one page, so scroll down as you go. There is nothing to copy or type.",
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

export const TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [shortcutStep],
};
