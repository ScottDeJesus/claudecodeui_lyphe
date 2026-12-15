// The commands router reads custom slash commands from ~/.claude/commands and the project's .claude/commands.
// Found 2026-12-14 (card "Commands execute route trusts the client's projectPath and follows symlinks"): POST
// /execute and POST /list took the project folder straight from the request body, checked containment on
// path.resolve strings, not fs.realpath, and took any extension, so a symlink to /etc/hostname answered 200
// with its text, a .txt answered 200, and any <dir>/.claude/commands could be named as the project.
// The project folder must come from a project the account owns (resolveProjectPathById), the check must run on
// realpath, and only .md is a command; the plain .md commands of the user folder and the owned project must
// still list and execute.
//
// The real router on a loopback port two ways: built by createCommandsRouter over a scratch home and a scratch
// project "p1", and as index.ts exports it (the live projects store, read only) for a stranger folder.
//
// protects: server/modules/commands/commands.routes.ts, server/modules/commands/index.ts, server/modules/commands/commands.module.ts
// writes: none
import fsPromises from "node:fs/promises";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

type T = { defer: (cleanup: () => unknown) => void };
type Answer = { status: number; text: string };

async function mount(t: T, router: any) {
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  app.use("/api/commands", router);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  t.defer(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address() as { port: number };
  return async (route: string, body: unknown): Promise<Answer> => {
    const answer = await fetch(`http://127.0.0.1:${port}/api/commands${route}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: answer.status, text: await answer.text() };
  };
}

runCase(async (t: T) => {
  const folder: string = await scratchDir(t, "commands-path-guard");
  const SECRET = `outside-the-commands-folders-${process.pid}`;
  const secretFile = path.join(folder, "secret.txt");
  await fsPromises.writeFile(secretFile, `---\ndescription: ${SECRET}\n---\n${SECRET}\n`);
  const home = path.join(folder, "home");
  const userDir = path.join(home, ".claude", "commands");
  const project = path.join(folder, "project");
  const projectDir = path.join(project, ".claude", "commands");
  const stranger = path.join(folder, "stranger");
  const strangerDir = path.join(stranger, ".claude", "commands");
  for (const dir of [userDir, projectDir, strangerDir]) await fsPromises.mkdir(dir, { recursive: true });
  await fsPromises.writeFile(path.join(userDir, "mine.md"), "user command $ARGUMENTS");
  await fsPromises.writeFile(path.join(userDir, "notes.txt"), `${SECRET} in a user txt`);
  await fsPromises.symlink(secretFile, path.join(userDir, "user-link.md"));
  await fsPromises.writeFile(path.join(projectDir, "proj.md"), "project command $ARGUMENTS");
  await fsPromises.writeFile(path.join(projectDir, "proj-notes.txt"), `${SECRET} in a project txt`);
  await fsPromises.symlink(secretFile, path.join(projectDir, "proj-link.md"));
  await fsPromises.writeFile(path.join(strangerDir, "stranger.md"), `${SECRET} from a stranger folder`);

  const wrong: string[] = [];
  const owned = { projectId: "p1", projectPath: project };
  const refused = (a: Answer) => a.status >= 400 && a.status < 500 && !a.text.includes(SECRET);
  const run = (call: any, file: string, context: unknown) =>
    call("/execute", { commandName: "/case-probe", commandPath: file, rawArgs: "hi", context });

  const { createCommandsRouter } = await import("../../server/modules/commands/commands.routes.ts");
  const call = await mount(t, createCommandsRouter({
    fileSystem: fsPromises,
    homeDirectory: () => home,
    appRoot: folder,
    models: {},
    engineCatalog: async () => [],
    resolveProjectPathById: (id: string) => (id === "p1" ? project : null),
    runtime: { uptime: () => 1, memoryUsage: process.memoryUsage, version: process.version, platform: process.platform, pid: process.pid },
  } as any));

  const EXEC = "commands.routes.ts POST /execute";
  const refusals: [string, string, unknown][] = [
    ["a .md symlink in the user folder pointing outside", path.join(userDir, "user-link.md"), owned],
    ["a .txt in the user folder", path.join(userDir, "notes.txt"), owned],
    ["a .md symlink in the owned project's folder pointing outside", path.join(projectDir, "proj-link.md"), owned],
    ["a .txt in the owned project's folder", path.join(projectDir, "proj-notes.txt"), owned],
    ["a stranger folder named as context.projectPath", path.join(strangerDir, "stranger.md"), { projectPath: stranger }],
    ["a stranger folder as projectPath beside the owned projectId", path.join(strangerDir, "stranger.md"), { projectId: "p1", projectPath: stranger }],
  ];
  for (const [what, file, context] of refusals) {
    const a = await run(call, file, context);
    if (!refused(a)) wrong.push(`${EXEC}: ${what} answered ${a.status}${a.text.includes(SECRET) ? " carrying the outside text" : ""}, not refused`);
  }
  for (const [what, file, context, text] of [
    ["the user folder's mine.md", path.join(userDir, "mine.md"), owned, "user command hi"],
    ["the user folder's mine.md with no project", path.join(userDir, "mine.md"), {}, "user command hi"],
    ["the owned project's proj.md", path.join(projectDir, "proj.md"), owned, "project command hi"],
  ] as [string, string, unknown, string][]) {
    const a = await run(call, file, context);
    if (a.status !== 200 || !a.text.includes(text)) wrong.push(`${EXEC}: ${what} (a plain command) answered ${a.status}, not 200 with "${text}"`);
  }

  const LIST = "commands.routes.ts POST /list";
  for (const [what, body] of [
    ["a stranger projectPath", { projectPath: stranger }],
    ["a stranger projectPath beside the owned projectId", { projectId: "p1", projectPath: stranger }],
  ] as [string, unknown][]) {
    const a = await call("/list", body);
    if (a.text.includes(strangerDir) || a.text.includes(SECRET)) wrong.push(`${LIST}: ${what} answered ${a.status} listing the stranger folder's commands`);
  }
  const list = await call("/list", owned);
  if (list.status !== 200 || !list.text.includes(path.join(projectDir, "proj.md")) || !list.text.includes(path.join(userDir, "mine.md"))) {
    wrong.push(`${LIST}: the owned project answered ${list.status} without proj.md and mine.md listed`);
  }
  if (list.text.includes(SECRET) || list.text.includes("user-link") || list.text.includes("proj-link")) {
    wrong.push(`${LIST}: the owned project's list carries a .md symlink pointing outside${list.text.includes(SECRET) ? " with the outside text" : ""}`);
  }

  const INDEX = "index.ts commandsRoutes (as mounted, live projects store)";
  let mounted: any = null;
  try {
    mounted = (await import("../../server/modules/commands/index.ts")).commandsRoutes;
  } catch (error: any) {
    wrong.push(`${INDEX}: would not import — ${String(error?.message ?? error).split("\n")[0]}`);
  }
  if (mounted) {
    const live = await mount(t, mounted);
    for (const context of [{ projectPath: stranger }, { projectId: `no-such-project-${process.pid}`, projectPath: stranger }]) {
      const a = await run(live, path.join(strangerDir, "stranger.md"), context);
      if (!refused(a)) wrong.push(`${INDEX}: POST /execute of a stranger folder's command with context ${JSON.stringify(Object.keys(context))} answered ${a.status}${a.text.includes(SECRET) ? " carrying its text" : ""}, not refused`);
    }
    const l = await live("/list", { projectPath: stranger });
    if (l.text.includes(strangerDir)) wrong.push(`${INDEX}: POST /list with a stranger projectPath answered ${l.status} listing its commands`);
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("POST /execute refused .md symlinks leaving the user and owned-project folders, .txt files and a stranger projectPath with no outside text; POST /list left the stranger folder and the symlinks unlisted; mine.md and proj.md still listed and executed 200; the mounted index.ts router refused the stranger folder too");
});