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
  mock: MockScreen | null;
  optional?: boolean;
};

export const GUIDE_IMAGES = {
  key: { src: "/guide/key.png", width: 860, height: 273, alt: "A box in the Shortcut that says PASTE-KEY-HERE. Your key goes there." },
  bankApps: { src: "/guide/bank-apps.png", width: 860, height: 287, alt: "The Shortcut's notification trigger. The circled box lists your bank and wallet apps, for example MAE and TNG eWallet." },
  filter: { src: "/guide/filter.png", width: 860, height: 187, alt: "A filter row that says Title contains payment, with Add Filter below it." },
  switches: { src: "/guide/switches.png", width: 860, height: 293, alt: "The three switches under the trigger. Automation is on and Confirm Before Run is off." },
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

const automationTab: TutorialStep = {
  title: "Open Shortcuts, then tap Automation",
  body: "Open the Shortcuts app that comes with your iPhone. At the bottom, tap Automation.",
  mock: { title: "Shortcuts", tabs: ["Shortcuts", "Automation", "Gallery"], activeTab: 1, rows: [{ label: "Aturan" }] },
};

const newAutomation: TutorialStep = {
  title: "Tap + to make a new automation",
  body: "Tap the + button at the top right, then choose Personal Automation if it asks.",
  mock: { title: "Automation", plus: true, plusHighlight: true, rows: [{ label: "No automations yet", sub: "Tap + to make one" }] },
};

const runImmediately: TutorialStep = {
  title: "Choose Run Immediately",
  body: "Pick Run Immediately (or Don't Ask) and tap Done. If your iPhone asks for permission to run without asking, allow it.",
  why: "Without this, your iPhone asks you every time and the payment is not saved by itself.",
  mock: { title: "New Automation", rows: [{ label: "Run Immediately", highlight: true, toggle: true }, { label: "Notify When Run", toggle: true }] },
};

const runShortcut = (what: string): TutorialStep => ({
  title: "Make it run Aturan",
  body: `For the action, choose Run Shortcut and pick Aturan. Send ${what} to it, then tap Next. If your screen looks a little different, choose the closest match.`,
  why: "This hands the payment text to Aturan so it can read the amount and shop for you.",
  mock: { title: "Actions", rows: [{ label: "Run Shortcut", sub: "Aturan", highlight: true }] },
});

export const TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [
    codesStep,
    addShortcutStep,
    {
      title: "Choose your bank apps",
      body: "In the Shortcut, find “When I receive a notification from”. Tap the circled box and pick the apps you pay with, like Maybank (MAE) or TNG eWallet.",
      why: "Aturan only wants payment alerts, so we tell your iPhone which apps to watch.",
      image: GUIDE_IMAGES.bankApps,
      mock: null,
    },
    {
      title: "Only catch payments",
      body: "Under the apps, tap Add Filter, choose Title, then contains, and type payment. Now offers and reminders from the same apps are skipped.",
      why: "Banks and wallets also send adverts. The filter keeps them out of Aturan.",
      image: GUIDE_IMAGES.filter,
      optional: true,
      mock: null,
    },
    {
      title: "Switch it on",
      body: "Just under the apps, turn Automation on and turn Confirm Before Run off. Then your iPhone sends each payment to Aturan by itself, without asking you.",
      why: "If Confirm Before Run stays on, your iPhone asks you every time and nothing is saved on its own.",
      image: GUIDE_IMAGES.switches,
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
  sms: [
    codesStep,
    addShortcutStep,
    automationTab,
    newAutomation,
    {
      title: "Choose the Message trigger",
      body: "Tap Message. This runs when a text message arrives.",
      mock: { title: "New Automation", rows: [{ label: "Time of Day" }, { label: "Message", highlight: true }, { label: "Email" }, { label: "Wi-Fi" }] },
    },
    {
      title: "Pick who and what to match",
      body: "Add your bank's sender name under Sender, or a word under Message Contains such as RM. Then tap Done.",
      why: "This stops other text messages from being sent to Aturan.",
      mock: { title: "Message", rows: [{ label: "Sender", sub: "Maybank", highlight: true }, { label: "Message Contains", sub: "RM" }] },
    },
    runShortcut("the message text"),
    runImmediately,
  ],
  email: [
    codesStep,
    addShortcutStep,
    automationTab,
    newAutomation,
    {
      title: "Choose the Email trigger",
      body: "Tap Email. This runs when an email arrives in the Mail app.",
      mock: { title: "New Automation", rows: [{ label: "Time of Day" }, { label: "Message" }, { label: "Email", highlight: true }, { label: "Wi-Fi" }] },
    },
    {
      title: "Pick the sender",
      body: "Under Sender, choose your bank's alert email address. Optionally add a word like payment under Subject Contains.",
      why: "This keeps your private emails out of Aturan.",
      mock: { title: "Email", rows: [{ label: "Sender", sub: "alerts@yourbank", highlight: true }, { label: "Subject Contains", sub: "payment" }] },
    },
    runShortcut("the email text"),
    runImmediately,
  ],
  "apple-pay": [
    codesStep,
    addShortcutStep,
    automationTab,
    newAutomation,
    {
      title: "Choose the Transaction trigger",
      body: "Tap Transaction. This runs when you pay with a card in Apple Wallet.",
      mock: { title: "New Automation", rows: [{ label: "Time of Day" }, { label: "Message" }, { label: "Transaction", highlight: true }, { label: "Wi-Fi" }] },
    },
    {
      title: "Pick your cards",
      body: "Choose the cards you want Aturan to watch, then tap Next.",
      mock: { title: "Transaction", rows: [{ label: "Cards", sub: "Maybank Visa", highlight: true }, { label: "Merchant" }] },
    },
    runShortcut("the payment details"),
    runImmediately,
  ],
};
