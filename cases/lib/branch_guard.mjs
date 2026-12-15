// branch_guard.mjs — judges a server file's guard on a git branch name, for the branch-guard cases.
//
// Reads the file with the repo's typescript: finds the branch validator the file calls (validateBranchName, else
// the first validate/assert/check/ensure…Branch… it calls), runs it — its own source in a vm when the file defines
// it, the module it imports it from otherwise — on names git must never read as a branch, and on plain branches.
// Then reads every ['checkout', …, <branch>] argv in the file and requires '--' after the branch.
// Nothing is written; the only process a validator may start here is git with the argv it builds (check-ref-format).

import childProcess from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import util from "node:util";
import vm from "node:vm";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ts = createRequire(path.join(ROOT, "package.json"))("typescript");

export const MUST_REFUSE = ["-f", "--force", ".", "..", "-p", "--merge", "--detach"];
export const MUST_ACCEPT = ["main", "feat/x"];
const NAME_RE = /^(validate|assert|check|ensure)\w*Branch\w*$/i;
const firstLine = (e) => String(e?.message ?? e).split("\n")[0];

function walk(node, visit) { visit(node); ts.forEachChild(node, (c) => walk(c, visit)); }

function declarations(sf) {
  const map = new Map();
  walk(sf, (n) => {
    if (ts.isFunctionDeclaration(n) && n.name) {
      if (!map.has(n.name.text)) map.set(n.name.text, n);
    } else if (ts.isVariableStatement(n)) {
      for (const d of n.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && !map.has(d.name.text)) map.set(d.name.text, n);
      }
    } else if (ts.isClassDeclaration(n) && n.name) {
      if (!map.has(n.name.text)) map.set(n.name.text, n);
    }
  });
  return map;
}

function importsOf(sf) {
  const m = new Map();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause) continue;
    const spec = st.moduleSpecifier.text;
    const nb = st.importClause.namedBindings;
    if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) m.set(el.name.text, { spec, imported: (el.propertyName ?? el.name).text });
    if (st.importClause.name) m.set(st.importClause.name.text, { spec, imported: "default" });
  }
  return m;
}

function calledNames(sf) {
  const names = [];
  walk(sf, (n) => { if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) names.push(n.expression.text); });
  return names;
}

function resolveSpec(fromFile, spec) {
  let base;
  if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith("@/")) base = path.join(ROOT, "server", spec.slice(2));
  else return null;
  const tries = [base, base.replace(/\.(m?js)$/, ".ts"), base + ".ts", base + ".js", path.join(base, "index.ts")];
  return tries.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) ?? null;
}

function spawnAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => childProcess.execFile(cmd, args, { cwd: opts.cwd ?? os.tmpdir(), encoding: "utf8" },
    (err, stdout, stderr) => (err ? reject(Object.assign(new Error(stderr || err.message), { code: err.code, stdout, stderr })) : resolve({ stdout, stderr }))));
}

function sandbox() {
  const { spawn, spawnSync, execFile, execFileSync } = childProcess;
  return { console, process, Buffer, URL, setTimeout, clearTimeout, spawnAsync, spawn, spawnSync, execFile, execFileSync,
    execFileAsync: util.promisify(execFile), promisify: util.promisify, path, fs, os };
}

function refused(out) {
  if (out.error) return true;
  const v = out.value;
  if (v === false) return true;
  return Boolean(v && typeof v === "object" && (v.valid === false || v.ok === false));
}

async function probe(getFn, add, branch) {
  for (let i = 0; i < 12; i++) {
    let out;
    try { out = { value: await getFn()(branch) }; } catch (e) { out = { error: e }; }
    const m = out.error?.name === "ReferenceError" && /^(\w+) is not defined/.exec(out.error.message);
    if (m && add && (await add(m[1]))) continue;
    return out;
  }
  return { error: new Error("the validator kept naming names it could not reach") };
}

function argvFaults(sf, rel) {
  const faults = [];
  let seen = 0;
  walk(sf, (n) => {
    if (!ts.isArrayLiteralExpression(n)) return;
    const els = n.elements;
    if (!els.length || !ts.isStringLiteralLike(els[0]) || els[0].text !== "checkout") return;
    const lit = els.map((e) => (ts.isStringLiteralLike(e) ? e.text : null));
    if (lit.some((t) => t === "-b" || t === "-B" || t === "--orphan")) return;
    const firstVar = lit.findIndex((t, i) => i > 0 && t === null);
    if (firstVar < 0) return;
    seen++;
    if (lit.indexOf("--") < firstVar) {
      const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      faults.push(`${rel}:${line} runs git ${n.getText(sf)} with no '--' after the branch`);
    }
  });
  if (!seen) faults.push(`${rel} holds no ['checkout', <branch>] argv to read`);
  return faults;
}

/** { cannot } when the file cannot be judged, else { wrong: [...], summary }. */
export async function judgeFile(rel, abs = path.join(ROOT, rel)) {
  const text = fs.readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const decls = declarations(sf);
  const imps = importsOf(sf);
  const wrong = argvFaults(sf, rel);
  const called = calledNames(sf);
  const name = called.includes("validateBranchName") ? "validateBranchName" : called.find((n) => NAME_RE.test(n));
  if (!name) return { wrong: [...wrong, `${rel} calls no branch validator`] };

  let getFn;
  let add = null;
  if (decls.has(name)) {
    const ctx = vm.createContext(sandbox());
    const included = new Set();
    add = async (n) => {
      const node = decls.get(n);
      if (node) {
        if (included.has(node)) return false;
        included.add(node);
        const src = node.getText(sf).replace(/^export\s+(default\s+)?/, "");
        const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
        vm.runInContext(js, ctx);
        return true;
      }
      const imp = imps.get(n);
      const file = imp && resolveSpec(abs, imp.spec);
      if (!file || n in ctx) return false;
      const mod = await import(pathToFileURL(file).href);
      ctx[n] = mod[imp.imported];
      return true;
    };
    await add(name);
    getFn = () => vm.runInContext(name, ctx);
  } else if (imps.has(name)) {
    const { spec, imported } = imps.get(name);
    const file = resolveSpec(abs, spec);
    if (!file) return { cannot: `${rel} imports ${name} from ${spec}, which was not found` };
    let mod;
    try { mod = await import(pathToFileURL(file).href); } catch (e) { return { cannot: `${spec} would not load: ${firstLine(e)}` }; }
    if (typeof mod[imported] !== "function") return { cannot: `${spec} exports no function ${imported}` };
    getFn = () => mod[imported];
  } else {
    return { cannot: `${rel} calls ${name} but neither defines nor imports it` };
  }

  for (const b of MUST_ACCEPT) {
    const out = await probe(getFn, add, b);
    if (out.error?.name === "ReferenceError") return { cannot: `${rel}'s ${name} could not run: ${firstLine(out.error)}` };
    if (refused(out)) wrong.push(`${rel}'s ${name} refuses the plain branch ${JSON.stringify(b)}`);
  }
  const through = [];
  for (const b of MUST_REFUSE) {
    const out = await probe(getFn, add, b);
    if (out.error?.name === "ReferenceError") return { cannot: `${rel}'s ${name} could not run: ${firstLine(out.error)}` };
    if (!refused(out)) through.push(JSON.stringify(b));
  }
  if (through.length) wrong.push(`${rel}'s ${name} lets ${through.join(", ")} through as a branch name`);
  return { wrong, summary: `${rel}: ${name} refuses ${MUST_REFUSE.join(" ")}, accepts ${MUST_ACCEPT.join(", ")}, and every checkout argv puts '--' after the branch` };
}