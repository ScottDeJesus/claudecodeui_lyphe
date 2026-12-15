// protects: server/modules/self-hosted/qwen-colab-endpoint.ts
// writes: none
// The read meets the real server (ssd-context-store, interface E): with QWEN_COLAB_BASE_URL at the box's llama-chat
// (127.0.0.1:8090) and the override unset, one readQwenColabServedWindow() makes the launch env's
// CLAUDE_CODE_AUTO_COMPACT_WINDOW the data[0].meta.n_ctx llama-chat's /v1/models serves, and SUMMARIZE_CALL_TOKENS a
// share of it. A llama-server whose /v1/models stops carrying that field breaks it. Two GETs, nothing written.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENDPOINT = path.join(ROOT, "server/modules/self-hosted/qwen-colab-endpoint.ts");
const LIVE = "http://127.0.0.1:8090";

const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 200);

runCase(async () => {
  delete process.env.QWEN_COLAB_CONTEXT_WINDOW;
  let served: unknown;
  try {
    const r = await fetch(`${LIVE}/v1/models`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return cannotRun(`llama-chat's /v1/models answered ${r.status}`);
    served = ((await r.json()) as any)?.data?.[0]?.meta?.n_ctx;
  } catch (e) {
    return cannotRun("llama-chat does not answer on 127.0.0.1:8090: " + firstLine(e));
  }
  if (typeof served !== "number" || !Number.isInteger(served) || served <= 0) {
    return broken(`llama-chat's /v1/models carries no positive whole data[0].meta.n_ctx (${JSON.stringify(served)}): the launch falls back instead of reading its window`);
  }
  if (!existsSync(ENDPOINT)) return cannotRun("qwen-colab-endpoint.ts is not on disk");
  let m: any;
  try { m = await import(pathToFileURL(ENDPOINT).href); }
  catch (e) { return cannotRun("qwen-colab-endpoint.ts would not load: " + firstLine(e)); }
  if (typeof m.readQwenColabServedWindow !== "function") return broken("qwen-colab-endpoint.ts exports no readQwenColabServedWindow");
  process.env.QWEN_COLAB_BASE_URL = LIVE;
  try { await m.readQwenColabServedWindow(); }
  catch (e) { return broken("the read threw against the live llama-chat: " + firstLine(e)); }
  const auto = Number(m.qwenColabLaunchEnv({ PATH: process.env.PATH ?? "/usr/bin" }, m.QWEN_COLAB_DEFAULT_EFFORT).CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  const sum = Number(m.qwenColabSummarizeEnv().SUMMARIZE_CALL_TOKENS);
  const wrong: string[] = [];
  if (auto !== served) wrong.push(`CLAUDE_CODE_AUTO_COMPACT_WINDOW ${auto}, not the ${served} llama-chat serves`);
  if (!(sum > 0 && sum <= served && sum >= served / 4)) wrong.push(`SUMMARIZE_CALL_TOKENS ${sum} is no share of the served ${served}`);
  if (wrong.length) return broken(wrong.join("; "));
  return held(`llama-chat serves n_ctx ${served}; the launch env carries CLAUDE_CODE_AUTO_COMPACT_WINDOW ${auto} and SUMMARIZE_CALL_TOKENS ${sum}`);
});