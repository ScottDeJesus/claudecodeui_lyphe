// protects: server/modules/git/git.routes.ts
// writes: none
// The real createGitRouter is mounted on 127.0.0.1:0 with every door it is handed (resolveProjectPathById, the file
// system, the AI runners) throwing one error whose message and stderr name an absolute server path. Each route the router
// declares is asked once. Held: no answer body names that path or any server path, and every route that reached the
// throwing door logged the error (it appears on the server's stdout/stderr). Broken names each route that leaked or did
// not log; a route that never reached the door is listed, not judged.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const GIT_ROUTES = path.join(ROOT, "server/modules/git/git.routes.ts");
const PATHY = /\/(home|tmp|opt|root|var|srv|mnt|usr|etc)\//;
const first = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 160);
const BODY = {
  project: "p", projectName: "p", projectId: "p", file: "a.txt", filePath: "a.txt", files: ["a.txt"], message: "m",
  branch: "b", newBranch: "b", commit: "HEAD", provider: "claude", remote: "origin",
};
const QUERY = "project=p&projectName=p&file=a.txt&commit=HEAD&branch=b&provider=claude";

runCase(async () => {
  const marker = `/home/case-leak-${process.pid}-${Date.now()}/secret-repo`;
  const pathError = () => {
    const e: any = new Error(`ENOENT: no such file or directory, open '${marker}/a.txt'`);
    e.code = "ENOENT";
    e.path = `${marker}/a.txt`;
    e.stderr = `fatal: cannot change to '${marker}': No such file or directory`;
    return e;
  };
  let captured = "";
  const outWrite = process.stdout.write.bind(process.stdout);
  const errWrite = process.stderr.write.bind(process.stderr);
  const restore = () => { (process.stdout as any).write = outWrite; (process.stderr as any).write = errWrite; };
  (process.stdout as any).write = (chunk: any) => { captured += String(chunk); return true; };
  (process.stderr as any).write = (chunk: any) => { captured += String(chunk); return true; };

  let server: any;
  try {
    let routes: any, express: any;
    try {
      routes = await import(pathToFileURL(GIT_ROUTES).href);
      express = (await import("express")).default;
    } catch (e: any) { restore(); return cannotRun("git.routes.ts or express would not load: " + first(e)); }

    let calls = 0;
    const thrower = () => { calls++; throw pathError(); };
    const fileSystem = new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : thrower) });
    const router = routes.createGitRouter({
      fileSystem, resolveProjectPathById: thrower, queryClaude: thrower, queryCursor: thrower,
    } as never);
    const app = express();
    app.use(express.json());
    app.use("/", router);
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;

    const asks: Array<[string, string]> = [];
    for (const layer of router.stack ?? []) {
      const route = layer.route;
      if (!route || typeof route.path !== "string") continue;
      const p = route.path.replace(/\{[^}]*\}/g, "").replace(/:(\w+)/g, "p").replace(/\*\w*/g, "p");
      for (const [m, on] of Object.entries(route.methods ?? {})) if (on && m !== "_all") asks.push([m.toUpperCase(), p]);
    }
    if (!asks.length) { restore(); return cannotRun("createGitRouter declared no routes to ask"); }

    const leaks: string[] = [];
    const unlogged: string[] = [];
    const unreached: string[] = [];
    let reached = 0;
    for (const [method, p] of asks) {
      const before = calls;
      const logFrom = captured.length;
      let status = 0, text = "";
      try {
        const res = await fetch(`${base}${p}?${QUERY}`, {
          method,
          headers: { "content-type": "application/json" },
          body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(BODY),
          signal: AbortSignal.timeout(20000),
        });
        status = res.status;
        text = await res.text();
      } catch (e: any) { unreached.push(`${method} ${p} (no answer: ${first(e)})`); continue; }
      const where = `${method} ${p}`;
      if (text.includes(marker) || PATHY.test(text)) { leaks.push(`${where} -> ${status} ${text.replace(/\s+/g, " ").slice(0, 120)}`); continue; }
      if (calls === before) { unreached.push(`${where} (${status})`); continue; }
      reached++;
      if (!captured.slice(logFrom).includes(marker)) unlogged.push(`${where} -> ${status}`);
    }
    restore();
    const tail = unreached.length ? `; not reaching the door: ${unreached.join(", ")}` : "";
    if (leaks.length || unlogged.length) {
      const parts = [];
      if (leaks.length) parts.push(`git.routes.ts answers name the server path on ${leaks.length} of ${asks.length} routes: ${leaks.join("; ")}`);
      if (unlogged.length) parts.push(`git.routes.ts logged no error for ${unlogged.join(", ")}`);
      return broken(parts.join(" | ") + tail);
    }
    if (!reached) return cannotRun(`no route of ${asks.length} reached a throwing door${tail}`);
    return held(`${reached} of ${asks.length} git routes met a path-naming error, each answered pathless and logged it${tail}`);
  } finally {
    restore();
    try { server?.closeAllConnections?.(); server?.close(); } catch {}
  }
});
