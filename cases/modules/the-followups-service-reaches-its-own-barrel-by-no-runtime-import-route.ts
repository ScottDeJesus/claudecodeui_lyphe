// protects: server/modules/followups/followups.service.ts, server/modules/followups/index.ts, server/modules/providers/list/claude/session-host/node-readopt.ts, server/modules/cerberus/fix/fix-facts.ts, server/modules/dispatcher/dispatcher-followups.module.ts, server/modules/websocket/services/chat-websocket.service.ts, server/modules/chat-commands/chat-commands.account.ts, server/modules
// writes: none
//
// The followups service must not be part of its own barrel's import graph: when it is the first module a process
// loads, every module on a loop back to followups/index.ts runs before the service body, and any top-level read of a
// service value there dies in the TDZ (the TEXT_MAX crash was one). The case walks every runtime import of server/ and
// shared/ from disk (import/export ... from, bare imports; type-only imports and dynamic import() calls left out,
// since neither runs at load time), then looks for a route from followups.service.ts to followups/index.ts. A route
// is BROKEN, naming each of the diagnosed places that lies on one, the count of server/modules files on such routes,
// and the shortest route.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const ROOTS = ["server", "shared"];
const SERVICE = "server/modules/followups/followups.service.ts";
const BARREL = "server/modules/followups/index.ts";
const PLACES = [
  "server/modules/providers/list/claude/session-host/node-readopt.ts",
  "server/modules/cerberus/fix/fix-facts.ts",
  "server/modules/dispatcher/dispatcher-followups.module.ts",
  "server/modules/websocket/services/chat-websocket.service.ts",
  "server/modules/chat-commands/chat-commands.account.ts",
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
  const known = new Set(files);
  const resolve = resolver(known);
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

function walk(start: string, next: (f: string) => Iterable<string>): Map<string, string | null> {
  const parent = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  while (queue.length) {
    const at = queue.shift() as string;
    for (const to of next(at)) if (!parent.has(to)) { parent.set(to, at); queue.push(to); }
  }
  return parent;
}

runCase(async () => {
  const graph = importGraph();
  if (!graph.has(SERVICE) || !graph.has(BARREL)) return broken(SERVICE + " or " + BARREL + " is not on disk where the walk looked");
  const reverse = new Map<string, Set<string>>();
  for (const [from, tos] of graph) for (const to of tos) { if (!reverse.has(to)) reverse.set(to, new Set()); reverse.get(to)!.add(from); }
  const forward = walk(SERVICE, (f) => graph.get(f) ?? []);
  if (!forward.has(BARREL)) return held("no runtime import route from " + SERVICE + " to " + BARREL + " (" + graph.size + " files walked; the service reaches " + forward.size + ")");
  const backward = walk(BARREL, (f) => reverse.get(f) ?? []);
  const onRoute = [...graph.keys()].filter((f) => forward.has(f) && backward.has(f));
  const failing = PLACES.filter((p) => onRoute.includes(p));
  const inModules = onRoute.filter((f) => f.startsWith(MODULES)).length;
  const route: string[] = [];
  for (let at: string | null | undefined = BARREL; at; at = forward.get(at)) route.unshift(at.replace(MODULES, ""));
  return broken((failing.length ? failing.join(", ") + " lie" : "none of the named files lies") + " on a runtime import route from " + SERVICE + " back to " + BARREL
    + "; server/modules: " + inModules + " files on such routes; shortest: " + route.join(" -> "));
});
