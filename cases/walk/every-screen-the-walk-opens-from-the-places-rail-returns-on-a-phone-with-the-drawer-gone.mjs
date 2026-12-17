// protects: walk/screens.toml, src/modules/project-workspace/places/PlacesRail.tsx
// writes: none
//
// Every screen CloudCLI's walk opens by pressing a place on the rail (card c-2820): on a phone that press brings a drawer in, and
// `open <screen>` must not return until the drawer has slid away, or a check run there judges the drawer drawn in front of the page.
// The screens whose steps press a rail place and wait on nothing the drawer's leaving gates (insights) are the ones that return early.
// One phone walk opens each screen in turn and asks the page, right after its open returns, whether a drawer (PlacesRail's
// data-drawer mark) or its scrim is still drawn. Read-only on the running dev app; no model call, nothing written.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { endCase, readWalk, webWalk } from "../lib/web_walk.mjs";

const SCREENS = ["insights", "autopilot", "roadmap", "cerberus", "accounts", "settings"];
const probe = (screen) => "async ({page}) => page.evaluate(() => ({ probe: 'rail-drawer', screen: '" + screen + "', drawers: document.querySelectorAll('[data-drawer]').length, scrims: document.querySelectorAll('.places-rail-scrim').length }))";

function probesOf(stdout) {
  const found = [];
  const collect = (v) => {
    if (v === null || typeof v !== "object") return;
    if (v.probe === "rail-drawer") found.push(v);
    for (const x of Object.values(v)) collect(x);
  };
  for (const line of String(stdout).split("\n")) {
    try { collect(JSON.parse(line)); } catch { continue; }
  }
  return found;
}

runCase(async () => {
  const steps = SCREENS.flatMap((screen) => [{ open: screen }, { step: "drawer-" + screen, run: probe(screen) }]);
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["phone"], steps }), timeoutMs: 230000 });
  const reading = readWalk(ran, "the rail screens walk");
  if (reading) return endCase(reading);
  const seen = probesOf(ran.stdout);
  const missing = SCREENS.filter((s) => !seen.some((p) => p.screen === s));
  if (missing.length) return cannotRun("the walk answered no drawer reading for: " + missing.join(", "));
  const stays = seen.filter((p) => p.drawers > 0 || p.scrims > 0);
  if (stays.length) {
    return broken(stays.map((p) => "walk/screens.toml [screen." + p.screen + "] returns on a phone while the places drawer is still drawn (" + p.drawers + " drawer, " + p.scrims + " scrim; the drawer is PlacesRail's data-drawer)").join(" | "));
  }
  return held("each of " + SCREENS.join(", ") + " returns on a phone with the places drawer and its scrim gone");
});