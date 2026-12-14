// protects: scripts/apps-ui-probe.mjs, scripts/design-login-probe.mjs, scripts/kanban-ui-probe.mjs, scripts/universe-browser.mjs, /home/lyphe/.claude/ArchPulse/scripts/cdp_lib.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_409.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_canvas_perf.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_d7_payload.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_docstore_window.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_export_modal_import.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_gl_batch.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_idle_posts.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_node_preview_shape.mjs, /home/lyphe/.claude/ArchPulse/scripts/probe_rubber_band_anchor.mjs
// writes: none
//
// A probe whose default browser is a path with a Playwright build number written into it dies at spawn the day
// that build is cleaned off the box, and its PROBE OK / FAILED says nothing about the app. Each place is read from
// disk: a code line (not a comment) naming ms-playwright/<name>-<digits> fails. universe-browser.mjs is also
// imported in a child node with CHROME_HEADLESS_SHELL unset: its SHELL must be an executable file on this box, and
// with CHROME_HEADLESS_SHELL set its SHELL must be exactly that value.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const AP = "/home/lyphe/.claude/ArchPulse/scripts";
const PLACES = [
  `${REPO}/scripts/apps-ui-probe.mjs`,
  `${REPO}/scripts/design-login-probe.mjs`,
  `${REPO}/scripts/kanban-ui-probe.mjs`,
  `${REPO}/scripts/universe-browser.mjs`,
  ...["cdp_lib", "probe_409", "probe_canvas_perf", "probe_d7_payload", "probe_docstore_window", "probe_export_modal_import",
    "probe_gl_batch", "probe_idle_posts", "probe_node_preview_shape", "probe_rubber_band_anchor"].map((n) => `${AP}/${n}.mjs`),
];
const PIN = /ms-playwright\/[A-Za-z_]+-\d+/;
const COMMENT = /^\s*(\/\/|\*|\/\*)/;
const OVERRIDE = "/tmp/case-override-chrome-headless-shell";
const UNIVERSE = `${REPO}/scripts/universe-browser.mjs`;

const short = (f) => (f.startsWith(REPO + "/") ? path.relative(REPO, f) : f);
const firstLine = (e) => String(e?.stderr || e?.message || e).trim().split("\n").filter(Boolean).pop() || String(e);

function shellOf(override) {
  const env = { ...process.env };
  delete env.CHROME_HEADLESS_SHELL;
  delete env.ARCHPULSE_CHROME;
  if (override) env.CHROME_HEADLESS_SHELL = override;
  const code = `const m = await import(${JSON.stringify(pathToFileURL(UNIVERSE).href)}); process.stdout.write(String(await m.SHELL));`;
  return execFileSync(process.execPath, ["--input-type=module", "-e", code], { env, cwd: REPO, encoding: "utf8", timeout: 30000 }).trim();
}

runCase(async () => {
  const fails = [];
  for (const f of PLACES) {
    if (!fs.existsSync(f)) { fails.push(`${short(f)} is gone`); continue; }
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      const m = line.match(PIN);
      if (m && !COMMENT.test(line)) fails.push(`${short(f)}:${i + 1} pins ${m[0]}`);
    });
  }
  try {
    const shell = shellOf("");
    try { fs.accessSync(shell, fs.constants.X_OK); if (!fs.statSync(shell).isFile()) throw new Error("not a file"); }
    catch { fails.push(`scripts/universe-browser.mjs SHELL with no override is ${shell}, not an executable on this box`); }
    const over = shellOf(OVERRIDE);
    if (over !== OVERRIDE) fails.push(`scripts/universe-browser.mjs SHELL ignores CHROME_HEADLESS_SHELL (gave ${over})`);
  } catch (e) {
    fails.push(`scripts/universe-browser.mjs would not import: ${firstLine(e)}`);
  }
  if (fails.length) return broken(fails.join("; "));
  return held(`${PLACES.length} probe files pin no Playwright build; universe-browser.mjs resolves an installed shell and still honours CHROME_HEADLESS_SHELL`);
});
