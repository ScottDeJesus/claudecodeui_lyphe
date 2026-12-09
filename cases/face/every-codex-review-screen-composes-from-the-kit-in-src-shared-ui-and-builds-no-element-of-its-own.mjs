// protects: src/modules/proving-views/codex-review
// writes: none
// Starting from src/shared/ui as it stands -> the Codex review screens are composed in src/modules/proving-views/codex-review/ -> every file there imports only react, react-i18next, lucide-react, the kit (@/shared/ui), the wire (@/shared/api, @/shared/codex-review-types, @/shared/types), @/lib/utils and the proving-views module itself, imports no stylesheet, and its code draws no raw button, input, select, textarea or table element.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VIEW = path.join(ROOT, "src/modules/proving-views/codex-review");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const viewFiles = () => fs.existsSync(VIEW) ? fs.readdirSync(VIEW).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(VIEW, f)) : [];

const OK = [/^react$/, /^react\/jsx-runtime$/, /^react-i18next$/, /^lucide-react$/, /^@\/shared\/ui$/, /^@\/shared\/api$/, /^@\/shared\/codex-review-types$/, /^@\/shared\/types$/, /^@\/lib\/utils$/, /^@\/modules\/proving-views\//, /^\.\.?\//];

runCase(async () => {
  const files = viewFiles();
  if (files.length === 0) return broken("no file under src/modules/proving-views/codex-review");
  const wrong = [];
  for (const f of files) {
    const code = stripComments(fs.readFileSync(f, "utf8"));
    for (const m of code.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (/\.css$/.test(spec)) wrong.push(path.basename(f) + " imports a stylesheet " + spec);
      else if (!OK.some((r) => r.test(spec))) wrong.push(path.basename(f) + " imports " + spec);
    }
    const raw = code.match(/<(button|input|select|textarea|table)\b/g);
    if (raw) wrong.push(path.basename(f) + " draws raw " + [...new Set(raw)].join(" "));
  }
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held(files.length + " files compose from the kit only");
});
