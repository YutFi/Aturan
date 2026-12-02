// Regenerates the PWA icons in public/icons from the Aturan mark.
// Needs Playwright with Chromium (preinstalled in the cloud workspace): node scripts/make-icons.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// The wallet mark on a 32-unit grid, scaled by `scale` around the centre.
function svg(size, { maskable }) {
  const scale = maskable ? 0.62 : 0.78;
  const t = (32 - 32 * scale) / 2;
  const bg = maskable
    ? `<rect width="32" height="32" fill="#121821"/>`
    : `<rect x="0" y="0" width="32" height="32" rx="7" fill="#121821"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  ${bg}
  <g transform="translate(${t} ${t}) scale(${scale})">
    <path d="M8 11.5c0-1.4 1.1-2.5 2.5-2.5H22a2 2 0 0 1 2 2v1H10.5" fill="none" stroke="#34d399" stroke-width="1.8" stroke-linecap="round"/>
    <rect x="8" y="12" width="16" height="11" rx="2.5" fill="none" stroke="#e8edf3" stroke-width="1.8"/>
    <circle cx="20" cy="17.5" r="1.4" fill="#34d399"/>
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
