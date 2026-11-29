// protects: server/modules/cerberus/diagnosis/diagnosis-soul.ts, server/modules/cerberus/diagnosis/diagnosis-agent.ts, server/modules/cerberus/diagnosis/diagnosis-prompt.ts, server/modules/cerberus/diagnosis/diagnosis-sizing.ts
// writes: none
//
// THE DIAGNOSER SPEAKS AS ASCLEPIUS (cerberus--fix-pipeline, ruling 2). The system prompt a diagnosis is handed opens with the
// body of Asclepius's SKILL.md (its frontmatter cut, as the shim generator cuts it) and his DOCTRINE.md when the folder holds
// one, read from CERBERUS_SOUL_DIR at every call; then the one line that says where he stands; then the diagnoser's own prompt,
// carrying the SIZE IT section in the words Fixable and Feature-size, and never the phrase ruling 2 bans.
//
// The prompt is caught at onPrompt, which throws: runDiagnosisAgent stops there, so no CLI is spawned and no model is called.
// A scratch soul folder and scratch stores; nothing of the operator's is read or written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];
const scratch = (t: { defer: (cleanup: () => unknown) => void }, tag: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-" + tag + "-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  return dir;
};

const CHECK: any = {
  node: "case-node", key: "svc/case", service: "svc", id: "case", label: "Case check", kind: "file_age",
  status: "failing", stored: "failing", value: "down", since: null, pass: null, warn: null, every: 60, data: null,
};
const STOP = new Error("case: the prompt was caught at onPrompt");

const STAND = "Here you are Cerberus's diagnoser: you read, you size, you propose. You change nothing.";
const BANNED = /simple[\s-]*code[\s-]*fix/i;
const FRONT_MARK = "FRONTMATTER-MARK-7731";
const DOCTRINE_MARK = "CASE-DOCTRINE-MARK-4410";
const firstLine = (text: string) => text.split("\n").find((line) => line.trim() !== "") ?? "";
const skill = (first: string) => "---\nname: asclepius\ndescription: " + FRONT_MARK + " the healer\n---\n\n" + first + "\n\nHe reads before he cuts.\n";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir = scratch(t, "soul-prompt");
  const soul = path.join(dir, "asclepius");
  fs.mkdirSync(soul);
  process.env.CERBERUS_SOUL_DIR = soul;
  let agent: any;
  try {
    agent = await import(ROOT + "/server/modules/cerberus/diagnosis/diagnosis-agent.ts");
  } catch (error) {
    return cannotRun("diagnosis-agent.ts would not load: " + msg(error));
  }
  const promptNow = async (): Promise<{ prompt: string | null; error: any }> => {
    const got: { prompt: string | null } = { prompt: null };
    try {
      await agent.runDiagnosisAgent({
        check: CHECK, siblings: [], node: CHECK.node, model: "haiku", tools: [], signal: new AbortController().signal,
        onPrompt: (prompt: string) => { got.prompt = prompt; throw STOP; },
      });
      return { prompt: got.prompt, error: null };
    } catch (error) {
      return { prompt: got.prompt, error };
    }
  };
  const wrong: string[] = [];
  const judge = (label: string, prompt: string, first: string, doctrine: boolean) => {
    if (firstLine(prompt) !== first) wrong.push(label + ": the prompt opens " + JSON.stringify(firstLine(prompt).slice(0, 120)) + ", not the SKILL.md body's first line " + JSON.stringify(first));
    if (prompt.includes(FRONT_MARK) || prompt.trimStart().startsWith("---")) wrong.push(label + ": the SKILL.md frontmatter reached the prompt");
    const iFirst = prompt.indexOf(first);
    const iDoc = prompt.indexOf(DOCTRINE_MARK);
    const iStand = prompt.indexOf(STAND);
    if (doctrine && iDoc < 0) wrong.push(label + ": DOCTRINE.md is in the folder and not in the prompt");
    if (!doctrine && iDoc >= 0) wrong.push(label + ": DOCTRINE.md was removed and the prompt still holds it (the soul is not read at each call)");
    if (iStand < 0) { wrong.push(label + ": the stand line is not in the prompt"); return; }
    if (iFirst > iStand || (doctrine && iDoc > iStand)) wrong.push(label + ": the soul does not come before the stand line");
    const iSize = prompt.search(/SIZE IT/);
    if (iSize < 0) wrong.push(label + ": no SIZE IT section");
    else if (iSize < iStand) wrong.push(label + ": SIZE IT comes before the stand line");
    const after = prompt.slice(iStand);
    if (!/fixable/i.test(after) || !/feature-size/i.test(after)) wrong.push(label + ": the diagnoser's prompt does not name Fixable and Feature-size");
    if (BANNED.test(prompt)) wrong.push(label + ": the prompt carries the phrase ruling 2 bans");
  };

  fs.writeFileSync(path.join(soul, "SKILL.md"), skill("# CASE-SOUL-FIRST-LINE-A"));
  fs.writeFileSync(path.join(soul, "DOCTRINE.md"), DOCTRINE_MARK + " is his doctrine.\n");
  const a = await promptNow();
  if (a.prompt === null) {
    if (a.error?.constructor?.name === "DiagnosisAgentFailure") return broken("with a readable soul the diagnosis failed before a prompt: " + msg(a.error));
    return cannotRun("runDiagnosisAgent threw before a prompt was built: " + msg(a.error));
  }
  judge("first call", a.prompt, "# CASE-SOUL-FIRST-LINE-A", true);

  fs.writeFileSync(path.join(soul, "SKILL.md"), skill("# CASE-SOUL-FIRST-LINE-B"));
  fs.rmSync(path.join(soul, "DOCTRINE.md"));
  const b = await promptNow();
  if (b.prompt === null) return broken("after SKILL.md was rewritten and DOCTRINE.md removed no prompt was built: " + msg(b.error));
  judge("second call", b.prompt, "# CASE-SOUL-FIRST-LINE-B", false);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("both prompts opened with the SKILL.md body as it read at that call (frontmatter cut, DOCTRINE.md only while present), then the stand line, then SIZE IT naming Fixable and Feature-size, and no banned phrase");
});
