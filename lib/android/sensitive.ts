/**
 * Second line of defence against one-time codes. The Android app already drops these on the
 * phone; the server refuses them too, so a code can never be stored even if an app version has
 * a bug. Kept in step with SensitiveFilter.kt in the Android app.
 */

const CODE_WORDS =
  /\b(otp|tac|one[\s-]?time[\s-]?(pass(word|code)?|pin|code)|verification[\s-]?code|security[\s-]?code|auth(entication)?[\s-]?code|login[\s-]?code|passcode|kod[\s-]?(pengesahan|keselamatan|sekali)|kata[\s-]?laluan|password|pin[\s-]?code|secure[\s-]?code|2fa|mfa)\b/i;

/** A stand-alone run of 4 to 8 digits (not part of an amount like 1,234.50 or a card "ending 1234"). */
const STANDALONE_CODE = /(?<![\d.,])\b\d{4,8}\b(?![.,]\d)/;

/** True when the text looks like a one-time code, password or sign-in message. */
export function looksSensitive(text: string): boolean {
  const t = text.normalize("NFKC");
  if (!CODE_WORDS.test(t)) return false;
  // "Never share your TAC" alone is a warning line, not a code. A code word next to a number is.
  if (STANDALONE_CODE.test(t.replace(/(ending|end|xx+|\*+)\s*\d{4}/gi, ""))) return true;
  return /\b(password|kata[\s-]?laluan)\b/i.test(t) && /\b(is|:|reset|changed|baru)\b/i.test(t);
}
