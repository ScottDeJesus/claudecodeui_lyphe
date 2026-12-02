// protects: cases/client/api-rules-has-exactly-six-doors-each-asking-its-verb-and-path-with-every-argument-url-encoded.mjs, cases/client/rules-remove-asks-through-confirm-dialog-ending-on-the-hooks-sentence-and-hooks-face-has-no-press.mjs, cases/client/api-rules-has-exactly-seven-doors-each-asking-its-verb-and-path-with-every-argument-url-encoded.mjs, cases/client/rules-remove-asks-through-confirm-dialog-ending-on-the-hooks-sentence-and-hooks-face-removes-nothing.mjs
// writes: none
//
// The two rules cases whose names said six doors and no press (card: two internal test names out of date) are renamed
// through the cases verbs: added under the seven-doors and removes-nothing names, the old ones retired. Read from disk
// and from `cases show --json` (a read): each old name is retired or has no row, and its script is off cases/client;
// each new name is a draft or active row with its script on disk; the seven-doors script asks GET /api/rules/links and
// its sentence names seven doors and /api/rules/links; the removes-nothing script checks HooksFace for a removal and its
// sentence names HooksFace and removal, with no 'no Button', 'press handler' or 'has no press' left. Every place that
// fails is named in the BROKEN line.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CASES = "/home/lyphe/.claude/scripts/cases";
const OLD = ["api-rules-has-exactly-six-doors-each-asking-its-verb-and-path-with-every-argument-url-encoded", "rules-remove-asks-through-confirm-dialog-ending-on-the-hooks-sentence-and-hooks-face-has-no-press"];
const SEVEN = "api-rules-has-exactly-seven-doors-each-asking-its-verb-and-path-with-every-argument-url-encoded";
const NOTHING = "rules-remove-asks-through-confirm-dialog-ending-on-the-hooks-sentence-and-hooks-face-removes-nothing";
const rel = (name) => "cases/client/" + name + ".mjs";
async function text(name) {
  try {
    return await readFile(path.join(REPO, rel(name)), "utf8");
  } catch {
    return null;
  }
}
// The store's row for a name: an object, null when the store has no such case, or a string saying it did not answer.
function row(name) {
  return new Promise((resolve) =>
    execFile(CASES, ["show", name, "--suite", "lyphecli", "--json"], { timeout: 60000, maxBuffer: 1 << 24 }, (error, stdout, stderr) => {
      const out = String(stdout ?? "");
      if (!error) {
        try {
          return resolve(JSON.parse(out));
        } catch {
          return resolve("cases show " + name + " answered no JSON");
        }
      }
      if (error.code === 2 && /no case/.test(out + String(stderr ?? ""))) return resolve(null);
      resolve("cases show " + name + " did not answer: " + (out + String(stderr ?? "")).split("\n")[0].slice(0, 160));
    }),
  );
}
const live = (r) => r && typeof r === "object" && (r.state === "draft" || r.state === "active");

runCase(async () => {
  const wrong = [];
  for (const name of OLD) {
    if ((await text(name)) !== null) wrong.push(rel(name) + " is still on disk");
    const r = await row(name);
    if (typeof r === "string") wrong.push(r);
    else if (r && r.state !== "retired") wrong.push(name + " is still " + r.state + " in the store");
  }
  for (const name of [SEVEN, NOTHING]) {
    const body = await text(name);
    const r = await row(name);
    if (body === null) wrong.push(rel(name) + " is not on disk");
    if (typeof r === "string") wrong.push(r);
    else if (!r) wrong.push(name + " has no row in the store");
    else if (!live(r)) wrong.push(name + " is " + r.state + " in the store");
    const said = r && typeof r === "object" ? String(r.sentence ?? "") : "";
    if (name === SEVEN) {
      if (body !== null && !body.includes("/api/rules/links")) wrong.push(rel(name) + " never asks GET /api/rules/links");
      if (body !== null && !/^\/\/ protects:.*src\/shared\/api\.ts/m.test(body)) wrong.push(rel(name) + " does not protect src/shared/api.ts");
      if (r && typeof r === "object" && !(/seven/i.test(said) && said.includes("/api/rules/links"))) wrong.push(name + "'s sentence does not name seven doors and /api/rules/links");
      if (/\bsix\b/i.test(said)) wrong.push(name + "'s sentence still says six");
    } else {
      if (body !== null && !(body.includes("HooksFace.tsx") && body.includes("removeWritten|retire"))) wrong.push(rel(name) + " does not check HooksFace for a removal call");
      if (body !== null && !/^\/\/ protects:.*src\/modules\/rules\//m.test(body)) wrong.push(rel(name) + " does not protect src/modules/rules/");
      if (r && typeof r === "object" && !(said.includes("HooksFace") && /remov/i.test(said))) wrong.push(name + "'s sentence does not say HooksFace offers no removal");
      const stale = /no Button|press handler|has no press/i.exec(said);
      if (stale) wrong.push(name + "'s sentence still says " + JSON.stringify(stale[0]));
    }
  }
  if (wrong.length) return broken(wrong.slice(0, 10).join("; ") + (wrong.length > 10 ? " (+" + (wrong.length - 10) + ")" : ""));
  return held("the six-doors and has-no-press cases are retired and off disk; the seven-doors and removes-nothing cases stand on disk with live rows whose sentences name /api/rules/links and HooksFace's missing removal");
});
