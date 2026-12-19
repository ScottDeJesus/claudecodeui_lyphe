// protects: /home/lyphe/.claude/gina/web/js/help.js, /home/lyphe/.claude/gina/gina_app/feedback.py
// writes: none
// Gina's Daybook page (web/js/help.js) and its store's note states (gina_app/feedback.py) → both are read → the four states waiting, bug, feature and aside each have a word in her list, Sent, On the fix list, On the ideas list and Read, and the store names no fifth state the page lacks a word for.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { broken, held, runCase } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/case.mjs";
const GINA = process.env.CASE_GINA_ROOT || "/home/lyphe/.claude/gina";
const ENV_FILE = process.env.CASE_ENV_FILE || path.join(GINA, ".internal.env");
const readSecret = () => (fs.readFileSync(ENV_FILE, "utf8").match(/^EIS_INTERNAL_SECRET=(.+)$/m) || [])[1]?.trim();

const SAYS = { waiting: "Sent", bug: "On the fix list", feature: "On the ideas list", aside: "Read" };
runCase(async () => {
  let help, py;
  try { help = fs.readFileSync(path.join(GINA, "web/js/help.js"), "utf8"); py = fs.readFileSync(path.join(GINA, "gina_app/feedback.py"), "utf8"); } catch (e) { return broken("a Daybook file is not on disk: " + e.path); }
  const say = help.match(/const SAY\s*=\s*\{([^}]*)\}/);
  if (!say) return broken("help.js holds no SAY table");
  const have = Object.fromEntries([...say[1].matchAll(/(\w+)\s*:\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
  const wrong = Object.keys(SAYS).filter((k) => have[k] !== SAYS[k]).map((k) => k + " reads " + JSON.stringify(have[k]) + ", not " + JSON.stringify(SAYS[k]));
  const st = py.match(/NoteState\s*=\s*Literal\[([^\]]*)\]/);
  const states = st ? [...st[1].matchAll(/"(\w+)"/g)].map((m) => m[1]) : [];
  const lacking = states.filter((s) => !(s in have));
  if (!states.length) wrong.push("feedback.py names no NoteState");
  if (lacking.length) wrong.push("the store names " + lacking.join(", ") + " and the page has no word");
  if (wrong.length) return broken(wrong.join("; "));
  return held("her list says " + Object.entries(have).map(([k, v]) => k + "=" + v).join(", ") + " for the store's states " + states.join("/"));
});
