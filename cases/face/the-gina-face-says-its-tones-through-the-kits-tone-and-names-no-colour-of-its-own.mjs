// protects: src/modules/daybook-feedback
// writes: none
// The Gina face's files as they stand -> searched for colour -> no hex, rgb or hsl literal and no Tailwind palette colour class in the module, and a tone reaches the kit (tone= or data-tone).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "src/modules/daybook-feedback");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : [])) : []);
const rel = (f) => path.relative(DIR, f);

const PALETTE = /\b(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration)-(?:red|green|amber|yellow|orange|blue|emerald|rose|lime|sky|indigo|violet|purple|pink|teal|cyan|fuchsia|slate|gray|zinc|neutral|stone|black|white)(?:-\d{2,3})?\b/;

runCase(async () => {
  const files = walk(DIR);
  if (files.length === 0) return broken("no file under src/modules/daybook-feedback");
  const wrong = []; let tones = 0;
  for (const f of files) {
    const code = strip(fs.readFileSync(f, "utf8"));
    const hex = code.match(/['"`\s(]#[0-9a-fA-F]{3,8}\b/);
    if (hex) wrong.push(rel(f) + " names a hex colour " + hex[0].trim());
    if (/\b(?:rgb|hsl|oklch)a?\(/.test(code)) wrong.push(rel(f) + " names a colour function");
    const pal = code.match(PALETTE);
    if (pal) wrong.push(rel(f) + " wears the palette class " + pal[0]);
    tones += (code.match(/\btone=|data-tone/g) ?? []).length;
  }
  if (tones === 0) wrong.push("no tone reaches the kit (no tone= or data-tone)");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(files.length + " files: no colour of their own; " + tones + " tone uses go through the kit");
});
