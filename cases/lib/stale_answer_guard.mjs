// stale_answer_guard.mjs — reads a read hook's source and says where a late answer is applied unguarded.
//
// A place is { file, fn, call, project? }: the function `fn` in `file` awaits api.taskmaster.<call>(…).
// It holds when the function bumps a request counter of its own (ref.current += 1 / ++ref.current) and every
// setter or handleError after that await runs behind a check of the counter (and, with `project`, of
// <project>.current) made after the latest await, catch or finally before it — directly or through a
// helper function whose one-statement body reads it. Pure text: comments stripped, nothing run.
import fs from "node:fs";
import path from "node:path";

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const BUMP = /\+\+\s*(\w+)\.current|(\w+)\.current\s*(?:\+\+|\+=\s*1\b)|(\w+)\.current\s*=\s*\3\.current\s*\+\s*1/g;

function bodyOf(code, fn) {
  const m = new RegExp(`\\b(?:const|function)\\s+${fn}\\b`).exec(code);
  if (!m) return null;
  const open = code.indexOf("{", m.index);
  let depth = 0;
  for (let i = open; i >= 0 && i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}" && --depth === 0) return code.slice(open, i + 1);
  }
  return null;
}

function helpers(code, target, self) {
  const words = [];
  for (const m of code.matchAll(/\b(?:const|let|function)\s+(\w+)/g)) {
    if (m[1] === self) continue;
    const end = code.indexOf(";", m.index);
    const def = code.slice(m.index, end < 0 ? m.index + 400 : end);
    if (def.includes(target) && !/\+\+|\+=/.test(def) && /=>|^function\b/.test(def)) words.push(m[1]);
  }
  return words;
}

const reads = (code, target, self) => {
  const words = helpers(code, target, self);
  return (seg) => seg.includes(target) || words.some((w) => new RegExp(`\\b${w}\\s*\\(`).test(seg));
};

export function staleAnswerFindings(root, places) {
  const out = [];
  for (const p of places) {
    const where = `${path.basename(p.file)} ${p.fn}`;
    let code;
    try { code = strip(fs.readFileSync(path.join(root, p.file), "utf8")); } catch { out.push(`${where}: file unreadable`); continue; }
    const body = bodyOf(code, p.fn);
    if (!body) { out.push(`${where}: function not found`); continue; }
    const refs = [...new Set([...body.matchAll(BUMP)].map((m) => m[1] || m[2] || m[3]))];
    const a = new RegExp(`await\\s+api\\.taskmaster\\.${p.call}\\s*\\(`).exec(body);
    if (!a) { out.push(`${where}: no await api.taskmaster.${p.call}(`); continue; }
    const seqTests = refs.map((r) => reads(code, `${r}.current`, p.fn));
    const projTest = p.project ? reads(code, `${p.project}.current`, p.fn) : null;
    const marks = [...body.matchAll(/\bawait\b|\bcatch\b|\bfinally\b/g)].map((m) => m.index).filter((i) => i >= a.index);
    const setters = [...body.matchAll(/\b(set[A-Z]\w*|handleError)\s*\(/g)].filter((m) => m.index > a.index);
    const bad = [];
    for (const s of setters) {
      const seg = body.slice(Math.max(...marks.filter((i) => i < s.index)), s.index);
      const miss = [];
      if (!seqTests.some((t) => t(seg))) miss.push("seq");
      if (projTest && !projTest(seg)) miss.push(p.project);
      if (miss.length) bad.push(`${s[1]}(${miss.join("+")})`);
    }
    const parts = [];
    if (!refs.length) parts.push("bumps no request counter");
    if (!setters.length) parts.push("applies nothing after its await");
    if (bad.length) parts.push(`unguarded after an await: ${[...new Set(bad)].join(", ")}`);
    if (parts.length) out.push(`${where}: ${parts.join("; ")}`);
  }
  return out;
}