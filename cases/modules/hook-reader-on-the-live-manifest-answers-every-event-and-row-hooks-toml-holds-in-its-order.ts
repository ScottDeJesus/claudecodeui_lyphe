// protects: server/modules/rules/hooks-read.service.ts, /home/lyphe/.claude/hooks/HOOKS.toml
// writes: none
//
// The Hooks tab is the live manifest as wire-hook last wrote it. Counted from the file's own lines, every [[event]] must come back by
// name in the manifest's order with exactly as many rows as it holds, as many rows with a matcher as the file has matcher lines,
// and every row whose command names a file under ~/.claude/hooks must name that file (never the hooks' own .venv/bin interpreter
// before it), relative to the folder, as its hook.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const SERVICE = "../../server/modules/rules/hooks-read.service.ts";

runCase(async () => {
  const manifestPath = path.join(os.homedir(), ".claude", "hooks", "HOOKS.toml");
  const folder = path.dirname(manifestPath);
  const names: string[] = [];
  const counts: number[] = [];
  let matcherLines = 0;
  let awaitingName = false;
  for (const line of fs.readFileSync(manifestPath, "utf8").split("\n")) {
    const text = line.trim();
    if (text === "[[event]]") { names.push(""); counts.push(0); awaitingName = true; continue; }
    if (text === "[[event.row]]") { counts[counts.length - 1] += 1; awaitingName = false; continue; }
    if (/^matcher\s*=/.test(text)) matcherLines += 1;
    const named = /^name\s*=\s*"(.*)"$/.exec(text);
    if (named && awaitingName) { names[names.length - 1] = named[1]; awaitingName = false; }
  }
  if (names.length === 0) return broken(manifestPath + " holds no [[event]] line");

  const service: any = await import(SERVICE);
  const events: any[] = service.readHookRows();
  const gotNames = events.map((event) => event.name);
  if (gotNames.join(",") !== names.join(",")) return broken("events came back as [" + gotNames.join(", ") + "] — the manifest holds [" + names.join(", ") + "]");
  let withMatcher = 0;
  let named = 0;
  let summarised = 0;
  for (let e = 0; e < events.length; e++) {
    if (events[e].rows.length !== counts[e]) return broken(names[e] + " came back with " + events[e].rows.length + " rows; the manifest holds " + counts[e]);
    for (const r of events[e].rows) {
      if (r.matcher !== null) withMatcher += 1;
      if (r.summary !== null) summarised += 1;
      // The hook is the FILE the command runs: a word under the folder that sits in a bin/ directory (the hooks' own
      // .venv/bin/python) is the interpreter, not the hook, and is passed over.
      const under = String(r.command).trim().split(/\s+/).map((word) => path.normalize(word))
        .filter((word) => path.isAbsolute(word) && !path.relative(folder, word).startsWith("..") && path.relative(folder, word) !== "");
      const inside = under.find((word) => !/(^|\/)bin\//.test(path.relative(folder, word))) ?? under[0];
      const want = inside === undefined ? r.command : path.relative(folder, inside);
      if (inside !== undefined) named += 1;
      if (r.hook !== want) return broken(names[e] + ": the row " + JSON.stringify(r.command) + " names its hook " + JSON.stringify(r.hook) + ", not " + JSON.stringify(want));
    }
  }
  if (withMatcher !== matcherLines) return broken(withMatcher + " rows came back with a matcher; the manifest has " + matcherLines + " matcher lines");
  const total = counts.reduce((a, b) => a + b, 0);
  return held(names.length + " events and " + total + " rows in the manifest's order; " + withMatcher + " with a matcher; " + named + " hooks named relative to ~/.claude/hooks; " + summarised + " with a summary");
});
