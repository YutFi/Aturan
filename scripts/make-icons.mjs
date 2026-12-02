// Regenerates the PWA icons in public/icons from the Aturan mark.
// Needs Playwright with Chromium (preinstalled in the cloud workspace): node scripts/make-icons.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// The Aturan mark (a receipt carrying the "A", with a gold coin) on a 64-unit grid.
// Maskable and Apple icons are full-bleed squares with the mark scaled into the safe zone.
function svg(size, { maskable }) {
  const scale = maskable ? 0.76 : 1;
  const t = (64 - 64 * scale) / 2;
  const gradient = `<linearGradient id="g" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#c026d3"/></linearGradient>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ece6ff"/></linearGradient>
    <linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>`;
  const tile = maskable
    ? `<rect width="64" height="64" fill="url(#g)"/><rect width="64" height="64" fill="url(#s)"/>`
    : `<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#g)"/><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#s)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>${gradient}</defs>
  ${tile}
  <g transform="translate(${t} ${t}) scale(${scale})">
    <g transform="rotate(-6 32 32)">
      <path d="M16 9 H48 V54 L44 50.5 L40 54 L36 50.5 L32 54 L28 50.5 L24 54 L20 50.5 L16 54 Z" fill="url(#p)"/>
      <path d="M23 33 L32 15.5 L41 33" fill="none" stroke="#7c3aed" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M27 28.2 H37" fill="none" stroke="#c026d3" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M22 39.5 H42 M22 45 H34" fill="none" stroke="#b9a7f5" stroke-width="2.6" stroke-linecap="round"/>
    </g>
    <circle cx="46.5" cy="46.5" r="8.5" fill="url(#c)"/>
    <circle cx="46.5" cy="46.5" r="5.4" fill="none" stroke="#b45309" stroke-opacity=".5" stroke-width="1.5"/>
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
