// protects: /opt/shadow-connector/cerberus/, /opt/shadow-connector/scripts/, /opt/shadow-connector/api/, /opt/shadow-connector/core/, /opt/shadow-connector/main.py
// writes: none
//
// shadow-connector's tree after the Bulletin compare page's retirement -> every .py, .html, .js and .mjs file (venv, node_modules and .git aside) is searched for the page's names (page_bulletin_compare, pages/bulletin_compare, bulletin_compare.css, bulletin_compare_verify, the page's state/verdict/index.js, page-bulletin-compare, 'Bulletin Compare page' or 'dashboard') -> no file matches.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { broken, cannotRun, CannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = process.env.SC_ROOT || "/opt/shadow-connector";
const NAMES = "page_bulletin_compare|pages/bulletin_compare|bulletin_compare\\.css|bulletin_compare_verify|bulletin_compare/(state|verdict|index)\\.js|page-bulletin-compare|bulletin[ _-]compare (page|dashboard)";

runCase(async () => {
  if (!fs.existsSync(ROOT)) return cannotRun(ROOT + " is not on disk");
  let out = "";
  try {
    out = execFileSync("grep", ["-rniE", NAMES, "--include=*.py", "--include=*.html", "--include=*.js", "--include=*.mjs",
      "--exclude-dir=venv", "--exclude-dir=node_modules", "--exclude-dir=.git", "--exclude-dir=__pycache__", "."],
      { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
  } catch (e) {
    if (e.status === 1) out = "";
    else return cannotRun("grep failed: " + String(e.message).split("\n")[0]);
  }
  const hits = out.split("\n").filter(Boolean);
  if (hits.length) return broken(hits.length + " line(s) still name the page: " + hits.slice(0, 3).map((h) => h.slice(0, 110)).join(" | "));
  return held("no .py/.html/.js/.mjs file under " + ROOT + " names the retired Bulletin compare page");
});
