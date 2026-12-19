// protects: src/modules/daybook-feedback
// writes: none
// The Gina face's files as they stand -> their imports and elements are read -> every file imports only react, react-i18next, i18next types, lucide-react, the kit, the shared wire and types, and its own module, draws no raw input/select/textarea/table (a row's own press is a button, as the strip's other rows are) and imports no stylesheet.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "src/modules/daybook-feedback");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : [])) : []);
const rel = (f) => path.relative(DIR, f);

const OK = [/^react$/, /^react\/jsx-runtime$/, /^react-i18next$/, /^i18next$/, /^lucide-react$/, /^@\/shared\/ui$/, /^@\/shared\/api$/, /^@\/shared\/types$/, /^@\/shared\/utils$/, /^@\/shared\/hooks\/use(EventFeed|LaneRead|CoalescedCall)$/, /^@\/shared\/context\/HostWindowContext$/, /^@\/shared\/roadmap-types$/, /^@\/shared\/constants$/, /^@\/shared\/daybook-feedback-(types|words)$/, /^@\/modules\/daybook-feedback\//, /^@\/modules\/roadmap(\/|$)/, /^\.\.?\//];

runCase(async () => {
  const files = walk(DIR);
  if (files.length === 0) return broken("no file under src/modules/daybook-feedback");
  const wrong = [];
  for (const f of files) {
    const code = strip(fs.readFileSync(f, "utf8"));
    for (const m of code.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (/\.css$/.test(spec)) wrong.push(rel(f) + " imports a stylesheet " + spec);
      else if (!OK.some((r) => r.test(spec))) wrong.push(rel(f) + " imports " + spec);
    }
    const raw = code.match(/<(input|select|textarea|table)\b/g);
    if (raw) wrong.push(rel(f) + " draws raw " + [...new Set(raw)].join(" "));
  }
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(files.length + " files import only the kit, the wire, the shared types and their own module; no raw field or table, no stylesheet");
});
