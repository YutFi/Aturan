/**
 * Makes a SYNTHETIC "photo of a receipt" from the invented receipts in tests/fixtures/receipts.ts:
 * thermal-paper text on a white strip, tilted, blurred, noisy, unevenly lit, on a dark desk, saved as a JPEG
 * at phone-camera size. No real receipt, shop record or personal data is involved.
 */
import type { Browser } from "@playwright/test";
import type { SyntheticReceipt } from "../fixtures/receipts";

export type PhotoVariant = {
  name: string;
  /** Width of the paper as a fraction of the photo's width: ~0.5 is a close shot, ~0.33 is held further away. */
  paperWidth: number;
  /** Tilt in degrees. */
  rotate: number;
  /** Blur in pixels (hand shake or focus). */
  blur: number;
  /** 0 to 1: how strong the shadow across the paper is. */
  shadow: number;
  /** 0 to 1: how faded the print is. */
  fade: number;
  jpegQuality: number;
};

export const VARIANTS: PhotoVariant[] = [
  { name: "close-sharp", paperWidth: 0.55, rotate: 1, blur: 0.6, shadow: 0.15, fade: 0.05, jpegQuality: 85 },
  { name: "close-tilted-shadow", paperWidth: 0.5, rotate: -3.5, blur: 1.0, shadow: 0.45, fade: 0.15, jpegQuality: 75 },
  { name: "far-faded", paperWidth: 0.38, rotate: 2.5, blur: 1.1, shadow: 0.3, fade: 0.3, jpegQuality: 70 },
  // Deliberately rough: small in the frame, soft focus, strong shadow, faded print, steep tilt.
  { name: "hard", paperWidth: 0.3, rotate: 5, blur: 1.6, shadow: 0.6, fade: 0.4, jpegQuality: 60 },
];

const W = 3024;
const H = 4032;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function renderReceiptPhoto(browser: Browser, receipt: SyntheticReceipt, v: PhotoVariant): Promise<Buffer> {
  const paperPx = Math.round(W * v.paperWidth);
  // 42 characters across an 80 mm thermal roll.
  const fontPx = Math.round(paperPx / 42 / 0.6);
  const html = `<!doctype html><html><head><style>
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#2b2724}
    .desk{position:absolute;inset:0;background:radial-gradient(circle at 30% 20%,#4a4039,#241f1c 70%)}
    .paper{position:absolute;left:${Math.round((W - paperPx) / 2)}px;top:${Math.round(H * 0.08)}px;width:${paperPx}px;
      background:#f4f2ec;color:rgba(26,26,26,${1 - v.fade});padding:${Math.round(fontPx * 1.2)}px ${Math.round(fontPx * 0.9)}px ${Math.round(fontPx * 2)}px;
      box-sizing:border-box;transform:rotate(${v.rotate}deg);box-shadow:0 30px 80px rgba(0,0,0,.5);
      font-family:"Liberation Mono","DejaVu Sans Mono","Courier New",monospace;font-size:${fontPx}px;line-height:1.28;white-space:pre}
    .light{position:absolute;inset:0;background:linear-gradient(100deg,rgba(0,0,0,${v.shadow}) 0%,rgba(0,0,0,0) 55%,rgba(255,255,255,${v.shadow * 0.25}) 100%);mix-blend-mode:multiply}
    .noise{position:absolute;inset:0;filter:url(#n);opacity:.22;background:#888}
    .stage{position:absolute;inset:0;filter:blur(${v.blur}px)}
  </style></head><body>
    <svg width="0" height="0"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix type="saturate" values="0"/></filter></svg>
    <div class="stage"><div class="desk"></div><div class="paper">${esc(centreLines(receipt.lines).join("\n"))}</div><div class="light"></div></div>
    <div class="noise"></div>
  </body></html>`;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  try {
    await page.setContent(html);
    return await page.screenshot({ type: "jpeg", quality: v.jpegQuality });
  } finally {
    await page.close();
  }
}

/** Shop name lines are centred on real receipts; item lines are left aligned. Lines are at most 42 characters. */
function centreLines(lines: string[]): string[] {
  return lines.map((line, i) => {
    const text = line.length > 42 ? line.slice(0, 42) : line;
    if (i < 3 && text.length < 42 && !/\s{2,}/.test(text)) return " ".repeat(Math.floor((42 - text.length) / 2)) + text;
    return text;
  });
}
