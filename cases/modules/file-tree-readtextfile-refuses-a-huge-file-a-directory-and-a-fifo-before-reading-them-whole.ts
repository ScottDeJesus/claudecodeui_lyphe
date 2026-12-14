// protects: server/modules/file-tree/file-tree.service.ts
// writes: none
// GET /api/file-tree/projects/:id/file is answered by the File Tree service's readTextFile. Built here on a scratch project
// with the real filesystem adapter (its whole-file read spied), it must stat first: a 600 MB file is refused 413/422 and a
// directory and a FIFO are refused 400, none of them read whole, while a small text file still answers its content.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = process.env.FILE_TREE_SERVICE_FILE || path.join(ROOT, "server/modules/file-tree/file-tree.service.ts");
const BIG_BYTES = 600 * 1024 * 1024; // sparse: past V8's string limit, far past any sane ceiling, no disk spent
const HANG_MS = 5000;
const SMALL_TEXT = "# PRD\nhello\n";
const first = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 160);

runCase(async (t: any) => {
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e: any) { return cannotRun("file-tree.service.ts would not load: " + first(e)); }
  if (typeof mod.createFileTreeService !== "function") return cannotRun("file-tree.service.ts exports no createFileTreeService");

  const dir = fs.realpathSync(await scratchDir(t, "file-tree-read"));
  fs.writeFileSync(path.join(dir, "small.md"), SMALL_TEXT);
  const fd = fs.openSync(path.join(dir, "big.log"), "w");
  fs.ftruncateSync(fd, BIG_BYTES);
  fs.closeSync(fd);
  fs.mkdirSync(path.join(dir, "folder"));
  try { execFileSync("mkfifo", [path.join(dir, "pipe")]); }
  catch (e: any) { return cannotRun("mkfifo would not make a FIFO: " + first(e)); }

  const guarded = new Set(["big.log", "folder", "pipe"]);
  const wholeReads: string[] = [];
  const fsp = fs.promises;
  const refused = (what: string) => async () => { throw new Error("case: the service asked to " + what); };
  const fileSystem: any = {
    access: (p: string) => fsp.access(p),
    stat: (p: string) => fsp.stat(p),
    lstat: (p: string) => fsp.lstat(p),
    realpath: (p: string) => fsp.realpath(p),
    openDirectory: async function* (p: string) { yield* await fsp.opendir(p); },
    // The spy: a whole read of a guarded entry is recorded and answered with an error, never performed.
    readTextFile: async (p: string) => {
      if (guarded.has(path.basename(p))) {
        wholeReads.push(path.basename(p));
        throw Object.assign(new Error("case: the whole file was read"), { code: "ECASEWHOLEREAD" });
      }
      return fsp.readFile(p, "utf8");
    },
    createReadStream: (p: string, range: any) => fs.createReadStream(p, range),
    statExact: (p: string) => fsp.stat(p, { bigint: true }),
    writeTextFile: refused("write a file"), makeDirectory: refused("make a directory"), rename: refused("rename"),
    removeDirectory: refused("remove a directory"), unlink: refused("unlink"), copyFile: refused("copy"), openExclusive: refused("open for writing"),
  };
  let service: any;
  try {
    service = mod.createFileTreeService({
      fileSystem,
      projects: { getProjectPathById: async () => dir },
      workspace: { rootPath: dir, validatePath: async (p: string) => ({ valid: true, resolvedPath: p }) },
      resolveMimeType: () => "text/plain",
      fileSystemConcurrency: 4,
      logger: { error: () => {} },
    });
  } catch (e: any) { return cannotRun("createFileTreeService would not build on a scratch project: " + first(e)); }

  async function ask(name: string) {
    let timer: any;
    const hang = new Promise((resolve) => { timer = setTimeout(() => resolve({ hung: true }), HANG_MS); timer.unref?.(); });
    try {
      const r: any = await Promise.race([service.readTextFile("case-project", name).then((value: any) => ({ value })), hang]);
      return r;
    } catch (e: any) {
      return { status: e?.statusCode ?? e?.status, code: e?.code, message: first(e) };
    } finally { clearTimeout(timer); }
  }
  const said = (r: any) => r.hung ? "hung " + HANG_MS + " ms" : r.value ? "answered 200 with content" : (r.status ?? "no status") + " " + (r.code ?? "") + " (" + r.message + ")";

  const small: any = await ask("small.md");
  if (!small.value || small.value.content !== SMALL_TEXT) {
    return cannotRun("a 13-byte small.md did not read back through readTextFile (" + said(small) + ") — the scratch project is not readable, nothing about the guard is known");
  }
  const wrong: string[] = [];
  const big: any = await ask("big.log");
  if (wholeReads.includes("big.log")) wrong.push("a 600 MB file was read whole (" + said(big) + ")");
  else if (![413, 422].includes(big.status)) wrong.push("a 600 MB file was not refused 413/422: " + said(big));
  const folder: any = await ask("folder");
  if (wholeReads.includes("folder")) wrong.push("a directory reached the whole-file read (" + said(folder) + ")");
  else if (folder.status !== 400 || /EISDIR/.test(folder.message ?? "")) wrong.push("a directory was not refused 400 NOT_A_REGULAR_FILE: " + said(folder));
  const pipe: any = await ask("pipe");
  if (wholeReads.includes("pipe")) wrong.push("a FIFO reached the whole-file read (" + said(pipe) + ")");
  else if (pipe.status !== 400) wrong.push("a FIFO was not refused 400 NOT_A_REGULAR_FILE: " + said(pipe));
  if (wrong.length) return broken("file-tree.service.ts readTextFile: " + wrong.join("; "));
  return held("file-tree.service.ts readTextFile: 600 MB file " + big.status + ", directory 400, FIFO 400, none read whole; small.md answers its content");
});
