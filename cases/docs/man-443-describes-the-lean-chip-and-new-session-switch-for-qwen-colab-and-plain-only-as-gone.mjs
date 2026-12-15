// protects: src/modules/chat/hooks/useChatLeanContext.ts, src/shared/hooks/useLeanContextNewChatPreference.ts, src/modules/chat/composer/ChatComposer.tsx, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx
// writes: none
//
// MAN-443, this box's own account of its CloudCLI, carries the Lean controls and Plain's removal (lean-context-mode, phase 5,
// as ruled after Accept: "Only in rows this box owns: MAN-443 (CloudCLI on this box) for the Lean controls, the cloudcli-lean
// unit and port, and Plain's removal here"; the repo's exported MANUAL.md files stay as they stand). Read with
// docstore get MAN-443 --text: some Lean line speaks of the composer's chip, some line of the new-session screen's Lean switch
// or its leanContextNewChat preference, some Lean line ties it to the local qwen-colab row (or Qwen), and every line that
// names the Plain chip, toggle, mode or switch, plainMode, usePlainModePreference or applyPlainMode says it is gone.
// Nothing written.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const PLAIN = /\bPlain (chip|toggle|mode|switch)\b|\bplainMode\b|usePlainModePreference|applyPlainMode/i;
const GONE = /\b(gone|removed|retired|deleted|no longer|replaced|replaces|took (its|the Plain chip's) place|in (its|the Plain chip's) place|out of the app|left the app|dropped)\b/i;

runCase(async () => {
  const answer = spawnSync(DOCSTORE, ["get", "MAN-443", "--text"], { encoding: "utf8", timeout: 30000 });
  if (answer.error) return cannotRun("docstore would not run: " + String(answer.error.message ?? answer.error));
  if (answer.status !== 0) return broken("MAN-443 is retired or unknown (docstore get exit " + answer.status + ")");
  const lines = answer.stdout.split("\n");
  if (lines.join("").trim() === "") return cannotRun("docstore get MAN-443 --text printed nothing");
  const lean = lines.filter((line) => /\bLean\b/.test(line));
  const wrong = [];
  if (!lean.some((line) => /\bchip\b/i.test(line))) wrong.push("no Lean line speaks of the composer's chip");
  if (!lines.some((line) => /leanContextNewChat/.test(line) || (/\bLean\b/.test(line) && /\bswitch\b/i.test(line) && /new[- ]session|new chat/i.test(line)))) wrong.push("no line speaks of the new-session screen's Lean switch or its leanContextNewChat preference");
  if (!lean.some((line) => /qwen-colab|\bQwen|local row/i.test(line))) wrong.push("no Lean line ties it to the local qwen-colab row");
  const plain = lines.map((line, i) => [line, i + 1]).filter(([line]) => PLAIN.test(line) && !GONE.test(line));
  for (const [line, n] of plain.slice(0, 3)) wrong.push(`line ${n} still describes Plain as present: ${line.trim().slice(0, 100)}`);
  if (wrong.length > 0) return broken("MAN-443: " + wrong.join("; ") + (plain.length > 3 ? ` (+${plain.length - 3} Plain lines)` : ""));
  return held(`MAN-443 speaks of the Lean chip, the new-session Lean switch and the qwen-colab row (${lean.length} Lean lines), and no line describes Plain as present`);
});