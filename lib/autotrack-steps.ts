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

export type TutorialStep = {
  title: string;
  body: string;
  /** Why this step is needed, in plain words. */
  why?: string;
  mock: MockScreen | null;
  optional?: boolean;
};

const addShortcutStep: TutorialStep = {
  title: "Add the Aturan Send Shortcut",
  body: "Open the Setup page and finish its first three steps: add the Shortcut, make your private key and paste the key in. You only do this once.",
  why: "This small Shortcut is what carries each payment message safely to your Aturan account.",
  mock: null,
};

const automationTab: TutorialStep = {
  title: "Open Shortcuts, then tap Automation",
  body: "Open the Shortcuts app that comes with your iPhone. At the bottom, tap Automation.",
  mock: { title: "Shortcuts", tabs: ["Shortcuts", "Automation", "Gallery"], activeTab: 1, rows: [{ label: "Aturan Send" }] },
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
  title: "Make it run Aturan Send",
  body: `For the action, choose Run Shortcut and pick Aturan Send. Send ${what} to it, then tap Next. If your screen looks a little different, choose the closest match.`,
  why: "This hands the payment text to Aturan so it can read the amount and shop for you.",
  mock: { title: "Actions", rows: [{ label: "Run Shortcut", sub: "Aturan Send", highlight: true }] },
});

export const TUTORIALS: Record<MethodId, TutorialStep[]> = {
  "ios-notification": [
    addShortcutStep,
    automationTab,
    newAutomation,
    {
      title: "Choose the Notification trigger",
      body: "In the list, tap Notification. It only exists on iOS 27 or later. If you cannot find it, go back and pick another method.",
      mock: {
        title: "New Automation",
        rows: [{ label: "Time of Day" }, { label: "Message" }, { label: "Email" }, { label: "Notification", highlight: true }, { label: "Wi-Fi" }],
      },
    },
    {
      title: "Pick your bank app",
      body: "Tap App and choose your bank or wallet app, for example Maybank. You can add more apps later.",
      why: "Aturan only wants payment alerts, so we tell your iPhone which app to watch.",
      mock: { title: "Notification", rows: [{ label: "When I receive a notification from", sub: "Maybank", highlight: true }, { label: "Add Filter" }] },
    },
    {
      title: "Only match payments",
      body: "Tap Add Filter and choose that the text contains a word like payment. This skips offers and reminders.",
      optional: true,
      mock: { title: "Notification", rows: [{ label: "When I receive a notification from", sub: "Maybank" }, { label: "Add Filter", sub: "Text contains: payment", highlight: true }] },
    },
    runShortcut("the notification text"),
    runImmediately,
  ],
  sms: [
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
