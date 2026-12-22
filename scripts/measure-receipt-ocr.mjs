/**
 * Measures how well receipt scanning reads SYNTHETIC receipt photos (tests/fixtures/receipts.ts, drawn by
 * tests/e2e/receipt-photo.ts). It runs the real OCR code in a real Chromium page. No real receipt is ever used.
 *
 *   npm run ocr-assets
 *   node scripts/measure-receipt-ocr.mjs                 # all receipts x photo styles, default settings
 *   node scripts/measure-receipt-ocr.mjs --compare       # settings comparison on one tough photo style
 *   node scripts/measure-receipt-ocr.mjs --save photos/  # also write the generated photos to a folder
 *
 * Needs Node 22.18+ (runs the .ts fixtures directly) and Playwright's Chromium.
 */
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { RECEIPTS } from "../tests/fixtures/receipts.ts";
import { VARIANTS, renderReceiptPhoto } from "../tests/e2e/receipt-photo.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const compare = args.includes("--compare");
const saveDir = args.includes("--save") ? args[args.indexOf("--save") + 1] : null;
const onlyVariant = args.includes("--variant") ? args[args.indexOf("--variant") + 1] : null;

const outDir = join(process.env.TMPDIR ?? "/tmp", "aturan-bench");
mkdirSync(outDir, { recursive: true });
await build({
  root,
  logLevel: "warn",
  resolve: { alias: { "@": root } },
  build: {
    outDir,
    emptyOutDir: true,
    minify: false,
    lib: { entry: join(root, "scripts/receipt-bench-entry.ts"), formats: ["iife"], name: "bench", fileName: () => "bench.js" },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const bundle = readFileSync(join(outDir, "bench.js"), "utf8");

// A tiny static server: the bench page plus public/ocr, so the engine loads from "the app's own address".
const mime = { ".js": "text/javascript", ".gz": "application/gzip", ".html": "text/html" };
const server = createServer((req, res) => {
  const url = (req.url ?? "/").split("?")[0];
  if (url === "/") { res.setHeader("content-type", "text/html"); res.end("<!doctype html><title>bench</title>"); return; }
  const file = join(root, "public", url);
  if (!file.startsWith(join(root, "public")) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
  res.setHeader("content-type", mime[extname(file)] ?? "application/octet-stream");
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const page = await browser.newPage();
await page.goto(origin);
await page.addScriptTag({ content: bundle });

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const merchantOk = (got, want) => {
  const g = norm(got), w = norm(typeof want === "string" ? want : "");
  return g.length > 0 && w.length > 0 && (g.includes(w) || w.includes(g));
};

const configs = compare
  ? [
      { label: "psm4 +enhance", pageSegMode: "4", enhance: true },
      { label: "psm4 raw", pageSegMode: "4", enhance: false },
      { label: "psm6 +enhance", pageSegMode: "6", enhance: true },
      { label: "psm6 raw", pageSegMode: "6", enhance: false },
      { label: "psm3 +enhance", pageSegMode: "3", enhance: true },
      { label: "psm3 raw", pageSegMode: "3", enhance: false },
    ]
  : [{ label: "default (psm4 +enhance)", pageSegMode: "4", enhance: true }];
const variants = compare ? VARIANTS.filter((v) => v.name === (onlyVariant ?? "close-tilted-shadow")) : onlyVariant ? VARIANTS.filter((v) => v.name === onlyVariant) : VARIANTS;

// Draw every photo once.
const photos = [];
for (const r of RECEIPTS) for (const v of variants) {
  const jpeg = await renderReceiptPhoto(browser, r, v);
  if (saveDir) { mkdirSync(saveDir, { recursive: true }); writeFileSync(join(saveDir, `${r.id}__${v.name}.jpg`), jpeg); }
  photos.push({ r, v, b64: jpeg.toString("base64"), kb: Math.round(jpeg.length / 1024) });
}

if (args.includes("--dump")) {
  // Write what the reader sees (cropped and cleaned) for each photo, to look at by eye.
  const dir = args[args.indexOf("--dump") + 1];
  mkdirSync(dir, { recursive: true });
  for (const p of photos) {
    const url = await page.evaluate(([b64]) => window.benchImage(b64, { enhance: true }), [p.b64]);
    writeFileSync(join(dir, `${p.r.id}__${p.v.name}.png`), Buffer.from(url.split(",")[1], "base64"));
  }
  await browser.close(); server.close(); process.exit(0);
}

const summary = [];
for (const cfg of configs) {
  const rows = [];
  for (const p of photos) {
    let out;
    try { out = await page.evaluate(([b64, o]) => window.bench(b64, o), [p.b64, { pageSegMode: cfg.pageSegMode, enhance: cfg.enhance }]); }
    catch (e) { out = { text: "", ms: 0, parse: { total: null, merchant: null, date: null, alternatives: [] }, error: String(e).slice(0, 120) }; }
    const totalOk = out.parse.total === p.r.expect.total;
    if (args.includes("--debug") && !totalOk) console.log(`--- ${p.r.id} / ${p.v.name} (${cfg.label}): wanted ${p.r.expect.total}, got ${out.parse.total}\n${out.text}`);
    const inAlts = !totalOk && out.parse.alternatives.includes(p.r.expect.total);
    rows.push({
      receipt: p.r.id, variant: p.v.name, totalOk, inAlts, got: out.parse.total, want: p.r.expect.total,
      merchantOk: merchantOk(out.parse.merchant, p.r.expect.merchant),
      dateOk: p.r.expect.date ? out.parse.date === p.r.expect.date : null,
      ms: out.ms, error: out.error,
    });
  }
  const n = rows.length;
  const pct = (k) => `${((rows.filter(k).length / n) * 100).toFixed(0)}%`;
  const dated = rows.filter((r) => r.dateOk !== null);
  const s = {
    config: cfg.label, photos: n,
    total: `${rows.filter((r) => r.totalOk).length}/${n} (${pct((r) => r.totalOk)})`,
    "total or 1-tap alternative": pct((r) => r.totalOk || r.inAlts),
    merchant: pct((r) => r.merchantOk),
    date: `${dated.filter((r) => r.dateOk).length}/${dated.length}`,
    "median s": (rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(n / 2)] / 1000).toFixed(1),
  };
  summary.push(s);
  if (!compare) {
    console.table(rows.map(({ receipt, variant, totalOk, got, want, merchantOk: m, dateOk, ms }) => ({ receipt, variant, totalOk, got, want, merchantOk: m, dateOk, s: (ms / 1000).toFixed(1) })));
    for (const v of variants) {
      const vr = rows.filter((r) => r.variant === v.name);
      console.log(`${v.name}: total ${vr.filter((r) => r.totalOk).length}/${vr.length}, merchant ${vr.filter((r) => r.merchantOk).length}/${vr.length}`);
    }
  }
}
console.table(summary);
await browser.close();
server.close();
