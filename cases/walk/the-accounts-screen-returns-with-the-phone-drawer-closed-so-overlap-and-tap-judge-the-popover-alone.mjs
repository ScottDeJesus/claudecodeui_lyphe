// protects: walk/screens.toml, src/modules/project-workspace/places/PlacesRail.tsx
// writes: none
//
// CloudCLI's walk of the accounts screen (card c-2820): on a phone, `open accounts` must return only once the places drawer that
// brought the Accounts door has closed, so the walk's overlap and tap checks judge the account popover and not the drawer drawn in
// front of the page. The case walks the running dev app (read-only) at desktop and phone, asks the page right after `open` returns
// whether the drawer (PlacesRail's data-drawer mark) or its scrim is still drawn, then runs overlap and tap. A drawer still there
// is walk/screens.toml's [screen.accounts]; an offender with the drawer gone is the checks' (hooks/web_walk/node/checks). The
// settings screen is walked the same way, since it is opened from the same rail. No model call, nothing written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { endCase, readWalk, webWalk } from "../lib/web_walk.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROBE = "async ({page}) => page.evaluate(() => ({ probe: 'drawer', width: innerWidth, drawers: document.querySelectorAll('[data-drawer]').length, scrims: document.querySelectorAll('.places-rail-scrim').length }))";
const SHOWN = 3;

function probesOf(stdout) {
  const found = [];
  const collect = (v) => {
    if (v === null || typeof v !== "object") return;
    if (v.probe === "drawer") found.push(v);
    for (const x of Object.values(v)) collect(x);
  };
  for (const line of String(stdout).split("\n")) {
    try { collect(JSON.parse(line)); } catch { continue; }
  }
  return found;
}

/** Walks one screen; answers {reading} when the walk measured nothing, else {probes, answer}. */
async function walk(screen, sizes, checks) {
  const steps = [{ open: screen }, { step: "drawer", run: PROBE }, ...(checks ? [{ check: ["overlap", "tap"] }] : [])];
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes, steps }), timeoutMs: 200000 });
  // A check that finds offenders makes the answer not ok; that is judged below, so only a walk that measured nothing ends here.
  const reading = readWalk({ ...ran, answer: ran.answer ? { ...ran.answer, ok: true } : ran.answer }, "the " + screen + " walk");
  return reading ? { reading } : { probes: probesOf(ran.stdout), answer: ran.answer };
}

runCase(async () => {
  const wrong = [];
  let rail;
  try {
    rail = fs.readFileSync(path.join(REPO, "src/modules/project-workspace/places/PlacesRail.tsx"), "utf8");
  } catch (e) {
    return cannotRun("PlacesRail.tsx could not be read: " + e.message);
  }
  if (!/data-drawer=\{drawer/.test(rail)) wrong.push("src/modules/project-workspace/places/PlacesRail.tsx no longer marks the phone's drawer data-drawer, the mark the walk waits on");

  const accounts = await walk("accounts", ["desktop", "phone"], true);
  if (accounts.reading) return endCase(accounts.reading);
  const phone = accounts.probes.find((p) => p.width < 600);
  if (!phone) return cannotRun("the accounts walk answered no reading of the phone's drawer");
  const drawerStays = phone.drawers > 0 || phone.scrims > 0;
  if (drawerStays) {
    wrong.push("walk/screens.toml [screen.accounts] returns while the phone's navigation drawer is still drawn (" + phone.drawers + " drawer, " + phone.scrims + " scrim), so the checks judge the drawer in front of the page");
  }
  for (const check of ["overlap", "tap"]) {
    const offenders = ((accounts.answer?.checks ?? {})[check]?.offenders ?? []);
    if (offenders.length === 0) continue;
    const place = drawerStays ? "walk/screens.toml [screen.accounts]" : "hooks/web_walk/node/checks (kit.mjs, " + check + ".mjs)";
    const first = offenders.slice(0, SHOWN).map((o) => o.variant + " \"" + o.name + "\" " + o.why).join("; ");
    wrong.push(check + " names " + offenders.length + " offender(s) on the accounts screen (" + place + "), first: " + first);
  }

  const settings = await walk("settings", ["phone"], false);
  if (settings.reading) return endCase(settings.reading);
  const left = settings.probes.find((p) => p.width < 600);
  if (!left) return cannotRun("the settings walk answered no reading of the phone's drawer");
  if (left.drawers > 0 || left.scrims > 0) wrong.push("walk/screens.toml [screen.settings] returns while the phone's navigation drawer is still drawn");

  if (wrong.length) return broken(wrong.join(" | "));
  return held("on a phone `open accounts` and `open settings` return with the drawer and its scrim gone, and overlap and tap name nothing on the accounts screen at 390x844 or 1440x900");
});