// protects: /home/lyphe/.claude/hooks/web_walk/node/checks/kit.mjs, /home/lyphe/.claude/hooks/web_walk/node/checks/overlap.mjs, /home/lyphe/.claude/hooks/web_walk/node/checks/tap.mjs
// writes: none
//
// The walk's overlap and tap checks and a NON-modal dialog (card c-2820, a regression of c-2764, whose modal handling covers only
// aria-modal and dialog[open]). The account popover is a role="dialog" card with neither, so the page behind it was counted. The case
// plants a page in a browser of its own (a touch viewport, a page set from a string, no server, nothing written): a page control
// and text under a role="dialog" card (two presses of its own leave a 12 px gap over the page control's centre, the blank card there) whose contents also hold a real overlapping text pair and a 30 px press. The checks are read as
// they stand in the house tree (copied to a scratch folder, so the page is the only thing that changes): overlap and tap must
// name nothing of the page behind the card, and must still name the pair and the short press inside it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { chromium } from "playwright";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const HOUSE = "/home/lyphe/.claude";
const CHECKS = "hooks/web_walk/node/checks/";
const FILES = ["kit.mjs", "overlap.mjs", "tap.mjs"];
const SHOWN = 3;

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body { margin: 0; font: 16px/1.2 sans-serif; background: #fff; color: #111 }
.at { position: absolute; margin: 0 }
button { font: inherit }
</style></head><body>
<main>
  <button class="at" style="left:0;top:0;width:120px;height:80px">Page A</button>
  <p class="at" style="left:0;top:200px;width:200px">Page words behind</p>
</main>
<div role="dialog" aria-label="Popover" class="at" style="left:14px;top:0;width:360px;height:420px;background:#fff">
  <button class="at" style="left:0;top:0;width:44px;height:80px">Dialog left button</button>
  <button class="at" style="left:56px;top:0;width:280px;height:80px">Dialog right button</button>
  <p class="at" style="left:0;top:190px">Dialog words in front</p>
  <span class="at" style="left:0;top:120px">Inner one text here</span>
  <span class="at" style="left:10px;top:124px">Inner two text here</span>
  <button class="at" style="left:200px;top:340px;width:30px;height:30px">x</button>
</div>
</body></html>`;

const say = (offenders) => offenders.slice(0, SHOWN).map((o) => "\"" + o.name + "\" " + (o.why ?? "")).join("; ");

runCase(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c2820-checks-"));
  try {
    for (const file of FILES) {
      try {
        fs.writeFileSync(path.join(dir, file), fs.readFileSync(path.join(HOUSE, CHECKS + file), "utf8"));
      } catch (e) {
        return cannotRun("the checks file " + CHECKS + file + " could not be read: " + String(e.message).slice(0, 200));
      }
    }
    const overlap = await import(pathToFileURL(path.join(dir, "overlap.mjs")).href);
    const tap = await import(pathToFileURL(path.join(dir, "tap.mjs")).href);
    let browser;
    try {
      browser = await chromium.launch();
    } catch (e) {
      return cannotRun("no browser to plant the page in: " + String(e.message).slice(0, 200));
    }
    let seen;
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      const page = await context.newPage();
      await page.setContent(PAGE);
      const given = { variant: { size: { touch: true } }, app: { mark: [] }, scope: null };
      seen = { overlap: await overlap.run(page, given), tap: await tap.run(page, given) };
    } finally {
      await browser.close();
    }
    const wrong = [];
    const behind = (o) => /Page /.test(o.name + " " + (o.why ?? ""));
    const overlapsBehind = seen.overlap.offenders.filter(behind);
    if (overlapsBehind.length) wrong.push("overlap.mjs (with kit.mjs) counts the page behind the non-modal dialog: " + say(overlapsBehind));
    if (!seen.overlap.offenders.some((o) => /Inner/.test(o.name + " " + (o.why ?? "")))) {
      wrong.push("overlap.mjs (with kit.mjs) no longer names the overlapping text pair inside the dialog (offenders: " + (say(seen.overlap.offenders) || "none") + ")");
    }
    const tapsBehind = seen.tap.offenders.filter(behind);
    if (tapsBehind.length) wrong.push("tap.mjs (with kit.mjs) counts a page control behind the non-modal dialog as short: " + say(tapsBehind));
    if (!seen.tap.offenders.some((o) => /^x in/.test(o.name))) {
      wrong.push("tap.mjs no longer names the 30 px press inside the dialog (offenders: " + (say(seen.tap.offenders) || "none") + ")");
    }
    if (wrong.length) return broken(wrong.join(" | "));
    return held("the overlap and tap checks skip the page behind a role=dialog card and still name the overlapping pair and the 30 px press inside it");
  } finally {
    if (dir.startsWith(path.join(os.tmpdir(), "c2820-checks-"))) fs.rmSync(dir, { recursive: true, force: true });
  }
});