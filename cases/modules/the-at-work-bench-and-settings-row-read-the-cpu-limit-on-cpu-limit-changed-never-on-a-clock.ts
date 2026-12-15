// protects: src/modules/at-work/hooks/useCpuReading.ts, src/modules/settings/hooks/useCpuLimit.ts, src/shared/types.ts
// writes: none
// The CPU line has an owner that announces it (cpu_limit_changed, sent by PUT /api/settings/cpu-limit), so nothing in
// the client asks for it on a clock. The At work bench reads the line at mount, on cpu_limit_changed and on
// websocket_reconnected, with no interval of its own for it (the 4 s load reading, a sampled measurement with no event
// behind it, stays on its clock); the Settings row hears the same hint, so a change made in another tab shows. Read
// from the source as it stands: a hook's frame kinds may live in a module it imports, so those are read beside it.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(new URL("../../", import.meta.url).pathname);
const SRC = path.join(ROOT, "src");
const BENCH = "src/modules/at-work/hooks/useCpuReading.ts";
const ROW = "src/modules/settings/hooks/useCpuLimit.ts";

const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:'"])\/\/[^\n]*/g, "$1");

function resolveImport(from: string, spec: string): string | null {
  const bare = spec.replace(/\.js$/, "");
  let base: string;
  if (bare.startsWith("@/")) base = path.join(SRC, bare.slice(2));
  else if (bare.startsWith(".")) base = path.resolve(path.dirname(from), bare);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function read(relative: string): { code: string; withImports: string } {
  const file = path.join(ROOT, relative);
  const own = fs.readFileSync(file, "utf8");
  let withImports = stripComments(own);
  for (const match of own.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    const found = resolveImport(file, match[1]);
    if (found && found !== file) withImports += `\n${stripComments(fs.readFileSync(found, "utf8"))}`;
  }
  return { code: stripComments(own), withImports };
}

const hasKind = (text: string, kind: string) => new RegExp(`['"\`]${kind}['"\`]`).test(text);

runCase(async () => {
  const failures: string[] = [];

  const bench = read(BENCH);
  const benchWrong: string[] = [];
  if (/\bLIMIT_EVERY_MS\b/.test(bench.code)) benchWrong.push("LIMIT_EVERY_MS is still declared");
  const intervals = [...bench.code.matchAll(/setInterval\(\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
  const limitClocks = intervals.filter((name) => /limit/i.test(name));
  if (limitClocks.length > 0) benchWrong.push(`the line is read on setInterval(${limitClocks.join(", ")})`);
  if (intervals.length > 1) benchWrong.push(`${intervals.length} setInterval calls, where only the load's stands`);
  if (!/\bLOAD_EVERY_MS\s*=\s*4000\b/.test(bench.code) || !/setInterval\(\s*readLoad\s*,\s*LOAD_EVERY_MS\s*\)/.test(bench.code)) {
    benchWrong.push("the 4 s readLoad interval is gone");
  }
  if (!/\buseServerFrame\s*\(/.test(bench.code)) benchWrong.push("no useServerFrame subscription");
  if (!hasKind(bench.withImports, "cpu_limit_changed")) benchWrong.push("cpu_limit_changed is not among its frame kinds");
  if (!hasKind(bench.withImports, "websocket_reconnected")) benchWrong.push("websocket_reconnected is not among its frame kinds");
  if (benchWrong.length) failures.push(`${BENCH}: ${benchWrong.join(", ")}`);

  const row = read(ROW);
  const rowWrong: string[] = [];
  if (!/\buseServerFrame\s*\(/.test(row.code)) rowWrong.push("no useServerFrame subscription");
  if (!hasKind(row.withImports, "cpu_limit_changed")) rowWrong.push("cpu_limit_changed is not among its frame kinds");
  if (/setInterval\(/.test(row.code)) rowWrong.push("reads on a setInterval");
  if (rowWrong.length) failures.push(`${ROW}: ${rowWrong.join(", ")}`);

  if (failures.length) return broken(failures.join("; "));
  return held("the bench reads the line on cpu_limit_changed and websocket_reconnected with only the 4 s load on a clock; the Settings row hears cpu_limit_changed");
});