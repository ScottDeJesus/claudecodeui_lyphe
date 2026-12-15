// protects: server/modules/projects/services/project-clone.service.ts, server/modules/agent/agent.routes.ts
// writes: none
// Card b-153: the wizard's clone (project-clone.service.ts) and the agent's clone (agent.routes.ts cloneGitHubRepo)
// were two copies of the clone-with-token step, and only the agent's handed the token over safely (a one-shot
// credential.helper through GIT_CONFIG_COUNT/KEY/VALUE, the token in the environment only). The cure keeps that
// environment in ONE server module both import. Read from disk: neither file builds a credential.helper or GIT_CONFIG_
// environment of its own, and a module imported by both holds the credential.helper.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SERVER = path.join(ROOT, "server");
const FILES = ["server/modules/projects/services/project-clone.service.ts", "server/modules/agent/agent.routes.ts"];
const INLINE = /credential\.helper|GIT_CONFIG_(COUNT|KEY_\d|VALUE_\d)/;

function resolveImport(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SERVER, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const stem = base.replace(/\.(js|mjs|ts)$/, "");
  for (const c of [stem + ".ts", stem + ".js", stem + ".mjs", path.join(stem, "index.ts"), path.join(stem, "index.js")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function importsOf(file: string, text: string): Set<string> {
  const found = new Set<string>();
  const re = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const hit = resolveImport(file, m[1]);
    if (hit) found.add(hit);
  }
  return found;
}

runCase(async () => {
  const wrong: string[] = [];
  const imported: Set<string>[] = [];
  for (const rel of FILES) {
    const file = path.join(ROOT, rel);
    let text: string;
    try { text = fs.readFileSync(file, "utf8"); }
    catch (e: any) { return cannotRun(`${rel} would not read: ${String(e?.message ?? e).split("\n")[0]}`); }
    const lines = text.split("\n").map((l, i) => [i + 1, l] as const).filter(([, l]) => INLINE.test(l)).map(([n]) => n);
    if (lines.length) wrong.push(`${rel} builds its own credential-helper environment (line ${lines.join(", ")})`);
    imported.push(importsOf(file, text));
  }
  const shared = [...imported[0]].filter((f) => imported[1].has(f) && /credential\.helper/.test(fs.readFileSync(f, "utf8")));
  if (!shared.length) wrong.push(`no module imported by both ${FILES[0]} and ${FILES[1]} holds the credential.helper environment`);
  if (wrong.length) return broken(wrong.join("; "));
  return held(`neither file builds its own credential-helper environment; both import ${shared.map((f) => path.relative(ROOT, f)).join(", ")}`);
});
