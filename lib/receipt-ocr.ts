/**
 * Reads the text of a receipt photo with Tesseract (open source OCR), running in a Web Worker on the phone.
 *
 * Privacy: the photo is never sent anywhere. The engine and the English language data are files served by Aturan
 * itself (public/ocr, copied from node_modules by scripts/copy-ocr-assets.mjs); only those files are downloaded,
 * once, and the browser keeps them.
 */
import { preparePhoto } from "@/lib/receipt-image";

export const OCR_BASE = "/ocr/v1";

export type ScanProgress = { stage: "preparing" | "loading" | "reading"; fraction: number };

export type ScanOptions = {
  onProgress?: (p: ScanProgress) => void;
  signal?: AbortSignal;
  /** Page segmentation mode; 4 = one column of text of varying sizes, which suits receipts. */
  pageSegMode?: "3" | "4" | "6";
  enhance?: boolean;
  /** Find the receipt in the photo and read only that part (default true). */
  crop?: boolean;
  /** Straighten tilted text lines before reading (default true). */
  straighten?: boolean;
};

const MAX_PHOTO_BYTES = 30 * 1024 * 1024;

export class ScanError extends Error {}

/** Returns the text on the photo. Throws ScanError with a message fit to show to a person. */
export async function readReceiptText(photo: Blob, options: ScanOptions = {}): Promise<string> {
  const { onProgress, signal } = options;
  if (!photo.type.startsWith("image/")) throw new ScanError("That file is not a photo.");
  if (photo.size > MAX_PHOTO_BYTES) throw new ScanError("That photo is too large. Try a smaller one.");
  const aborted = () => new ScanError("Cancelled.");
  if (signal?.aborted) throw aborted();

  onProgress?.({ stage: "preparing", fraction: 0 });
  let prepared: Blob;
  try {
    prepared = await preparePhoto(photo, { enhance: options.enhance, crop: options.crop, straighten: options.straighten });
  } catch {
    throw new ScanError("Could not open that photo. Try taking it again.");
  }
  if (signal?.aborted) throw aborted();

  const { createWorker, OEM } = await import("tesseract.js");
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  const stop = () => { void worker?.terminate(); };
  signal?.addEventListener("abort", stop);
  try {
    onProgress?.({ stage: "loading", fraction: 0 });
    worker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: `${OCR_BASE}/worker.min.js`,
      corePath: `${OCR_BASE}/core`,
      langPath: `${OCR_BASE}/lang`,
      cacheMethod: "none", // the browser's own HTTP cache keeps the files (immutable)
      workerBlobURL: false,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === "recognizing text") onProgress?.({ stage: "reading", fraction: m.progress });
        else if (/loading|initializ/.test(m.status)) onProgress?.({ stage: "loading", fraction: m.progress });
      },
    });
    if (signal?.aborted) throw aborted();
    await worker.setParameters({
      tessedit_pageseg_mode: (options.pageSegMode ?? "4") as never,
      preserve_interword_spaces: "1",
    });
    const result = await worker.recognize(prepared);
    if (signal?.aborted) throw aborted();
    return result.data.text;
  } catch (e) {
    if (e instanceof ScanError) throw e;
    if (signal?.aborted) throw aborted();
    throw new ScanError("The receipt reader could not start. Check your connection and try again, or type the amount in.");
  } finally {
    signal?.removeEventListener("abort", stop);
    await worker?.terminate().catch(() => {});
  }
}
