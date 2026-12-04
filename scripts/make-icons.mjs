// Regenerates the PWA icons in public/icons from the Aturan mark.
// Needs Playwright with Chromium (preinstalled in the cloud workspace): node scripts/make-icons.mjs
import { createRequire } from "node:module";
import { writeFileSync, copyFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// The Aturan mark: a lowercase "a" whose full stop is a gold coin, drawn on a 512 grid and scaled into
// a 64-unit viewBox (tile 2..62). Keep in sync with components/ui/logo.tsx.
// Maskable and Apple icons are full-bleed squares with the mark scaled into the safe zone.
function svg(size, { maskable }) {
  const scale = maskable ? 0.76 : 1;
  const t = (64 - 64 * scale) / 2;
  const defs = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#d946ef"/></linearGradient>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.24"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>`;
  const tile = maskable
    ? `<rect width="64" height="64" fill="url(#g)"/><rect width="64" height="64" fill="url(#s)"/>`
    : `<rect x="2" y="2" width="60" height="60" rx="13.5" fill="url(#g)"/><rect x="2" y="2" width="60" height="60" rx="13.5" fill="url(#s)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>${defs}</defs>
  ${tile}
  <g transform="translate(${t} ${t}) scale(${scale})">
    <g transform="translate(2 2) scale(0.1171875) translate(-34 4)">
      <circle cx="228" cy="268" r="92" fill="none" stroke="#fff" stroke-width="58"/>
      <rect x="291" y="143" width="58" height="238" rx="29" fill="#fff"/>
      <circle cx="410" cy="352" r="48" fill="url(#c)"/>
      <circle cx="410" cy="352" r="31" fill="none" stroke="#b45309" stroke-opacity=".45" stroke-width="7"/>
    </g>
  </g>
</svg>`;
}

const jobs = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, true], // iOS rounds the corners itself, so no transparent corners
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, maskable] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(size, { maskable })}</body>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true });
}
writeFileSync("public/icons/icon.svg", svg(512, { maskable: false }));

// Android launcher icon (192 px) is the same artwork as the PWA icon.
copyFileSync("public/icons/icon-192.png", "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png");

// app/favicon.ico: an .ico file holding 16, 32 and 48 px PNGs.
const sizes = [16, 32, 48];
const pngs = [];
for (const size of sizes) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(size, { maskable: false })}</body>`);
  pngs.push(await page.screenshot({ omitBackground: true }));
}
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); // type: icon
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => {
  const e = 6 + 16 * i;
  head[e] = size; head[e + 1] = size; // width, height
  head.writeUInt16LE(1, e + 4); // colour planes
  head.writeUInt16LE(32, e + 6); // bits per pixel
  head.writeUInt32LE(pngs[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync("app/favicon.ico", Buffer.concat([head, ...pngs]));
await browser.close();
console.log("icons written");
