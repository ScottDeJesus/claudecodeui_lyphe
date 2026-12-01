// protects: server/modules/rules/hook-links.service.ts, /home/lyphe/.claude/hooks/HOOK_RULES.toml
// writes: none
//
// Each hook named on ~/.claude/hooks/HOOK_RULES.toml names the rules it enforces, and the Rules screen draws a hook mark from each
// name. A name that stops resolving (a written rule's heading renamed, a rule row retired) shows on its hook as a broken link and is
// never dropped; this case holds only while every name resolves: every hook file named is on HOOKS.toml, every written name finds a
// rule of that title on its shelf, every token is a rule row of the store, and every list a hook names reads whole. Given a path, it reads that copy of the link file
// instead (a scratch copy, to show it break); the live file is only read.

import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const LINKS = "../../server/modules/rules/hook-links.service.ts";
const HOOKS = "../../server/modules/rules/hooks-read.service.ts";
const WRITTEN = "../../server/modules/rules/written-rules.service.ts";
const STORE = "../../server/modules/rules/docstore-rules.service.ts";

runCase(async () => {
  const file = process.argv[2] ?? path.join(os.homedir(), ".claude", "hooks", "HOOK_RULES.toml");
  const links: any = await import(LINKS);
  const hooks: any = await import(HOOKS);
  const written: any = await import(WRITTEN);
  const store: any = await import(STORE);
  let entries;
  try {
    entries = links.readHookLinkFile(file);
  } catch (error) {
    return broken("the link file does not read: " + String((error as Error).message ?? error));
  }
  if (entries.length === 0) return broken(file + " names no hook");
  const onManifest = new Set(hooks.readHookRows().flatMap((event: any) => event.rows.map((row: any) => row.hook)));
  const resolved = links.resolveHookLinks(entries, written.readWrittenRules(), await store.listDocstoreRules());
  const wrong: string[] = [];
  let named = 0;
  for (const hook of resolved) {
    if (!onManifest.has(hook.hook)) wrong.push(hook.hook + " is not on HOOKS.toml");
    if (hook.listError !== null) wrong.push(hook.hook + "'s list does not read: " + hook.listError);
    for (const rule of hook.rules) {
      named += 1;
      if (rule.kind === "written" && rule.ruleId === null) wrong.push(hook.hook + " names the " + rule.source + " rule \"" + rule.title + "\", and no rule of that shelf has that title");
      if (rule.kind === "docstore" && rule.title === null) wrong.push(hook.hook + " names " + rule.token + ", which is not a rule row of the store");
    }
  }
  if (wrong.length > 0) return broken(wrong.slice(0, 6).join("; ") + (wrong.length > 6 ? " (+" + (wrong.length - 6) + ")" : ""));
  return held(resolved.length + " hooks on HOOKS.toml name " + named + " rules in " + path.basename(file) + ", and every one resolves");
});
