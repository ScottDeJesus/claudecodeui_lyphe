// protects: server/modules/affected-areas/index.ts, server/modules/affected-areas/affected-areas.routes.ts, server/modules/dispatch-souls/dispatch-souls.routes.ts
// writes: none
//
// The route-count claims in two header comments: the affected-areas barrel's (against the ALLOWLIST rows of
// affected-areas.routes.ts) and the dispatch-souls routes file's (against its router.<verb>( registrations).
// A header may name no number before "routes", or the true one; any other number is BROKEN, naming the file.
// Reads the three files as text; nothing is imported, written or started.
import fs from "node:fs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, ROOT), "utf8");

const UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
function numberOf(word) {
  const w = word.toLowerCase();
  if (/^\d+$/.test(w)) return Number(w);
  if (UNITS.includes(w)) return UNITS.indexOf(w);
  const [t, u] = w.split("-");
  if (t in TENS) return TENS[t] + (u ? UNITS.indexOf(u) : 0);
  return null;
}
const NUM = "(\\d+|(?:twenty|thirty|forty|fifty|sixty)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?|" + UNITS.join("|") + ")";
const CLAIM = new RegExp("\\b" + NUM + "\\s+(?:[A-Za-z'-]+\\s+){0,3}?routes\\b", "gi");

/** The file's opening comment: its leading // lines, or its first /** … *\/ block. */
function header(text) {
  const lines = text.split("\n");
  const lead = [];
  for (const line of lines) { if (/^\s*\/\//.test(line)) lead.push(line); else break; }
  if (lead.length) return lead.join("\n");
  const block = text.match(/\/\*\*[\s\S]*?\*\//);
  return block ? block[0] : "";
}

function claims(text) {
  const words = header(text).replace(/^\s*(\/\/|\*)\s?/gm, " ").replace(/\s+/g, " ");
  return [...words.matchAll(CLAIM)].map((m) => ({ said: m[0], n: numberOf(m[1]) }));
}

runCase(async () => {
  const routes = read("server/modules/affected-areas/affected-areas.routes.ts");
  const start = routes.indexOf("const ALLOWLIST");
  const end = start < 0 ? -1 : routes.indexOf("\n];", start);
  if (start < 0 || end < 0) return cannotRun("no `const ALLOWLIST … ];` in affected-areas.routes.ts");
  const allowRows = (routes.slice(start, end).match(/\{\s*method:\s*'/g) || []).length;
  const souls = read("server/modules/dispatch-souls/dispatch-souls.routes.ts");
  const soulRoutes = (souls.match(/\brouter\.(get|post|put|patch|delete)\(/g) || []).length;
  if (!allowRows || !soulRoutes) return cannotRun("counted " + allowRows + " ALLOWLIST rows and " + soulRoutes + " dispatch-souls routes");

  const places = [
    ["server/modules/affected-areas/index.ts", read("server/modules/affected-areas/index.ts"), allowRows, "ALLOWLIST rows"],
    ["server/modules/dispatch-souls/dispatch-souls.routes.ts", souls, soulRoutes, "registered routes"],
  ];
  const wrong = [];
  const seen = [];
  for (const [file, text, truth, what] of places) {
    if (!header(text)) { wrong.push(file + ": no header comment found"); continue; }
    for (const c of claims(text)) {
      if (c.n !== truth) wrong.push(file + ': header says "' + c.said + '" but there are ' + truth + " " + what);
    }
    seen.push(file.split("/").pop() + " (" + truth + " " + what + ", " + claims(text).length + " count claim(s))");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("no stale route count: " + seen.join("; "));
});