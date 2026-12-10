// protects: /opt/shadow-connector/cerberus/Cerberus.MD, /opt/shadow-connector/MANUAL.md, /opt/shadow-connector/INVARIANTS.md, /opt/shadow-connector/ATLAS.md
// writes: none
//
// shadow-connector's docs after the Bulletin compare page's retirement -> cerberus/Cerberus.MD and the generated MANUAL.md, INVARIANTS.md and ATLAS.md exports (root and cerberus/) are searched for the page's names and its #bulletin-compare address -> none names the page; Cerberus.MD still keeps its Bulletin Compare API section naming CloudCLI's Cerberus tab, Proving, Bulletin compare as the reader.

import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, CannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = process.env.SC_ROOT || "/opt/shadow-connector";
const DOCS = ["cerberus/Cerberus.MD", "MANUAL.md", "INVARIANTS.md", "ATLAS.md", "cerberus/MANUAL.md", "cerberus/INVARIANTS.md"];
const NAMES = /page_bulletin_compare|pages\/bulletin_compare|bulletin_compare\.css|bulletin_compare_verify|bulletin_compare\/(state|verdict|index)\.js|page-bulletin-compare|#bulletin[_-]compare|bulletin[ _-]compare (page|dashboard)/i;

runCase(async () => {
  const md = path.join(ROOT, DOCS[0]);
  if (!fs.existsSync(md)) return cannotRun(md + " is not on disk");
  const wrong = [];
  let read = 0;
  for (const d of DOCS) {
    const p = path.join(ROOT, d);
    if (!fs.existsSync(p)) continue;
    read += 1;
    fs.readFileSync(p, "utf8").split("\n").forEach((l, i) => { if (NAMES.test(l)) wrong.push(d + ":" + (i + 1) + " " + l.trim().slice(0, 90)); });
  }
  const text = fs.readFileSync(md, "utf8");
  if (!/### Bulletin Compare API/.test(text) || !/CloudCLI's Cerberus tab, Proving, Bulletin compare/.test(text)) wrong.push("Cerberus.MD lost its Bulletin Compare API section or its sentence naming the Proving view");
  if (wrong.length) return broken(wrong.length + " line(s): " + wrong.slice(0, 3).join(" | "));
  return held(read + " doc files name no retired page; Cerberus.MD keeps the API section naming the Proving view");
});
