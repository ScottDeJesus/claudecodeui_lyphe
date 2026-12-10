// protects: /opt/shadow-connector/cerberus/dashboard_shell.html, /opt/shadow-connector/cerberus/partials/, /opt/shadow-connector/cerberus/static/pages/, /opt/shadow-connector/scripts/
// writes: none
//
// shadow-connector after the Bulletin compare page's retirement -> its tree and its served /dashboard are read -> cerberus/partials/page_bulletin_compare.html, cerberus/static/pages/bulletin_compare/, bulletin_compare.css and scripts/bulletin_compare_verify.mjs are absent, dashboard_shell.html, sidebar.html, head.html and scripts.html name no bulletin compare, and GET 127.0.0.1:8001/dashboard (200) names bulletin_compare 0 times.

import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, CannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = process.env.SC_ROOT || "/opt/shadow-connector";
const ENGINE = process.env.SC_URL || "http://127.0.0.1:8001";
const GONE = ["cerberus/partials/page_bulletin_compare.html", "cerberus/static/pages/bulletin_compare", "cerberus/static/pages/bulletin_compare.css", "scripts/bulletin_compare_verify.mjs"];
const SHELL = ["cerberus/dashboard_shell.html", "cerberus/partials/sidebar.html", "cerberus/partials/head.html", "cerberus/partials/scripts.html"];
const NAME = /bulletin[ _-]?compare/i;

runCase(async () => {
  const wrong = [];
  for (const p of GONE) if (fs.existsSync(path.join(ROOT, p))) wrong.push(p + " is on disk");
  for (const p of SHELL) {
    let text;
    try { text = fs.readFileSync(path.join(ROOT, p), "utf8"); } catch (e) { return cannotRun(p + " could not be read: " + e.message); }
    text.split("\n").forEach((line, i) => { if (NAME.test(line)) wrong.push(p + ":" + (i + 1) + " " + line.trim().slice(0, 80)); });
  }
  let res;
  try { res = await fetch(ENGINE + "/dashboard", { signal: AbortSignal.timeout(30000) }); }
  catch (e) { return cannotRun(ENGINE + "/dashboard did not answer: " + e.message); }
  if (res.status !== 200) return cannotRun("/dashboard answered " + res.status);
  const body = await res.text();
  const n = (body.match(/bulletin_compare/g) || []).length;
  if (n > 0) wrong.push("/dashboard names bulletin_compare " + n + " times");
  if (wrong.length) return broken(wrong.length + " trace(s) of the page: " + wrong.slice(0, 4).join("; "));
  return held("the page's 4 paths are absent, the 4 shell files name no bulletin compare, /dashboard (" + body.length + " bytes) names bulletin_compare 0 times");
});
