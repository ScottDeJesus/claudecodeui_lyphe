// protects: server/modules/self-hosted/qwen-colab-endpoint.ts, server/modules/providers/list/claude/claude-runtime.provider.js, server/modules/database/migrations.ts, server/modules/self-hosted/lean-store-cleanup.ts
// writes: none
// The server's source with Lean on -> read the launch env, provider, migration and cleanup -> qwenColabLaunchEnv takes a lean option setting the base url and the X-Lean-Upstream line, the provider ties leanMcpServer, LEAN_TOOL_NAMES and assertLeanAnswers to lean_context, the migration adds sessions.lean_context and deletes plainMode, and a cleanup subscribes onSessionsDeleted to deleteLeanStore.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (p) => { try { return fs.readFileSync(p.startsWith("/") ? p : path.join(ROOT, p), "utf8"); } catch { return ""; } };
runCase(async () => {
  const ep = rd("server/modules/self-hosted/qwen-colab-endpoint.ts");
  if (!/qwenColabLaunchEnv\s*\([^)]*lean/s.test(ep) || !/leanBaseUrl/.test(ep) || !/X-Lean-Upstream|withLeanUpstreamHeader/.test(ep)) return broken("qwenColabLaunchEnv has no lean launch");
  const pv = rd("server/modules/providers/list/claude/claude-runtime.provider.js");
  for (const w of ["leanMcpServer", "LEAN_TOOL_NAMES", "assertLeanAnswers", "lean_context"]) if (!pv.includes(w)) return broken("provider lacks " + w);
  const mg = rd("server/modules/database/migrations.ts");
  if (!/'lean_context'\s*,\s*'INTEGER\s+NOT NULL\s+DEFAULT\s+0'/i.test(mg)) return broken("no lean_context column migration");
  if (!/DELETE FROM user_preferences WHERE preference_key\s*=\s*'plainMode'/.test(mg)) return broken("no plainMode preference delete");
  const cl = rd("server/modules/self-hosted/lean-store-cleanup.ts");
  if (!/onSessionsDeleted/.test(cl) || !/deleteLeanStore/.test(cl)) return broken("cleanup missing or not wired");
  if (/setInterval|setTimeout/.test(cl)) return broken("cleanup polls");
  return held("launch, provider, migration and cleanup all wired");
});
