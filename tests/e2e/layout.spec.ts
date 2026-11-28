// Nothing should be wider than a small phone. A page that scrolls sideways on
// mobile usually comes from one unbreakable string or a mis-nested grid, and
// a desktop browser never shows it.
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/** The narrowest phone in common use (iPhone SE, 1st generation). */
const PHONE_WIDTH = 320;

/** One page per template, with the inputs that make each one widest. */
const PAGES = [
  "/",
  // A seven-figure income: the longest figures in the results and the table.
  "/2026/oregon/portland/?income=2500000",
  "/compare/2026/california/vs/north-carolina/",
  "/city-taxes/2026/",
  "/tax-tables/2026/oregon/portland/",
  "/developers/",
  "/privacy/",
  "/disclaimer/",
  "/support/",
];

test.use({ viewport: { width: PHONE_WIDTH, height: 640 } });

/**
 * Text that sticks out of `main`'s gutter: past the page edge, or flush
 * against it. Text inside a box that scrolls on its own, such as a wide tax
 * table, is that box's business, and fixed bars sit outside the flow.
 */
function textOutsideGutter() {
  const main = document.querySelector("main")!;
  const style = getComputedStyle(main);
  const box = main.getBoundingClientRect();
  const left = box.left + parseFloat(style.paddingLeft);
  const right = box.right - parseFloat(style.paddingRight);
  const scrollsOrFixed = (el: Element) => {
    const s = getComputedStyle(el);
    return s.overflowX !== "visible" || s.position === "fixed";
  };
  const offenders: string[] = [];
  for (const el of main.querySelectorAll("*")) {
    const hasText = [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
    );
    if (!hasText || !el.checkVisibility()) continue;
    let ancestor = el.parentElement;
    let contained = false;
    while (ancestor && ancestor !== main) {
      if (scrollsOrFixed(ancestor)) {
        contained = true;
        break;
      }
      ancestor = ancestor.parentElement;
    }
    if (contained) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && (r.left < left - 1 || r.right > right + 1)) {
      offenders.push(
        `"${el.textContent!.trim().slice(0, 40)}" spans ${Math.round(r.left)}-${Math.round(r.right)}, gutter is ${left}-${right}`,
      );
    }
  }
  return offenders;
}

async function expectToFit(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, "page scrolls sideways").toBeLessThanOrEqual(clientWidth);
  expect(await page.evaluate(textOutsideGutter)).toEqual([]);
}

for (const path of PAGES) {
  test(`${path} fits a ${PHONE_WIDTH}px phone`, async ({ page }, testInfo) => {
    // Both projects would run this at the same width; once is enough.
    test.skip(!testInfo.project.use.isMobile, "runs in the mobile project");
    await page.goto(path, { waitUntil: "networkidle" });
    await expectToFit(page);

    const expandButtons = page.getByRole("button", { name: "expand row" });
    const count = await expandButtons.count();
    if (count === 0) return;
    // The breakdown table's expanded rows are its widest state, and its
    // Amount column is what a phone loses first.
    for (let i = 0; i < count; i++) {
      await expandButtons.nth(i).click();
    }
    await expect(page.getByText(/of taxable income$/)).toHaveCount(count);
    const breakdown = page.getByTestId("breakdown-table");
    const { scrollWidth, clientWidth } = await breakdown.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scrollWidth, "breakdown table scrolls sideways").toBeLessThanOrEqual(
      clientWidth,
    );
    await expectToFit(page);
  });
}
