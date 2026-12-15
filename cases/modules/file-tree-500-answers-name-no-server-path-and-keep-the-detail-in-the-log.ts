// protects: server/modules/file-tree/file-tree-route-handler.ts, server/modules/file-tree/file-tree-errors.ts, server/modules/file-tree/file-tree.service.ts, server/modules/file-tree/file-line-patch.ts, server/modules/file-tree/file-line-index.ts, server/modules/git/git.routes.ts
// writes: none
// createRouteHandler is the File Tree module's one HTTP error boundary. Each diagnosed place is driven here on a scratch
// project with the real filesystem until it throws a real Node error whose message names a server path (ENOTDIR through a
// file, EISDIR on a directory); that error is then answered by the real createRouteHandler. Held: no answer's body names a
// server path, and a 500 still hands the error itself to logger.error. git.routes.ts is a flagged look-alike left for its
// own card: here it may only not grow past its 11 known raw `error.message` 500s.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FT = process.env.FILE_TREE_DIR || path.join(ROOT, "server/modules/file-tree");
const GIT_ROUTES = path.join(ROOT, "server/modules/git/git.routes.ts");
const GIT_RAW_500_KNOWN = 11;
const PATHY = /\/(home|tmp|opt|root|var|srv|mnt|usr|etc)\//;
const first = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 160);
const load = (file: string) => import(pathToFileURL(path.join(FT, file)).href);

runCase(async (t: any) => {
  let handlerMod: any, errorsMod: any, indexMod: any, patchMod: any, serviceMod: any;
  try {
    [handlerMod, errorsMod, indexMod, patchMod, serviceMod] = await Promise.all([
      load("file-tree-route-handler.ts"), load("file-tree-errors.ts"), load("file-line-index.ts"),
      load("file-line-patch.ts"), load("file-tree.service.ts"),
    ]);
  } catch (e: any) { return cannotRun("a File Tree module would not load: " + first(e)); }

  const dir = fs.realpathSync(await scratchDir(t, "file-tree-500"));
  const file = path.join(dir, "a.txt");
  const folder = path.join(dir, "src");
  fs.writeFileSync(file, "x\n");
  fs.mkdirSync(folder);
  const fsp = fs.promises;
  const refused = (what: string) => async () => { throw new Error("case: the code asked to " + what); };
  const realFs: any = {
    access: (p: string) => fsp.access(p),
    stat: (p: string) => fsp.stat(p),
    lstat: (p: string) => fsp.lstat(p),
    realpath: (p: string) => fsp.realpath(p),
    openDirectory: async function* (p: string) { yield* await fsp.opendir(p); },
    readTextFile: (p: string) => fsp.readFile(p, "utf8"),
    writeTextFile: refused("write a whole file"),
    makeDirectory: async (p: string, recursive: boolean) => { await fsp.mkdir(p, { recursive }); },
    rename: refused("rename"), removeDirectory: refused("remove a directory"), copyFile: refused("copy"),
    unlink: (p: string) => fsp.unlink(p),
    createReadStream: (p: string, range: any) => fs.createReadStream(p, range),
    statExact: (p: string) => fsp.stat(p, { bigint: true }),
    // The writer's temporary file, opened where Node must answer ENOTDIR with the path in its message.
    openExclusive: (_p: string, mode: number) => fsp.open(path.join(file, "tmp"), "wx", mode),
  };

  const thrown = async (run: () => Promise<unknown>) => {
    try { await run(); return null; } catch (e) { return e; }
  };
  const places: Array<[string, () => Promise<unknown>]> = [
    ["file-tree-route-handler.ts (a raw ENOTDIR)", () => fsp.open(path.join(file, "b"))],
    ["file-tree-errors.ts (mapFileSystemError with the edit table)", async () => {
      const raw = await thrown(() => fsp.open(path.join(file, "b")));
      errorsMod.mapFileSystemError(raw, errorsMod.EDIT_PATH_FILE_SYSTEM_ERRORS);
    }],
    ["file-tree.service.ts (createWorkspaceFolder through a file)", () => serviceMod.createFileTreeService({
      fileSystem: realFs,
      projects: { getProjectPathById: async () => dir },
      workspace: { rootPath: dir, validatePath: async (p: string) => ({ valid: true, resolvedPath: p }) },
      resolveMimeType: () => "text/plain",
      fileSystemConcurrency: 4,
      logger: { error: () => {} },
    }).createWorkspaceFolder(path.join(file, "new"))],
    ["file-line-index.ts (fileShape of a path through a file)", () => indexMod.createFileLineIndex(realFs).fileShape(path.join(file, "x"), "r1")],
    ["file-line-patch.ts (writeLinePatch whose temporary file cannot open)", () => patchMod.writeLinePatch(
      { fileSystem: realFs, lineIndex: indexMod.createFileLineIndex(realFs) },
      { realPath: file, mode: 0o644, baseRev: "r1", currentRev: async () => "r1" },
      { path: "a.txt", baseRev: "r1", startLine: 1, deleteCount: 0, lines: ["y"] },
    )],
  ];

  const leaks: string[] = [];
  const unreached: string[] = [];
  for (const [place, run] of places) {
    const error: any = await thrown(run);
    if (error === null) { unreached.push(place + " threw nothing"); continue; }
    const named = String(error?.message ?? "").includes(dir);
    const logged: unknown[] = [];
    const response: any = {
      statusCode: 0, body: undefined,
      status(code: number) { response.statusCode = code; return response; },
      json(body: unknown) { response.body = body; return response; },
    };
    const handler = handlerMod.createRouteHandler(() => { throw error; }, { error: (_m: string, e: unknown) => logged.push(e) });
    await handler({} as any, response, () => {});
    const body = JSON.stringify(response.body ?? null);
    if (!named && response.statusCode === 500 && !PATHY.test(body)) {
      unreached.push(place + " threw an error naming no path (" + first(error) + ")");
      continue;
    }
    if (body.includes(dir) || PATHY.test(body)) {
      leaks.push(place + " -> " + response.statusCode + " " + body.slice(0, 140));
    } else if (response.statusCode >= 500 && !logged.includes(error)) {
      leaks.push(place + " -> " + response.statusCode + " pathless, but the error never reached logger.error");
    }
  }

  let gitRaw = 0;
  try {
    gitRaw = (fs.readFileSync(GIT_ROUTES, "utf8").match(/status\(500\)\.json\(\{\s*error:\s*error\.message\s*\}\)/g) || []).length;
  } catch (e: any) { return cannotRun("git.routes.ts would not read: " + first(e)); }
  if (gitRaw > GIT_RAW_500_KNOWN) {
    leaks.push(`git.routes.ts -> ${gitRaw} raw error.message 500s, past the ${GIT_RAW_500_KNOWN} known`);
  }

  if (leaks.length) return broken("a 500 names the server path: " + leaks.join("; "));
  if (unreached.length) return cannotRun("could not reach: " + unreached.join("; "));
  return held(`5 File Tree places answered pathless through createRouteHandler, each 500 logged; git.routes.ts holds ${gitRaw} raw 500s, none new`);
});