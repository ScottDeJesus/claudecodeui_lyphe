// protects: server/index.ts, server/modules/kanban/kanban-attachments.service.ts, server/modules/cerberus/fix/fix-facts.ts, server/modules/providers/list/claude/session-host/node-readopt.ts, server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts, server/modules/memory-intake/memory.service.ts, server/modules
// writes: none
//
// No runtime import loop in server/: ES modules start a loop at whichever member loads first, so its partners run
// their top-level code before its own exports exist, and a top-level read there dies in the TDZ (loading
// kanban-attachments.service.ts first died on ATTACHMENT_MAX_BYTES). The case walks every runtime import of server/
// and shared/ from disk (import/export ... from, bare imports; type-only imports and dynamic import() left out, since
// neither runs at load time), finds the strongly connected parts (Tarjan), and keeps those holding a server/ file.
// Any such loop is BROKEN, naming each diagnosed place that sits on one, the loops' sizes and one route through a place.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const ROOTS = ["server", "shared"];
const PLACES = [
  "server/modules/kanban/kanban-attachments.service.ts",
  "server/modules/cerberus/fix/fix-facts.ts",
  "server/modules/providers/list/claude/session-host/node-readopt.ts",
  "server/index.ts",
  "server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts",
  "server/modules/memory-intake/memory.service.ts",
];
const MODULES = "server/modules/";
const SOURCE = /\.(ts|tsx|js|mjs|mts)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", "dist-server", "dist-server.next", ".git"]);
const FROM_CLAUSE = /(?:^|[\n;])\s*(?:import|export)\s+([\w*{},\s$]*?)\s*from\s*["']([^"']+)["']/g;
const BARE_IMPORT = /(?:^|[\n;])\s*import\s*["']([^"']+)["']/g;

function listSources(rel: string, out: string[]): string[] {
  const abs = path.join(REPO, rel);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const child = rel + "/" + entry.name;
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) listSources(child, out); }
    else if (SOURCE.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(child);
  }
  return out;
}

function typeOnly(clause: string): boolean {
  const c = clause.trim();
  if (/^type\s/.test(c)) return true;
  if (c.startsWith("{") && c.endsWith("}")) {
    const specs = c.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
    return specs.length > 0 && specs.every((s) => /^type\s/.test(s));
  }
  return false;
}

function resolver(files: Set<string>) {
  return (from: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = "server/" + spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    else return null;
    const tries = [base, base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".tsx"), base.replace(/\.mjs$/, ".mts"),
      base + ".ts", base + ".js", base + "/index.ts", base + "/index.js"];
    return tries.find((p) => files.has(p)) ?? null;
  };
}

function importGraph(): Map<string, Set<string>> {
  const files = ROOTS.flatMap((root) => listSources(root, []));
  const resolve = resolver(new Set(files));
  const graph = new Map<string, Set<string>>();
  for (const file of files) {
    const text = fs.readFileSync(path.join(REPO, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, "");
    const targets = new Set<string>();
    for (const m of text.matchAll(FROM_CLAUSE)) {
      if (typeOnly(m[1])) continue;
      const to = resolve(file, m[2]);
      if (to) targets.add(to);
    }
    for (const m of text.matchAll(BARE_IMPORT)) {
      const to = resolve(file, m[1]);
      if (to) targets.add(to);
    }
    graph.set(file, targets);
  }
  return graph;
}

function loops(graph: Map<string, Set<string>>): string[][] {
  let next = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  const visit = (v: string): void => {
    index.set(v, next); low.set(v, next); next++;
    stack.push(v); onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const part: string[] = [];
      let w: string;
      do { w = stack.pop()!; onStack.delete(w); part.push(w); } while (w !== v);
      if (part.length > 1 || graph.get(v)?.has(v)) out.push(part);
    }
  };
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return out;
}

function routeThrough(start: string, part: Set<string>, graph: Map<string, Set<string>>): string[] {
  const parent = new Map<string, string>();
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const at = queue.shift() as string;
    for (const to of graph.get(at) ?? []) {
      if (!part.has(to)) continue;
      if (to === start) {
        const r: string[] = [];
        for (let x: string | undefined = at; x !== undefined; x = parent.get(x)) r.unshift(x);
        r.push(start);
        return r;
      }
      if (!seen.has(to)) { seen.add(to); parent.set(to, at); queue.push(to); }
    }
  }
  return [start];
}

runCase(async () => {
  const graph = importGraph();
  const missing = PLACES.filter((p) => !graph.has(p));
  if (missing.length) return broken(missing.join(", ") + ": not on disk where the walk looked");
  const found = loops(graph).filter((part) => part.some((f) => f.startsWith("server/"))).sort((a, b) => b.length - a.length);
  if (!found.length) return held("no runtime import loop in server/ (" + graph.size + " files walked); none of the " + PLACES.length + " diagnosed places sits on one");
  const failing = PLACES.filter((p) => found.some((part) => part.includes(p)));
  let route = "";
  if (failing.length) {
    const part = found.find((x) => x.includes(failing[0]))!;
    route = "; e.g. " + routeThrough(failing[0], new Set(part), graph).map((f) => f.replace(MODULES, "")).join(" -> ");
  }
  return broken((failing.length ? failing.join(", ") + " sit on a runtime import loop" : "none of the diagnosed places sits on a loop")
    + "; server/ holds " + found.length + " loop(s) of " + found.map((x) => x.length).join(", ") + " files" + route);
});
