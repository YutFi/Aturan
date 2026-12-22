/**
 * Copies the receipt-reading engine (Tesseract OCR) out of node_modules into public/ocr/v1/,
 * so the app serves it from its own address. Nothing is fetched from a third-party CDN at run time,
 * and a photographed receipt never leaves the phone.
 *
 * Runs before `dev` and `build` (see package.json). The copied files are not committed (public/ocr is git-ignored).
 * Bump OCR_DIR when the engine or the language data changes, so phones fetch the new files.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = join(root, "node_modules");
const OCR_DIR = join(root, "public", "ocr", "v1");

const files = [
  // The worker script that runs the engine off the main thread.
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  // The engine itself (WebAssembly, LSTM-only). The phone picks the fastest build it supports.
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core/tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "core/tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "core/tesseract-core-relaxedsimd-lstm.wasm.js"],
  // English language data (best_int: small and accurate). Receipts are Latin script; Bahasa Malaysia uses the same letters.
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
];

if (!existsSync(join(nm, "tesseract.js"))) {
  console.warn("copy-ocr-assets: tesseract.js is not installed; run npm install first.");
  process.exit(0);
}

rmSync(OCR_DIR, { recursive: true, force: true });
for (const [from, to] of files) {
  const dest = join(OCR_DIR, to);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(join(nm, from), dest);
}
console.log(`copy-ocr-assets: ${files.length} files -> public/ocr/v1`);
