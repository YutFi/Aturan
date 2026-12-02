// Regenerates the PWA icons in public/icons from the Aturan mark.
// Needs Playwright with Chromium (preinstalled in the cloud workspace): node scripts/make-icons.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// The Aturan mark (an "A" whose crossbar is a ledger line, with a coin on top) on a 64-unit grid.
// Maskable and Apple icons are full-bleed squares with the mark scaled into the safe zone.
function svg(size, { maskable }) {
  const scale = maskable ? 0.74 : 1;
  const t = (64 - 64 * scale) / 2;
  const gradient = `<linearGradient id="g" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#c026d3"/></linearGradient>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const tile = maskable
    ? `<rect width="64" height="64" fill="url(#g)"/><rect width="64" height="64" fill="url(#s)"/>`
    : `<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#g)"/><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#s)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>${gradient}</defs>
  ${tile}
  <g transform="translate(${t} ${t}) scale(${scale})">
    <path d="M17 49 L32 21 L47 49" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22.5 40 H41.5" fill="none" stroke="#fde68a" stroke-width="4.5" stroke-linecap="round"/>
    <circle cx="32" cy="14.5" r="6.2" fill="#fde68a"/>
    <circle cx="32" cy="14.5" r="3.2" fill="none" stroke="#c026d3" stroke-width="1.6" opacity="0.7"/>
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
await browser.close();
console.log("icons written");
