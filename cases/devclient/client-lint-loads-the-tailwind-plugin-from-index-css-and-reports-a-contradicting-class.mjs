// protects: .oxlintrc.json, package.json, src/index.css
// writes: none
//
// A scratch component spelling className="p-2 p-4" and "p-4 flex", beside a mirror of the repo (every top-level entry
// and every src/ and src/modules/ entry a symlink to the real one, .oxlintrc.json a copy) → linted with the repo's
// oxlint → the tailwind JS plugin loads against the repo's Tailwind theme with no load error and
// tailwind/no-contradicting-classname reports the p-2 p-4 pair: the three tailwind rules keep guarding the client
// across eslint-plugin-tailwindcss's move to its 4.x line, which reads the theme from settings.tailwindcss.cssConfigPath.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const COMPONENT = 'export function LintCase() {\n  return (\n    <div className="p-2 p-4">\n      <span className="p-4 flex">case</span>\n    </div>\n  );\n}\n';

/** Symlink every entry of from into to, but the names skipped. */
function mirror(from, to, skip) {
  for (const name of fs.readdirSync(from)) if (!skip.includes(name)) fs.symlinkSync(path.join(from, name), path.join(to, name));
}

runCase(async (t) => {
  const bin = path.join(REPO, "node_modules", ".bin", "oxlint");
  if (!fs.existsSync(bin)) return cannotRun("no oxlint in node_modules/.bin");
  const app = path.join(await scratchDir(t, "tailwind-lint"), "app");
  const own = path.join(app, "src", "modules", "zz-lint-case");
  fs.mkdirSync(own, { recursive: true });
  mirror(REPO, app, ["src", ".git", ".oxlintrc.json"]);
  fs.copyFileSync(path.join(REPO, ".oxlintrc.json"), path.join(app, ".oxlintrc.json"));
  mirror(path.join(REPO, "src"), path.join(app, "src"), ["modules"]);
  mirror(path.join(REPO, "src", "modules"), path.join(app, "src", "modules"), []);
  fs.writeFileSync(path.join(own, "LintCase.tsx"), COMPONENT);
  const run = spawnSync(bin, ["-c", ".oxlintrc.json", "--format=json", "src/modules/zz-lint-case"], { cwd: app, encoding: "utf8", timeout: 100000 });
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    return cannotRun("oxlint printed no JSON (exit " + run.status + "): " + String(run.stderr || run.stdout).trim().split("\n").slice(-1)[0].slice(0, 160));
  }
  const diagnostics = report.diagnostics || [];
  const codes = diagnostics.map((diagnostic) => String(diagnostic.code || ""));
  const failed = diagnostics.find((diagnostic) => /tailwind/i.test(String(diagnostic.message)) && /fail|cannot|could not|unable|resolve|load/i.test(String(diagnostic.message)));
  if (failed) return broken("the tailwind lint plugin reported a failure: " + String(failed.message).slice(0, 160));
  if (/tailwind/i.test(String(run.stderr)) && /error|fail|cannot/i.test(String(run.stderr))) return broken("oxlint printed a tailwind plugin error: " + String(run.stderr).trim().split("\n")[0].slice(0, 160));
  if (!codes.some((code) => /no-contradicting-classname/.test(code))) return broken("tailwind/no-contradicting-classname reported nothing on className=\"p-2 p-4\"; diagnostics: " + (codes.slice(0, 6).join(", ") || "none"));
  const tailwind = [...new Set(codes.filter((code) => /tailwind/.test(code)))];
  return held("oxlint reported " + tailwind.join(", ") + " on the scratch component, no plugin failure");
});
