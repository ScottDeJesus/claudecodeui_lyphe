// protects: src/modules/arete/hooks/useArete.ts, src/shared/api.ts
// writes: none
//
// EACH LINE READS ITS OWN MOUNT AND HEARS ITS OWN FRAME (housekeeping-tab, phase 7, seam J). useArete('housekeeping') reads
// api.housekeeping.picture (GET /api/housekeeping) and hears housekeeping_state alone; useArete(), as RndPlace holds it, still reads
// api.arete.picture and hears arete_state alone. The pictures handed to each read are the running server's own answers to GET
// /api/housekeeping and GET /api/arete, so the hook's own check of a picture is held against what the live relay sends: each read
// settles ready with that answer, never unreachable. useArete.ts is transpiled with the repo's TypeScript and its effects run with
// React, i18n, the wire, the frame hook and the api stood in for; the server is only read.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const require = createRequire(import.meta.url);
const HOOK = "src/modules/arete/hooks/useArete.ts";

/** The module at rel, transpiled with the repo's TypeScript, each import taken from stubs by its specifier. */
async function loadStubbed(rel, stubs) {
  const ts = require("typescript");
  const text = await readFile(path.join(ROOT, rel), "utf8");
  const js = ts.transpileModule(text, {
    fileName: path.basename(rel),
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: "__h", jsxFragmentFactory: "__F" },
  }).outputText;
  const missing = [];
  const code = js.replace(/^import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}\s*)?(?:from\s*)?['"]([^'"]+)['"];?[ \t]*$/gm, (all, def, named, spec) => {
    if (!Object.prototype.hasOwnProperty.call(stubs, spec)) {
      missing.push(spec);
      return "";
    }
    const from = "globalThis.__caseStubs[" + JSON.stringify(spec) + "]";
    const parts = [];
    if (def) parts.push("const " + def + " = " + from + ".default;");
    if (named && named.trim()) parts.push("const {" + named.replace(/\b([\w$]+)\s+as\s+([\w$]+)/g, "$1: $2") + "} = " + from + ";");
    return parts.join(" ");
  });
  if (missing.length > 0) return { missing };
  if (/^import\s/m.test(code)) return { missing: ["an import of a shape this case does not read"] };
  globalThis.__caseStubs = stubs;
  return await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

const firstLineOf = (error) => String((error && error.message) || error).split("\n")[0].slice(0, 160);
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const wire = {
  isRecord,
  readBody: async (response) => { try { return await response.json(); } catch { return null; } },
  sentenceOf: (body) => (isRecord(body) ? String(body.stdout || body.stderr || body.error || "").split("\n")[0] : ""),
};

runCase(async () => {
  const live = {};
  for (const line of ["housekeeping", "arete"]) {
    const answer = await api("/api/" + line);
    if (answer.status !== 200) return broken("GET /api/" + line + " answered " + answer.status + " on the running server: " + String(answer.text ?? "").split("\n")[0].slice(0, 160));
    live[line] = answer.json;
  }
  let calls = [];
  let frames = [];
  let cells = [];
  const response = (body) => ({ ok: true, status: 200, json: async () => body, clone() { return response(body); } });
  const stubs = {
    react: {
      useState: (init) => {
        const cell = { value: typeof init === "function" ? init() : init };
        cells.push(cell);
        return [cell.value, (next) => { cell.value = typeof next === "function" ? next(cell.value) : next; }];
      },
      useRef: (value) => ({ current: value }),
      useCallback: (fn) => fn,
      useEffect: (effect) => { effect(); },
    },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "@/modules/arete/areteWire": wire,
    "@/shared/api": { api: {
      arete: { picture: async () => { calls.push("arete"); return response(live.arete); } },
      housekeeping: { picture: async () => { calls.push("housekeeping"); return response(live.housekeeping); } },
    } },
    "@/shared/hooks/useServerFrame": { useServerFrame: (kinds) => { frames.push(...kinds); } },
  };
  let mod;
  try { mod = await loadStubbed(HOOK, stubs); } catch (error) { return cannotRun(HOOK + " would not load: " + firstLineOf(error)); }
  if (mod.missing) return cannotRun(HOOK + " imports " + mod.missing.join(", ") + ", which this case does not stand in for");
  if (typeof mod.useArete !== "function") return broken(HOOK + " exports no useArete");

  const wrong = [];
  const run = async (label, args, line) => {
    calls = []; frames = []; cells = [];
    try { mod.useArete(...args); } catch (error) { wrong.push(label + " threw: " + firstLineOf(error)); return; }
    const cell = cells[0];
    if (!cell) { wrong.push(label + " holds no state"); return; }
    for (let i = 0; i < 150 && cell.value && cell.value.status === "loading"; i += 1) await new Promise((r) => setTimeout(r, 20));
    if (calls.join(",") !== line) wrong.push(label + " read " + (calls.length ? calls.map((c) => "api." + c + ".picture").join(", ") : "nothing") + ", not api." + line + ".picture alone");
    if (frames.join(",") !== line + "_state") wrong.push(label + " hears " + JSON.stringify(frames) + ", not [\"" + line + "_state\"]");
    const read = cell.value;
    if (!read || read.status !== "ready") wrong.push(label + " settled " + JSON.stringify(read && read.status) + (read && read.sentence ? " (" + read.sentence + ")" : "") + " over the live GET /api/" + line + " answer, not ready");
    else if (read.picture !== live[line]) wrong.push(label + "'s picture is not the live answer");
  };
  await run("useArete('housekeeping')", ["housekeeping"], "housekeeping");
  await run("useArete()", [], "arete");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("useArete('housekeeping') read api.housekeeping.picture alone, heard housekeeping_state alone and settled ready over the live GET /api/housekeeping answer; useArete() read api.arete.picture, heard arete_state and settled ready over hers");
});
