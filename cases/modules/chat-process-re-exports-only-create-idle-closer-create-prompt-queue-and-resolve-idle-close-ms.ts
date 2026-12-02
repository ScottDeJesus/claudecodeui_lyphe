// protects: server/modules/providers/list/claude/chat-process.ts, server/modules/providers/MANUAL.md, server/modules/providers/list/claude/claude-runtime.provider.js, server/shared/prompt-stream.ts
// writes: none
//
// chat-process.ts re-exports from @/shared/prompt-stream.js only what its one importer takes: createIdleCloser,
// createPromptQueue and resolveIdleCloseMs. DEFAULT_IDLE_CLOSE_MS and the types IdleCloser and PromptQueue were
// re-exported from it and nothing imported them there (card b-158-c-1756). The module is loaded under tsx and its
// runtime export names read; its re-export statements are read from the source; every server file that imports
// ./chat-process.js is read for the names it takes; MANUAL.md's "Where they live" row naming ./chat-process.js is read.
// The signed-in app is opened at 1440x900 and then 390x844 and must draw its frame at each. CHAT_PROCESS_FILE reads
// another copy of the source (the runtime import is always the live one); MANUAL_FILE another copy of the manual.
// Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE = path.join(REPO, "server/modules/providers/list/claude/chat-process.ts");
const FILE = process.env.CHAT_PROCESS_FILE || LIVE;
const MANUAL = process.env.MANUAL_FILE || path.join(REPO, "server/modules/providers/MANUAL.md");
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const KEPT = ["createIdleCloser", "createPromptQueue", "resolveIdleCloseMs"];
const RUNTIME_TAKES = [...KEPT, "launchProfileOf", "planLiveChanges"];
const DROPPED = ["DEFAULT_IDLE_CLOSE_MS", "IdleCloser", "PromptQueue"];
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const names = (list: string, outward: boolean) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)).map((p) => (outward ? p[p.length - 1] : p[0]).trim()).filter(Boolean);
const reExports = (code: string) => [...code.matchAll(/export\s+(type\s+)?(\*|\{([^}]*)\})\s*from\s*['"]([^'"]+)['"]/g)].map((m) => ({ type: !!m[1], names: m[3] === undefined ? ["*"] : names(m[3], true), from: m[4] }));
const importsFrom = (code: string, tail: string) => [...code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].filter((m) => m[3].endsWith(tail)).flatMap((m) => names(m[2], false));
const serverFiles = () => (fs.readdirSync(path.join(REPO, "server"), { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !f.includes("node_modules")).map((f) => path.join(REPO, "server", f));

runCase(async (t: any) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the file is gone");
  const wrong: string[] = [];
  const code = strip(fs.readFileSync(FILE, "utf8"));
  const re = reExports(code).filter((r) => r.from.endsWith("/prompt-stream.js"));
  const values = re.filter((r) => !r.type).flatMap((r) => r.names).sort();
  const types = re.filter((r) => r.type).flatMap((r) => r.names);
  if (values.join() !== [...KEPT].sort().join()) wrong.push("chat-process.ts re-exports {" + values.join(",") + "} from prompt-stream (want {" + KEPT.join(",") + "})");
  if (types.length) wrong.push("chat-process.ts re-exports type {" + types.join(",") + "} from prompt-stream");
  const mod = await import(pathToFileURL(LIVE).href);
  const keys = Object.keys(mod);
  for (const k of RUNTIME_TAKES) if (!keys.includes(k)) wrong.push("the loaded module no longer exports " + k);
  if (keys.includes("DEFAULT_IDLE_CLOSE_MS")) wrong.push("the loaded module still exports DEFAULT_IDLE_CLOSE_MS");
  let provider: string[] | null = null;
  for (const f of serverFiles()) {
    const took = importsFrom(strip(fs.readFileSync(f, "utf8")), "/chat-process.js");
    if (!took.length) continue;
    const rel = path.relative(REPO, f);
    if (rel.endsWith("claude-runtime.provider.js")) provider = took;
    const bad = took.filter((n) => DROPPED.includes(n));
    if (bad.length) wrong.push(rel + " imports " + bad.join(",") + " from chat-process");
  }
  for (const need of RUNTIME_TAKES) if (!provider?.includes(need)) wrong.push("claude-runtime.provider.js no longer imports " + need + " from chat-process (it takes: " + (provider?.join(",") || "nothing") + ")");
  const row = fs.readFileSync(MANUAL, "utf8").split("\n").find((l) => l.startsWith("|") && l.includes("./chat-process.js"));
  if (!row) wrong.push("MANUAL.md has no Where-they-live row naming ./chat-process.js");
  else if (/two types|all of them/.test(row)) wrong.push("MANUAL.md's ./chat-process.js row still says: " + (row.match(/re-exports[^|]*/)?.[0] || row).trim());
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("chat-process.ts re-exports only createIdleCloser, createPromptQueue and resolveIdleCloseMs from prompt-stream and no type; the loaded module has no DEFAULT_IDLE_CLOSE_MS; the runtime still takes its five names; MANUAL.md's row no longer claims the two types; the app draws at 1440x900 and 390x844");
});
