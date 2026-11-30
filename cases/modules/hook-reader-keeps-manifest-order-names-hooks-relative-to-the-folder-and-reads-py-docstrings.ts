// protects: server/modules/rules/hooks-read.service.ts, server/shared/rules-types.ts
// writes: none
//
// The Rules screen's Hooks tab reads ~/.claude/hooks/HOOKS.toml and never writes it (wire-hook alone does). Under a scratch HOME the
// reader must keep the manifest's order, name each hook by the first command word under the manifest's folder relative to it (an
// interpreter before it skipped; a ../ path out of the folder, or a command naming no file there, kept whole), carry matcher and
// timeout as null where the row has none, and give the first docstring line of a readable .py as its summary, else null.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const SERVICE = "../../server/modules/rules/hooks-read.service.ts";
const PREFIX = path.join(os.tmpdir(), "case-rules-hooks-");

const row = (command: string, hook: string, matcher: string | null, timeout: number | null, summary: string | null) =>
  ({ command, hook, matcher, timeout, summary });

runCase(async () => {
  const home = fs.mkdtempSync(PREFIX);
  const savedHome = process.env.HOME;
  try {
    const hooks = path.join(home, ".claude", "hooks");
    fs.mkdirSync(path.join(hooks, "sub"), { recursive: true });
    fs.writeFileSync(path.join(hooks, "alpha.py"), "#!/usr/bin/env python3\n# alpha's comment line\n\"\"\"Alpha refuses a push.\n\nThe rest of the docstring.\n\"\"\"\nimport sys\n");
    fs.writeFileSync(path.join(hooks, "sub", "beta.py"), "\"\"\"Beta watches Bash.\"\"\"\n");
    fs.writeFileSync(path.join(hooks, "gamma.sh"), "#!/bin/bash\n\"\"\"Not python.\"\"\"\n");
    fs.writeFileSync(path.join(home, ".claude", "outside.py"), "\"\"\"Outside the manifest's folder.\"\"\"\n");
    const alpha = hooks + "/alpha.py";
    const beta = "python3 " + hooks + "/sub/beta.py --flag";
    const gamma = hooks + "/gamma.sh";
    const outside = hooks + "/../outside.py";
    const missing = hooks + "/missing.py";
    const manifest = [
      "# HOOKS.toml — a scratch manifest. Written by scripts/wire-hook; do not edit.",
      "[[event]]", "name = \"SessionStart\"", "",
      "  [[event.row]]", "  command = \"" + alpha + "\"", "  timeout = 5", "",
      "  [[event.row]]", "  command = \"" + beta + "\"", "  timeout = 7", "  matcher = \"Bash|Write\"", "",
      "[[event]]", "name = \"PreToolUse\"", "",
      "  [[event.row]]", "  command = \"/usr/bin/true\"", "",
      "  [[event.row]]", "  command = \"" + gamma + "\"", "  timeout = 3", "",
      "  [[event.row]]", "  command = \"" + outside + "\"", "  timeout = 4", "",
      "  [[event.row]]", "  command = \"" + missing + "\"", "  timeout = 2", "",
      "[[event]]", "name = \"Stop\"", "",
    ].join("\n");
    const manifestPath = path.join(hooks, "HOOKS.toml");
    fs.writeFileSync(manifestPath, manifest);
    const before = { bytes: fs.readFileSync(manifestPath, "utf8"), mtime: fs.statSync(manifestPath).mtimeMs, files: fs.readdirSync(hooks).sort().join(",") };

    process.env.HOME = home;
    const service: any = await import(SERVICE);
    const events = service.readHookRows();

    const want = [
      { name: "SessionStart", rows: [row(alpha, "alpha.py", null, 5, "Alpha refuses a push."), row(beta, "sub/beta.py", "Bash|Write", 7, "Beta watches Bash.")] },
      { name: "PreToolUse", rows: [row("/usr/bin/true", "/usr/bin/true", null, null, null), row(gamma, "gamma.sh", null, 3, null), row(outside, outside, null, 4, null), row(missing, "missing.py", null, 2, null)] },
      { name: "Stop", rows: [] },
    ];
    const got = (events as any[]).map((event) => ({ name: event.name, rows: (event.rows as any[]).map((r) => row(r.command, r.hook, r.matcher, r.timeout, r.summary)) }));
    if (got.map((e) => e.name).join(",") !== want.map((e) => e.name).join(","))
      return broken("events came back as " + got.map((e) => e.name + "(" + e.rows.length + ")").join(", ") + " — the manifest holds SessionStart(2), PreToolUse(4), Stop(0)");
    for (let e = 0; e < want.length; e++) {
      if (got[e].rows.length !== want[e].rows.length) return broken(want[e].name + " came back with " + got[e].rows.length + " rows, not " + want[e].rows.length);
      for (let r = 0; r < want[e].rows.length; r++) {
        if (JSON.stringify(got[e].rows[r]) !== JSON.stringify(want[e].rows[r]))
          return broken(want[e].name + " row " + (r + 1) + " is " + JSON.stringify(got[e].rows[r]).replaceAll(home, "<HOME>") + " — not " + JSON.stringify(want[e].rows[r]).replaceAll(home, "<HOME>"));
      }
    }
    const after = { bytes: fs.readFileSync(manifestPath, "utf8"), mtime: fs.statSync(manifestPath).mtimeMs, files: fs.readdirSync(hooks).sort().join(",") };
    if (after.bytes !== before.bytes || after.mtime !== before.mtime) return broken("readHookRows() changed the manifest it only reads");
    if (after.files !== before.files) return broken("readHookRows() left files in the hooks folder: " + after.files);
    return held("3 events and 6 rows in the manifest's order; hooks relative to the folder, python3 skipped, ../ and /usr/bin/true kept whole; summaries from .py docstrings only; the manifest untouched");
  } finally {
    if (savedHome === undefined) delete process.env.HOME;
    else process.env.HOME = savedHome;
    if (home.startsWith(PREFIX)) fs.rmSync(home, { recursive: true, force: true });
  }
});
