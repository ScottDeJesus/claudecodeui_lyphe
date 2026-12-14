// The taskmaster PRD routes join a name from the request onto <project>/.taskmaster/docs. A name carrying ../
// (in the GET route an encoded ..%2F, which Express decodes in the param) must be refused 400 before any read,
// spawn or write: found 2026-12-14 (card "TaskMaster GET /prd/:projectId/:fileName reads any file via an
// encoded ../"), when GET /prd returned the text of any readable file, POST /parse-prd handed any file to
// task-master and POST /apply-template wrote any file. POST /prd already refused such a name and must still.
// The plain names the PRD editor uses (.md and .txt, a space allowed) must still read, save, parse and apply.
//
// The real taskmaster router on a loopback port over a scratch project, with the real fs and a spawn stand-in
// that records its argv and closes 0 (no task-master runs). The outside file is a scratch file beside the project.
//
// protects: server/modules/taskmaster/taskmaster.routes.ts
// writes: none
import { EventEmitter } from "node:events";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

type Answer = { status: number; text: string; json: any };

async function mountRouter(t: { defer: (cleanup: () => unknown) => void }, project: string, spawned: string[][]) {
  const spawnProcess = (command: string, args: string[] = []) => {
    spawned.push([command, ...args]);
    const child: any = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { end() {}, write() {} };
    setImmediate(() => child.emit("close", 0));
    return child;
  };
  const { createTaskmasterRouter } = await import("../../server/modules/taskmaster/taskmaster.routes.ts");
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  app.use(
    "/api/taskmaster",
    createTaskmasterRouter({
      fileSystem: fs,
      fileSystemPromises: fsPromises,
      spawnProcess,
      resolveProjectPathById: (id: string) => (id === "p1" ? project : null),
      taskmasterService: {},
    } as any)
  );
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  t.defer(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address() as { port: number };
  return async (method: string, route: string, body?: unknown): Promise<Answer> => {
    const answer = await fetch(`http://127.0.0.1:${port}/api/taskmaster${route}`, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await answer.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: answer.status, text, json };
  };
}

const inside = (docs: string, p: string) => path.resolve(p).startsWith(docs + path.sep);
const exists = (p: string) => fs.existsSync(p);

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "taskmaster-prd-escape");
  const project = path.join(folder, "project");
  const docs = path.join(project, ".taskmaster", "docs");
  await fsPromises.mkdir(docs, { recursive: true });
  const SECRET = `outside-the-docs-folder-${process.pid}`;
  await fsPromises.writeFile(path.join(folder, "secret.txt"), SECRET);
  await fsPromises.writeFile(path.join(docs, "prd.txt"), "a plain prd");
  await fsPromises.writeFile(path.join(docs, "prd.md"), "# markdown prd");
  await fsPromises.writeFile(path.join(docs, "my notes.txt"), "text prd");
  const spawned: string[][] = [];
  const call = await mountRouter(t, project, spawned);
  const ESCAPE = "../../../secret.txt";
  const wrong: string[] = [];

  const read = await call("GET", `/prd/p1/${encodeURIComponent(ESCAPE)}`);
  if (read.status !== 400 || read.text.includes(SECRET)) {
    wrong.push(`GET /prd/:projectId/:fileName with ..%2F..%2F..%2Fsecret.txt answered ${read.status}${read.text.includes(SECRET) ? " carrying the outside file's text" : ""}, not 400`);
  }

  const save = await call("POST", "/prd/p1", { fileName: "../../../saved-outside.txt", content: "x" });
  if (save.status !== 400 || exists(path.join(folder, "saved-outside.txt"))) {
    wrong.push(`POST /prd with fileName ../../../saved-outside.txt answered ${save.status}${exists(path.join(folder, "saved-outside.txt")) ? " and wrote outside docs" : ""}, not 400`);
  }

  const before = spawned.length;
  const parse = await call("POST", "/parse-prd/p1", { fileName: ESCAPE });
  const outsideSpawn = spawned.slice(before).filter((argv) => argv.some((a) => a.includes(path.sep) && !inside(docs, a) && path.resolve(a).startsWith(folder)));
  if (parse.status !== 400 || outsideSpawn.length > 0) {
    wrong.push(`POST /parse-prd with fileName ${ESCAPE} answered ${parse.status}${outsideSpawn.length ? ` and spawned ${outsideSpawn[0].join(" ")}` : ""}, not 400`);
  }

  const target = path.join(folder, "template-outside.txt");
  const apply = await call("POST", "/apply-template/p1", { templateId: "web-app", fileName: "../../../template-outside.txt" });
  if (apply.status !== 400 || exists(target)) {
    wrong.push(`POST /apply-template with fileName ../../../template-outside.txt answered ${apply.status}${exists(target) ? " and wrote the file outside docs" : ""}, not 400`);
  }

  // The guard must not cost the plain names the PRD editor uses (c-2641: .md opened, .txt saved).
  for (const [name, text] of [["prd.md", "# markdown prd"], ["my notes.txt", "text prd"]]) {
    const r = await call("GET", `/prd/p1/${encodeURIComponent(name)}`);
    if (r.status !== 200 || r.json?.content !== text) wrong.push(`GET /prd/:projectId/${name} (a plain name) answered ${r.status}, not 200 with its text`);
  }
  const plainSave = await call("POST", "/prd/p1", { fileName: "saved.txt", content: "saved body" });
  if (plainSave.status !== 200 || !exists(path.join(docs, "saved.txt"))) wrong.push(`POST /prd saved.txt (a plain name) answered ${plainSave.status}, not 200 into docs`);
  const plainBefore = spawned.length;
  const plainParse = await call("POST", "/parse-prd/p1", { fileName: "prd.md" });
  const plainRan = spawned.slice(plainBefore).find((argv) => argv.includes("parse-prd"));
  if (plainParse.status !== 200 || !plainRan || !plainRan.includes(path.join(docs, "prd.md"))) wrong.push(`POST /parse-prd prd.md (a plain name) answered ${plainParse.status}, spawned ${plainRan ? plainRan.join(" ") : "nothing"}`);
  const plainApply = await call("POST", "/apply-template/p1", { templateId: "web-app", fileName: "from-template.md" });
  const made = path.join(docs, "from-template.md");
  if (plainApply.status !== 200 || !exists(made) || !fs.readFileSync(made, "utf8").includes("Product Requirements Document")) wrong.push(`POST /apply-template from-template.md (a plain name) answered ${plainApply.status}, not 200 writing docs/from-template.md`);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("GET /prd (..%2F), POST /prd, POST /parse-prd and POST /apply-template each answered 400 to a ../ name with nothing read, spawned or written outside docs; plain prd.md, 'my notes.txt', saved.txt and from-template.md each answered 200 inside docs");
});
