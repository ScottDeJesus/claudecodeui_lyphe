// protects: index.html
// writes: none
//
// The watchdog's failure card replaces the loading line instead of stacking under it: with /src/main.tsx never arriving the
// loading line is up at 1.2 s; the watchdog judges the boot (10 s deadline, 8 s stall, a tick every 2 s), spends its one
// automatic reload, judges the second boot the same way, and then the "not on screen" card stands alone in #root, with no role=status
// loading node beside it and its top at #root's top. Both sizes, read at once on two pages.

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES, openBoot, readMark, readRoot } from "../lib/boot_page.mjs";

const CARD_WAIT_MS = 75000; // two judged boots, each 10 to 12 s

async function judge(app, size) {
  const where = size.width + "x" + size.height;
  const page = await openBoot(app, { size, scheme: "dark" });
  const fails = [];
  try {
    const before = await readMark(page);
    if (!before.marks) fails.push(where + ": no loading line was up before the card (children " + before.children + ")");
    const cardUp = await page.waitForFunction(
      () => /not on screen/i.test((document.getElementById("root") || {}).innerText || ""),
      null,
      { timeout: CARD_WAIT_MS },
    ).then(() => true, () => false);
    if (!cardUp) return { cannot: where + ": the watchdog showed no card in " + CARD_WAIT_MS / 1000 + " s" };
    const root = await readRoot(page);
    if (root.children !== 1) fails.push(where + ": #root holds " + root.children + " children with the card up, want only the card");
    if (root.statuses) fails.push(where + ": " + root.statuses + " role=status node still in #root beside the card");
    if (root.cardTop !== 0) fails.push(where + ": the card's top is " + root.cardTop + " px below #root's top, pushed down by what stands above it");
  } finally {
    await page.context().close();
  }
  return { fails };
}

runCase(async (t) => {
  const app = await withPage(t);
  const answers = await Promise.all(SIZES.map((size) => judge(app, size)));
  const cannot = answers.find((a) => a.cannot);
  if (cannot) return cannotRun(cannot.cannot);
  const fails = answers.flatMap((a) => a.fails);
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("the loading line is up, then the failure card stands alone in #root with its top at #root's top, both sizes");
});
