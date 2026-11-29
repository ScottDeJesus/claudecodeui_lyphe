// protects: server/modules/cerberus/diagnosis/diagnosis-soul.ts, server/modules/cerberus/diagnosis/diagnosis-agent.ts
// writes: none
//
// A SOUL THAT CANNOT BE READ FAILS THE DIAGNOSIS IN WORDS (cerberus--fix-pipeline, interface G). The diagnoser is Asclepius;
// without his soul there is no diagnoser, so runDiagnosisAgent rejects with DiagnosisAgentFailure('error', "Asclepius's soul
// could not be read: <why>") and never builds a prompt or launches a model. onPrompt throws if it is ever reached, so even a
// regression launches nothing. Scratch folders and stores; nothing of the operator's is read or written.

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

const SENTENCE = /^Asclepius's soul could not be read: \S/;

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir = scratch(t, "soul-unreadable");
  let agent: any;
  try {
    agent = await import(ROOT + "/server/modules/cerberus/diagnosis/diagnosis-agent.ts");
  } catch (error) {
    return cannotRun("diagnosis-agent.ts would not load: " + msg(error));
  }
  const attempt = async (): Promise<{ built: boolean; error: any }> => {
    const seen = { built: false };
    try {
      await agent.runDiagnosisAgent({
        check: CHECK, siblings: [], node: CHECK.node, model: "haiku", tools: [], signal: new AbortController().signal,
        onPrompt: () => { seen.built = true; throw STOP; },
      });
      return { built: seen.built, error: null };
    } catch (error) {
      return { built: seen.built, error };
    }
  };
  const wrong: string[] = [];
  const judge = (label: string, r: { built: boolean; error: any }) => {
    if (r.built) { wrong.push(label + ": a system prompt was built and handed to onPrompt"); return; }
    const e = r.error;
    if (!e) { wrong.push(label + ": the diagnosis did not fail"); return; }
    if (e.constructor?.name !== "DiagnosisAgentFailure") wrong.push(label + ": it failed with " + (e.constructor?.name ?? typeof e) + ", not DiagnosisAgentFailure: " + msg(e));
    else if (!Object.values(e).includes("error")) wrong.push(label + ": the failure is not of kind error: " + JSON.stringify(Object.values(e)));
    if (!SENTENCE.test(String(e.message ?? ""))) wrong.push(label + ": its sentence is " + JSON.stringify(String(e.message ?? "").slice(0, 160)));
  };

  process.env.CERBERUS_SOUL_DIR = path.join(dir, "no-such-soul");
  judge("a folder that does not exist", await attempt());

  const half = path.join(dir, "half-soul");
  fs.mkdirSync(half);
  fs.writeFileSync(path.join(half, "DOCTRINE.md"), "doctrine with no skill beside it\n");
  process.env.CERBERUS_SOUL_DIR = half;
  judge("a folder with no SKILL.md", await attempt());

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("both unreadable souls failed the diagnosis as DiagnosisAgentFailure of kind error, \"Asclepius's soul could not be read: ...\", before any prompt was built");
});
