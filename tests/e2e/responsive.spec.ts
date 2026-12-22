import { expect, test, type Page } from "@playwright/test";
import { control, signIn } from "./helpers";

// Every iPhone screen width in use, from the smallest (iPhone SE 1st gen / 5s) to the Pro Max.
const IPHONES = [
  { name: "iPhone SE (1st gen) 320", width: 320, height: 568 },
  { name: "iPhone SE / 8 375", width: 375, height: 667 },
  { name: "iPhone 12 mini / 13 mini 375", width: 375, height: 812 },
  { name: "iPhone 14 390", width: 390, height: 844 },
  { name: "iPhone 15 Pro 393", width: 393, height: 852 },
  { name: "iPhone 15 Pro Max 430", width: 430, height: 932 },
];

const APP_PAGES = ["/autotrack", "/autotrack/manage", "/dashboard", "/analytics", "/budgets", "/bills", "/payments", "/payments/tax", "/payments/zakat", "/payments/road-tax", "/setup", "/settings", "/archive", "/parser-test"];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("splash")).toHaveAttribute("data-hidden", "true", { timeout: 6000 });
  await page.waitForTimeout(900); // entrance animations
}

type Box = { x: number; y: number; width: number; height: number };

/** Problems that make a screen hard to use: sideways scrolling, clipped text, tiny or overlapping buttons. */
async function audit(page: Page) {
  return page.evaluate(() => {
    const problems: string[] = [];
    const vw = window.innerWidth;
    if (document.documentElement.scrollWidth > vw) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);

    const label = (el: Element) => `${el.tagName.toLowerCase()}[${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}]`;
    // The browser still lays out what sits inside a closed "details" row, but nobody can see or tap it.
    const folded = (el: Element) => {
      for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) {
        if (!d.open && !(el.tagName === "SUMMARY" && el.parentElement === d)) return true;
      }
      return false;
    };
    const visible = (el: Element) => {
      if (folded(el)) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
    };
    const hits = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]")].filter(visible);

    for (const el of hits) {
      const r = el.getBoundingClientRect();
      if (el.closest("[data-testid=splash]")) continue;
      // Things inside a row that is meant to be swiped sideways (the account cards) may sit past the edge.
      if ((r.right > vw + 0.5 || r.left < -0.5) && !el.closest("[data-scroll-x]")) problems.push(`off screen: ${label(el)}`);
      const inline = el.tagName === "A" && getComputedStyle(el).display === "inline";
      const checkbox = el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type);
      if (!inline && !checkbox && r.height < 43.5) problems.push(`small tap target (${Math.round(r.height)}px): ${label(el)}`);
    }

    // No two tappable things on top of each other (nested links and their wrappers are fine).
    const boxes = hits.map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ el }) => !(el.tagName === "A" && getComputedStyle(el).display === "inline"));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // The show/hide eye sits inside its password field on purpose.
        if (a.el.parentElement === b.el.parentElement && (a.el.hasAttribute("data-password-toggle") || b.el.hasAttribute("data-password-toggle"))) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        // Skip the floating bottom bar: it is meant to sit above the page, and is checked separately.
        if (w > 2 && h > 2 && !a.el.closest("nav[aria-label=Main]") !== !b.el.closest("nav[aria-label=Main]")) continue;
        if (w > 2 && h > 2) problems.push(`overlap: ${label(a.el)} and ${label(b.el)}`);
      }
    }

    // Text must not be cut off by its box (single-line labels that overflow without truncating on purpose).
    for (const el of document.querySelectorAll("h1, h2, h3, button, a[href], label")) {
      if (!visible(el) || el.closest("[data-testid=splash]")) continue;
      const s = getComputedStyle(el);
      if (s.textOverflow === "ellipsis") continue;
      if (el.getBoundingClientRect().width <= 1) continue; // screen-reader-only text is clipped on purpose
      if (el.scrollWidth > el.clientWidth + 1 && s.overflowX !== "visible") problems.push(`text clipped: ${label(el)}`);
    }
    return problems;
  });
}

for (const phone of IPHONES) {
  test.describe(phone.name, () => {
    test.use({ viewport: { width: phone.width, height: phone.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

    test.beforeEach(async ({ context }) => {
      await control("/__reset");
      await signIn(context);
    });

    for (const path of APP_PAGES) {
      test(`${path} fits, nothing overlaps, buttons are easy to tap`, async ({ page }) => {
        await page.goto(path);
        await settle(page);
        expect(await audit(page), "problems on screen").toEqual([]);

        // Scroll to the very end: the last thing on the page must clear the floating bottom bar.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(200);
        const gap = await page.evaluate(() => {
          const nav = document.querySelector("nav[aria-label=Main]:not(.hidden)") as HTMLElement | null;
          const main = document.querySelector("main");
          if (!nav || !main || getComputedStyle(nav).display === "none") return 1;
          // main has bottom padding on purpose, so measure its last piece of content instead.
          const last = [...main.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().height > 0 && !e.closest("details:not([open]) > :not(summary)")).reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
          const lastBottom = last;
          return nav.querySelector("ul")!.getBoundingClientRect().top - lastBottom;
        });
        expect(gap, "content is hidden behind the bottom bar").toBeGreaterThanOrEqual(0);
      });
    }

    test("login fits and the sign-in form is reachable", async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: phone.width, height: phone.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      await page.goto("/login");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(900);
      expect(await audit(page), "problems on screen").toEqual([]);
      await expect(page.getByRole("button", { name: "Sign in" }).last()).toBeVisible();
      await context.close();
    });

    test("the add-expense sheet fits and can be scrolled to its Save button", async ({ page }) => {
      await page.goto("/dashboard");
      await settle(page);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(500);
      const save = dialog.getByRole("button", { name: /save|add/i }).last();
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport();
      const box = (await save.boundingBox()) as Box;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(phone.width);
    });
  });
}
