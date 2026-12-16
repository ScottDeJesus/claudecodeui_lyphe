// protects: index.html
// writes: none
//
// The running dev client's own response for / carries the loading line inside #root (a role=status node with
// data-cloudcli-watchdog and a word about loading, comments aside), and once the signed-in app has drawn, #root holds no
// data-cloudcli-watchdog node at all: the line is replaced when React mounts, never left beside the app. At 1440x900 and
// 390x844.

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES } from "../lib/boot_page.mjs";

const DRAW_WAIT_MS = 30000;
const APP_CHILD = '#root > :not([data-verve-toast-stack]):not([data-cloudcli-watchdog])';
const BOOT_SCREEN = '[role="status"]:has(img[alt="LypheCLI"])';

/** What #root of the served HTML holds before any script: from its tag to the next script, comments dropped. */
function servedRoot(html) {
  const from = html.search(/<div id="root"/);
  if (from < 0) return null;
  const rest = html.slice(from);
  const stop = rest.search(/<script/i);
  return (stop < 0 ? rest : rest.slice(0, stop)).replace(/<!--[\s\S]*?-->/g, "");
}

runCase(async (t) => {
  const app = await withPage(t, { viewport: SIZES[0] });
  const origin = new URL(app.url()).origin;
  const fails = [];
  for (const size of SIZES) {
    const where = size.width + "x" + size.height;
    await app.setViewportSize(size);
    const response = await app.goto(origin + "/", { waitUntil: "domcontentloaded" });
    const root = servedRoot(await response.text());
    if (root === null) fails.push(where + ": the served page has no #root");
    else if (!/role="status"/.test(root) || !/data-cloudcli-watchdog/.test(root) || !/load/i.test(root.replace(/<[^>]*>/g, " "))) {
      fails.push(where + ": the served #root holds no role=status data-cloudcli-watchdog loading line (it holds '" + root.replace(/\s+/g, " ").slice(0, 80) + "')");
    }
    const drew = await app.waitForFunction(
      ([appChild, bootScreen]) => document.querySelector(appChild) && !document.querySelector(bootScreen),
      [APP_CHILD, BOOT_SCREEN],
      { timeout: DRAW_WAIT_MS },
    ).then(() => true, () => false);
    if (!drew) return cannotRun(where + ": the signed-in app drew nothing in " + DRAW_WAIT_MS / 1000 + " s");
    const left = await app.evaluate(() => document.querySelectorAll("[data-cloudcli-watchdog]").length);
    if (left) fails.push(where + ": " + left + " data-cloudcli-watchdog node still in the page after the app drew");
  }
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("the served #root carries the loading line and no data-cloudcli-watchdog node is left once the app draws, both sizes");
});
