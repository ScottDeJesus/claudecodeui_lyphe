// protects: src/modules/kanban/dashboard/DashboardWaysIn.tsx
// writes: none
//
// card-b-153-c-2595: SOURCE_KEYS is a plain object and a way in's source is the board's word. A source named like an
// Object.prototype member (constructor, toString, valueOf, hasOwnProperty, __proto__) must be shown as written, never
// looked up through the prototype chain (a function or Object.prototype handed to t()). The component is rendered to
// static markup by a child cloudcli-tsx over a probe in a scratch folder the case makes and removes; i18n stands unset,
// so a known source reads its words key.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FACE = path.join(REPO, "src/modules/kanban/dashboard/DashboardWaysIn.tsx");
const PROTO = ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"];
const KNOWN: [string, string] = ["nightly", "kanban.dashboard.waysIn.sources.nightly"];
const PROBE = [
  "import { createElement } from 'react';",
  "import { renderToStaticMarkup } from 'react-dom/server';",
  "const m = await import(" + JSON.stringify(pathToFileURL(FACE).href) + ");",
  "const out: Array<[string, unknown]> = [];", // pairs, never an object: out['__proto__'] = … would set its prototype
  "for (const source of JSON.parse(process.argv[2])) {",
  "  try { out.push([source, { html: renderToStaticMarkup(createElement(m.DashboardWaysIn, { waysIn: [{ source, opened: 1, open: 1 }], tickets: { ok: false, error: 'x' }, days: 7 })) }]); }",
  "  catch (e) { out.push([source, { error: String((e as Error)?.message ?? e).split('\\n')[0].slice(0, 80) }]); }",
  "}",
  "console.log('WAYSIN ' + JSON.stringify(out));",
].join("\n");
const cellOf = (html: string): string | null => {
  const m = /<tbody>[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>/.exec(html);
  return m ? m[1].replace(/<[^>]*>/g, "") : null;
};

runCase(async () => {
  if (!fs.existsSync(FACE)) return broken("DashboardWaysIn.tsx is gone");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "waysin-case-"));
  try {
    const file = path.join(dir, "probe.tsx");
    fs.writeFileSync(file, PROBE);
    const run = spawnSync("cloudcli-tsx", [file, JSON.stringify([...PROTO, KNOWN[0]])], {
      cwd: dir, encoding: "utf8", timeout: 120000,
      env: { ...process.env, TSX_TSCONFIG_PATH: path.join(REPO, "tsconfig.json") },
    });
    if (run.error) return cannotRun("cloudcli-tsx would not start: " + run.error.message);
    const line = (run.stdout ?? "").split("\n").find((l) => l.startsWith("WAYSIN "));
    if (!line) return cannotRun("DashboardWaysIn.tsx would not render: " + String(run.stderr ?? "").split("\n").filter(Boolean).slice(-1)[0]);
    const out = new Map(JSON.parse(line.slice(7)) as Array<[string, { html?: string; error?: string }]>);
    const known = out.get(KNOWN[0]);
    if (!known?.html || cellOf(known.html) !== KNOWN[1]) return broken("DashboardWaysIn.tsx: source nightly read " + JSON.stringify(known?.error ?? cellOf(known?.html ?? "")) + ", not its words key");
    const wrong: string[] = [];
    for (const source of PROTO) {
      const got = out.get(source);
      if (got?.error) { wrong.push(source + " threw " + JSON.stringify(got.error)); continue; }
      const cell = cellOf(got?.html ?? "");
      if (cell !== source) wrong.push(source + " cell read " + JSON.stringify(cell));
    }
    if (wrong.length > 0) return broken("DashboardWaysIn.tsx: " + wrong.join("; "));
    return held("DashboardWaysIn.tsx: constructor, toString, valueOf, hasOwnProperty and __proto__ cells read as written; nightly reads its words key");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
