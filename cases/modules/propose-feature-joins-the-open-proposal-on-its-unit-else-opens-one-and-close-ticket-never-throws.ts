// The bug line's machine door, beside fileTicket and clearTicket: proposeFeature reads bug proposals --json and joins
// the open proposal holding a finding on its unit (bug propose --join <id> --unit), else opens one
// (bug propose --source cerberus --service --unit --title --kind --priority), the words on stdin either way, and proposes
// nothing when the listing cannot be read; closeTicket runs bug close <id> --note. Each answers one line and never throws.
//
// protects: server/modules/kanban-dispatch/kanban-dispatch.door.ts, server/modules/kanban-dispatch/kanban-dispatch.door-read.ts
// writes: none

import { chmod, writeFile } from "node:fs/promises";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { placingRig } from "../lib/board_placing.mjs";

// A stand-in that answers by the argv's leading words and records argv, with stdin for a propose (the one verb handed words).
const STAND_IN = [
  "#!/usr/bin/env node",
  "const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');",
  "const home = path.dirname(process.argv[1]); const argv = process.argv.slice(2);",
  "let stdin = null; if (argv[1] === 'propose') { try { stdin = fs.readFileSync(0, 'utf8'); } catch { stdin = ''; } }",
  "fs.appendFileSync(path.join(home, 'calls.jsonl'), JSON.stringify({ argv, stdin }) + os.EOL);",
  "const rules = JSON.parse(fs.readFileSync(path.join(home, 'rules.json'), 'utf8'));",
  "const rule = rules.find((r) => r.has.every((w, i) => argv[i] === w));",
  "if (!rule) { console.log('{}'); process.exit(0); }",
  "console.log(rule.stdout); process.exit(rule.exit ?? 0);",
].join("\n");

const LISTING = JSON.stringify({ proposals: [
  { id: 7, state: "open", title: "Disk", findings: [{ unit: "check:n1/disk" }] },
  { id: 3, state: "dismissed", title: "Mem", findings: [{ unit: "check:n1/mem" }] },
] });
const RULES = (listing: string) => [
  { has: ["bug", "proposals"], stdout: listing },
  { has: ["bug", "propose", "--join"], stdout: "JOINED proposal 7 — check:n1/disk" },
  { has: ["bug", "propose"], stdout: "PROPOSED proposal 8 — Mem" },
  { has: ["bug", "close"], stdout: "CLOSED ticket 12 — Disk" },
];
const proposal = (unit: string, title: string, kind: string) => ({ source: "cerberus", unit, service: "shadow-connector", title, words: "what would be built for " + title, kind, priority: "high" });

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "machine-door", {});
  const bin = process.env.DISPATCHER_BIN as string;
  await writeFile(bin, STAND_IN);
  await chmod(bin, 0o755);
  const rules = path.join(rig.folder, "rules.json");
  await writeFile(rules, JSON.stringify(RULES(LISTING)));
  await rig.open();
  let door: any;
  try {
    door = await import("../../server/modules/kanban-dispatch/kanban-dispatch.door.ts");
  } catch (e: any) {
    return cannotRun("the door would not load: " + String(e?.message ?? e).split("\n")[0]);
  }
  if (typeof door.proposeFeature !== "function" || typeof door.closeTicket !== "function") return broken("the door has no proposeFeature or no closeTicket");

  const wrong: string[] = [];
  const last = async () => {
    const all = await rig.calls();
    return all[all.length - 1] ?? null;
  };

  const joined = await door.proposeFeature(proposal("check:n1/disk", "Disk", "design"));
  const j = await last();
  if (JSON.stringify(j?.argv) !== JSON.stringify(["bug", "propose", "--join", "7", "--unit", "check:n1/disk"])) wrong.push("a unit an open proposal holds ran " + JSON.stringify(j?.argv) + ", not bug propose --join 7 --unit check:n1/disk");
  if (j?.stdin !== "what would be built for Disk") wrong.push("the join's stdin was " + JSON.stringify(j?.stdin));
  if (joined !== "JOINED proposal 7 — check:n1/disk") wrong.push("the join answered " + JSON.stringify(joined));

  const opened = await door.proposeFeature(proposal("check:n1/mem", "Mem", "too-big"));
  const o = await last();
  const wantOpen = ["bug", "propose", "--source", "cerberus", "--service", "shadow-connector", "--unit", "check:n1/mem", "--title", "Mem", "--kind", "too-big", "--priority", "high"];
  if (JSON.stringify(o?.argv) !== JSON.stringify(wantOpen)) wrong.push("a unit only a dismissed proposal holds ran " + JSON.stringify(o?.argv) + ", not " + JSON.stringify(wantOpen));
  if (o?.stdin !== "what would be built for Mem") wrong.push("the new proposal's stdin was " + JSON.stringify(o?.stdin));
  if (opened !== "PROPOSED proposal 8 — Mem") wrong.push("the new proposal answered " + JSON.stringify(opened));

  await writeFile(rules, JSON.stringify(RULES("this is not a listing")));
  const at = (await rig.calls()).length;
  const unread = await door.proposeFeature(proposal("check:n1/cpu", "Cpu", "design"));
  const after = (await rig.calls()).slice(at).map((c: any) => c.argv.slice(0, 2).join(" "));
  if (after.includes("bug propose")) wrong.push("an unreadable listing still proposed: " + JSON.stringify(after));
  if (typeof unread !== "string" || unread.trim() === "" || unread.includes("\n")) wrong.push("an unreadable listing answered " + JSON.stringify(unread) + ", not one line");

  const closed = await door.closeTicket(12, "moved");
  const c = await last();
  if (JSON.stringify(c?.argv) !== JSON.stringify(["bug", "close", "12", "--note", "moved"])) wrong.push("closeTicket ran " + JSON.stringify(c?.argv));
  if (closed !== "CLOSED ticket 12 — Disk") wrong.push("closeTicket answered " + JSON.stringify(closed));

  process.env.DISPATCHER_BIN = path.join(rig.folder, "no-such-dispatcher");
  for (const [what, call] of [["proposeFeature", () => door.proposeFeature(proposal("check:n1/x", "X", "design"))], ["closeTicket", () => door.closeTicket(13, "gone")]] as [string, () => Promise<unknown>][]) {
    try {
      const said = await call();
      if (typeof said !== "string" || said.trim() === "") wrong.push(what + " with no dispatcher answered " + JSON.stringify(said));
    } catch (e: any) {
      wrong.push(what + " with no dispatcher threw: " + String(e?.message ?? e).split("\n")[0]);
    }
  }
  process.env.DISPATCHER_BIN = bin;

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("disk joined proposal 7, mem opened a cerberus proposal with its six flags, the words on stdin each time; an unreadable listing proposed nothing; close ran bug close 12 --note moved; nothing threw with no dispatcher");
});
