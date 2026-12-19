// protects: src/modules/daybook-feedback, src/modules/i18n/locales/en/common.json
// writes: none
// The Gina face's source and en/common.json as they stand -> every cerberus.gina.* key the face asks is looked up -> each resolves to a string (a plural to its _one and _other), and each dynamic family names a subtree of strings.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "src/modules/daybook-feedback");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : [])) : []);
const rel = (f) => path.relative(DIR, f);

runCase(async () => {
  let tree;
  try { tree = JSON.parse(fs.readFileSync(path.join(ROOT, "src/modules/i18n/locales/en/common.json"), "utf8")); } catch (e) { return broken("en/common.json: " + e.message); }
  const at = (key) => key.split(".").reduce((n, k) => (n && typeof n === "object" ? n[k] : undefined), tree);
  const files = walk(DIR);
  if (files.length === 0) return broken("no file under src/modules/daybook-feedback");
  const wrong = []; const seen = new Set(); let dynamic = 0;
  for (const f of files) {
    let code = strip(fs.readFileSync(f, "utf8"));
    const consts = {};
    for (const m of code.matchAll(/const\s+(\w+)\s*=\s*['"](cerberus\.gina[\w.]*)['"]/g)) consts[m[1]] = m[2];
    code = code.replace(/\$\{(\w+)\}/g, (all, v) => consts[v] ?? all);
    for (const m of code.matchAll(/['"`](cerberus\.gina(?:\.[\w\${}.\-\[\]?!:' ]*)?)['"`]/g)) {
      const key = m[1];
      if (key.includes("${")) {
        dynamic += 1;
        const prefix = key.slice(0, key.indexOf("${")).replace(/\.$/, "");
        const suffix = key.slice(key.lastIndexOf("}") + 1);
        const node = at(prefix);
        const leaves = node && typeof node === "object" ? Object.entries(node) : [];
        const strings = leaves.filter(([k, v]) => typeof v === "string" && k.endsWith(suffix));
        if (strings.length === 0) wrong.push(rel(f) + ": " + key + " names no subtree of strings (" + prefix + ")");
        continue;
      }
      if (seen.has(key)) continue; seen.add(key);
      const v = at(key);
      const plural = typeof at(key + "_one") === "string" && typeof at(key + "_other") === "string";
      const subtree = v && typeof v === "object";
      if (typeof v !== "string" && !plural && !subtree) wrong.push(rel(f) + ": " + key + " does not resolve");
    }
  }
  if (seen.size === 0) wrong.push("the face asks no cerberus.gina key at all");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(seen.size + " literal keys and " + dynamic + " dynamic families resolve in en/common.json");
});
