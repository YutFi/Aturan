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
export type GuideImage = { src: string; width: number; height: number; alt: string };

export type TutorialStep = {
  title: string;
  body: string;
  /** Why this step is needed, in plain words. */
  why?: string;
  /** A real screenshot. Used instead of the drawn phone when there is one. */
  image?: GuideImage;
  /** A built-in panel instead of a picture: "codes" makes and copies the key, "add" opens the Shortcut. */
  panel?: "codes" | "add";
  /** Lists the apps the person picked earlier, so they know which ones to tick. */
  showApps?: boolean;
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

const addShortcutStep: TutorialStep = {
  title: "Add the Aturan Shortcut",
  body: "Tap the button, then tap Add Shortcut. Your iPhone asks “Paste your Aturan key.” Press and hold the box, tap Paste, then tap Add Shortcut. Skipped it? Open the Shortcut and paste your key in the box that says PASTE-KEY-HERE, like in the picture.",
  why: "This small Shortcut is what carries each payment message safely to your Aturan account.",
  panel: "add",
  image: GUIDE_IMAGES.key,
  mock: null,
};

export const TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [
    codesStep,
    addShortcutStep,
    {
      title: "Choose the apps to capture from",
      body: "In the Shortcut, find “When I receive a notification from”. Tap the circled box, then tick every bank or wallet app you pay with. Only alerts from the apps you pick are sent to Aturan.",
      why: "Your iPhone only watches the apps you tick here, so other apps and chats are never read.",
      showApps: true,
      image: GUIDE_IMAGES.bankApps,
      mock: null,
    },
    {
      title: "Turn the automation on",
      body: "Look at the same box. If you see “Automation is turned off” at the top and the Automation switch is grey, as in the picture, your iPhone is not watching yet. Tap the Automation switch once.",
      why: "iPhone often turns it off by itself after you choose the apps. While it is off, Aturan receives nothing.",
      image: GUIDE_IMAGES.automationOff,
      mock: null,
    },
    {
      title: "Check that it stayed on",
      body: "The Automation switch should now be green, like in the picture. Tap the back arrow at the top left to leave the Shortcut, then open it again. If the switch is grey again, tap it until it stays green. Leave the other switches as they are, and keep Confirm Before Run off so payments are sent without asking.",
      why: "Skip this and nothing is captured, even when the rest of the Shortcut is perfect.",
      image: GUIDE_IMAGES.automationOn,
      mock: null,
    },
    {
      title: "Check the friendly message",
      body: "Scroll to the last two steps. Where it says Get Value for, it should say message, like in the picture. If it says status, tap it and type message. Then every saved payment shows “Successfully entered RM 12.50 from Shop into Aturan!”.",
      why: "Only needed if your Shortcut shows a short code word such as “success”. The newest Shortcut already does this.",
      image: GUIDE_IMAGES.message,
      optional: true,
      mock: null,
    },
  ],
};
