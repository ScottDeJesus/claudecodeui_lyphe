// protects: server/modules/file-tree/file-tree-route-handler.ts, server/modules/git/git.routes.ts
// writes: none
// The pathless 500 is one shared seam, not a File Tree private: file-tree-route-handler.ts and git.routes.ts must each import
// the same named binding from one module outside server/modules/file-tree and server/modules/git whose source answers a
// 500. And File Tree keeps its answer: its real createRouteHandler, handed an error naming a server path, answers 500 with
// no path in the body and hands that very error to its logger.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FT_HANDLER = path.join(ROOT, "server/modules/file-tree/file-tree-route-handler.ts");
const GIT_ROUTES = path.join(ROOT, "server/modules/git/git.routes.ts");
const OWN = [path.join(ROOT, "server/modules/file-tree") + path.sep, path.join(ROOT, "server/modules/git") + path.sep];
const PATHY = /\/(home|tmp|opt|root|var|srv|mnt|usr|etc)\//;
const first = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 160);

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "server", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  const bare = base.replace(/\.(js|ts|mjs)$/, "");
  for (const c of [base, bare + ".ts", bare + ".js", path.join(bare, "index.ts"), path.join(bare, "index.js")]) {
    try { if (fs.statSync(c).isFile()) return c; } catch {}
  }
  return null;
}

function valueImports(file: string, src: string): Map<string, string> {
  const out = new Map<string, string>(); // "resolved#name" -> spec
  for (const m of src.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    if (m[1]) continue;
    const target = resolveSpec(file, m[3]);
    if (!target) continue;
    for (const raw of m[2].split(",")) {
      const name = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
      if (name && !raw.trim().startsWith("type ")) out.set(`${target}#${name}`, m[3] + " " + name);
    }
  }
  return out;
}

runCase(async () => {
  let ftSrc: string, gitSrc: string;
  try { ftSrc = fs.readFileSync(FT_HANDLER, "utf8"); gitSrc = fs.readFileSync(GIT_ROUTES, "utf8"); }
  catch (e: any) { return cannotRun("a route file would not read: " + first(e)); }
  const wrong: string[] = [];

  const ft = valueImports(FT_HANDLER, ftSrc);
  const git = valueImports(GIT_ROUTES, gitSrc);
  const shared = [...ft.keys()].filter((k) => {
    if (!git.has(k)) return false;
    const file = k.split("#")[0];
    if (OWN.some((o) => file.startsWith(o))) return false;
    try { return /status\(\s*500\s*\)/.test(fs.readFileSync(file, "utf8")); } catch { return false; }
  });
  if (!shared.length) {
    wrong.push("file-tree-route-handler.ts and git.routes.ts import no common helper that answers a 500 from outside their modules "
      + `(file-tree-route-handler.ts writes its own 500: ${/status\(\s*500\s*\)/.test(ftSrc)}; git.routes.ts imports ${[...git.values()].length} value bindings, none shared with File Tree's)`);
  }

  let handlerMod: any;
  try { handlerMod = await import(pathToFileURL(FT_HANDLER).href); }
  catch (e: any) { return cannotRun("file-tree-route-handler.ts would not load: " + first(e)); }
  const marker = `/home/case-leak-${process.pid}/secret/a.txt`;
  const error = new Error(`ENOTDIR: not a directory, open '${marker}'`);
  const logged: unknown[] = [];
  const response: any = {
    statusCode: 0, body: undefined,
    status(code: number) { response.statusCode = code; return response; },
    json(body: unknown) { response.body = body; return response; },
  };
  const handler = handlerMod.createRouteHandler(() => { throw error; }, { error: (_m: string, e: unknown) => logged.push(e), warn() {}, info() {} });
  await handler({} as any, response, () => {});
  const body = JSON.stringify(response.body ?? null);
  if (response.statusCode !== 500) wrong.push(`file-tree-route-handler.ts answered ${response.statusCode}, not 500`);
  if (body.includes(marker) || PATHY.test(body)) wrong.push(`file-tree-route-handler.ts's 500 names the path: ${body.slice(0, 120)}`);
  if (!logged.includes(error)) wrong.push("file-tree-route-handler.ts never handed the error to its logger");

  if (wrong.length) return broken(wrong.join("; "));
  return held(`both files import ${shared.map((k) => path.relative(ROOT, k.split("#")[0]) + "#" + k.split("#")[1]).join(", ")}; File Tree answers 500 pathless and logs the error`);
});
