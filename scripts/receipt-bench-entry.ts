// Bundled by scripts/measure-receipt-ocr.mjs and run inside a real browser page (never shipped with the app).
import { readReceiptText } from "@/lib/receipt-ocr";
import { parseReceipt } from "@/lib/receipt";

type Opts = { pageSegMode: "3" | "4" | "6"; enhance: boolean; crop?: boolean };

(window as unknown as { bench: unknown }).bench = async (base64: string, opts: Opts) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "image/jpeg" });
  const t0 = performance.now();
  const text = await readReceiptText(blob, opts);
  const ms = Math.round(performance.now() - t0);
  return { text, ms, parse: parseReceipt(text) };
};

// For looking at what the reader sees: the photo after cropping and cleaning, as a data URL.
import { preparePhoto } from "@/lib/receipt-image";
(window as unknown as { benchImage: unknown }).benchImage = async (base64: string, opts: { enhance: boolean; crop?: boolean }) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const out = await preparePhoto(new Blob([bytes], { type: "image/jpeg" }), opts);
  return await new Promise<string>((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsDataURL(out); });
};
