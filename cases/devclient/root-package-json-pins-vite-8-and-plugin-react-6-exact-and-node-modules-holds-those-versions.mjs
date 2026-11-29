// protects: package.json, package-lock.json
// writes: none
//
// the root package.json and node_modules → the devDependencies vite and @vitejs/plugin-react are read and each
// installed node_modules/<name>/package.json opened → both are written as exact versions (no range), vite is 8
// or later and @vitejs/plugin-react 6 or later, and node_modules holds exactly those versions

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const MANIFEST = path.join(REPO, "package.json");
const FLOOR = { vite: 8, "@vitejs/plugin-react": 6 };

runCase(async () => {
  const dev = JSON.parse(fs.readFileSync(MANIFEST, "utf8")).devDependencies || {};
  const seen = [];
  for (const [name, floor] of Object.entries(FLOOR)) {
    const spec = dev[name];
    if (!spec) return broken("package.json devDependencies has no " + name);
    if (!/^\d+\.\d+\.\d+$/.test(spec)) return broken("package.json devDependencies writes " + name + " as " + JSON.stringify(spec) + ", not an exact version");
    if (Number(spec.split(".")[0]) < floor) return broken("package.json pins " + name + " " + spec + ", below " + floor);
    let installed = "missing";
    try { installed = JSON.parse(fs.readFileSync(path.join(REPO, "node_modules", name, "package.json"), "utf8")).version; } catch {}
    if (installed !== spec) return broken("package.json pins " + name + " " + spec + " but node_modules holds " + installed);
    seen.push(name + " " + spec);
  }
  return held("package.json pins and node_modules holds " + seen.join(", "));
});
