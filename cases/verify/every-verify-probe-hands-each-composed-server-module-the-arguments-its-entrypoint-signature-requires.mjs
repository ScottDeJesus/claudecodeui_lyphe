// protects: .verify/companion-run-reads.mjs, .verify/companion-card-shapes.mjs, .verify/companion-roadmap-reads.mjs, .verify/companion-eyes-house.mjs, server/modules/dispatcher/dispatcher.module.ts, server/modules/dispatch-souls/dispatch-souls.module.ts, server/modules/cerberus/cerberus.module.ts, server/modules/accounts/accounts.module.ts, server/modules/accounts/accounts-lanes.ts, server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts
// writes: none
//
// The probes under .verify build server modules the way server/index.ts does. When a module's doors move from an import to an
// argument the entrypoint hands in (the cure of the server's import loops), a probe still calling the old shape dies building it
// (createDispatcherModule without registerPermissionGateway throws "is not a function"; createDispatchSoulsModule() reads a
// property of undefined). The case reads each function's declared parameters from server/ (required = no ? and no default),
// then every call of it in .verify (comments and quoted strings blanked), and counts the call's top-level arguments.
// A call passing fewer than the required count is BROKEN, named file:line with both counts.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const DOORS = [
  ["createDispatcherModule", "server/modules/dispatcher/dispatcher.module.ts"],
  ["createDispatchSoulsModule", "server/modules/dispatch-souls/dispatch-souls.module.ts"],
  ["createCerberusModule", "server/modules/cerberus/cerberus.module.ts"],
  ["createAccountsModule", "server/modules/accounts/accounts.module.ts"],
  ["startAccountsLanes", "server/modules/accounts/accounts-lanes.ts"],
  ["initializeScheduledMessageDispatcher", "server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts"],
];

/** The text between the paren at open and its match, or null. */
function inside(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") { depth--; if (depth === 0) return text.slice(open + 1, i); }
  }
  return null;
}

/** Top-level pieces of a list, split on commas outside brackets and angle brackets. */
function pieces(list) {
  const out = [];
  let depth = 0, cur = "";
  for (const c of list) {
    if ("({[<".includes(c)) depth++;
    else if (")}]>".includes(c)) depth--;
    if (c === "," && depth === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

function required(name, file) {
  const text = fs.readFileSync(path.join(REPO, file), "utf8");
  const at = text.search(new RegExp("export\\s+(?:async\\s+)?function\\s+" + name + "\\s*\\("));
  if (at < 0) return null;
  const params = inside(text, text.indexOf("(", at));
  if (params === null) return null;
  return pieces(params).filter((p) => !/^[\w$]+\s*\?/.test(p) && !/=/.test(p.replace(/=>/g, ""))).length;
}

function blank(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/^[ \t]*\/\/.*$/gm, "")
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, '""');
}

function probes(dir, out) {
  for (const e of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
    const rel = dir + "/" + e.name;
    if (e.isDirectory()) { if (e.name !== "node_modules") probes(rel, out); }
    else if (/\.(mjs|js|ts)$/.test(e.name)) out.push(rel);
  }
  return out;
}

runCase(async () => {
  const need = new Map();
  for (const [name, file] of DOORS) {
    const n = required(name, file);
    if (n === null) return broken(file + ": no exported function " + name + " where the case looked");
    need.set(name, n);
  }
  const short = [];
  let calls = 0;
  for (const file of probes(".verify", [])) {
    const text = blank(fs.readFileSync(path.join(REPO, file), "utf8"));
    for (const [name, n] of need) {
      for (const m of text.matchAll(new RegExp("(?<![\\w$])" + name + "\\s*\\(", "g"))) {
        if (/function\s*$/.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
        const args = inside(text, m.index + m[0].length - 1);
        if (args === null) continue;
        calls++;
        const got = pieces(args).length;
        if (got < n) short.push(file + ":" + (text.slice(0, m.index).split("\n").length) + " " + name + " passes " + got + " of " + n);
      }
    }
  }
  if (short.length) return broken(short.join("; "));
  return held(calls + " .verify call(s) of the " + DOORS.length + " composed doors each pass the required arguments (" + [...need].map(([k, v]) => k + ":" + v).join(", ") + ")");
});
