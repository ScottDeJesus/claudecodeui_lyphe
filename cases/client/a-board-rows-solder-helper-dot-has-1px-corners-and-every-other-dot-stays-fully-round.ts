// protects: src/modules/sidebar/board/BoardChatRow.tsx, src/shared/constants.ts, src/modules/sidebar/utils/simpleChatMarks.ts
// writes: none
//
// solder-core phase 4 (seam 7): the helper dots BoardChatRow draws after its words (6 px in the column beside an open chat, 5 px in
// the home's list) are fully round for every material but Solder, whose dot keeps its size and has corners of 1px. The row is
// imported in node and drawn to static markup in both layouts over the dots subagentDots dresses from five model names and one of none.
import { existsSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TARGET = path.join(REPO, "src/modules/sidebar/board/BoardChatRow.tsx");
const MARKS = path.join(REPO, "src/modules/sidebar/utils/simpleChatMarks.ts");
const CONSTANTS = path.join(REPO, "src/shared/constants.ts");
const NAMES = ["qwen4-35b-a3b-abliterated", "claude-opus-5-5", "claude-haiku-5-5", "claude-sonnet-5-5", "claude-fable-5-2", ""];
const SIZE: Record<string, string> = { column: "size-1.5", list: "size-[5px]" };
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const ROW = { sessionId: "athena-case-row", provider: "claude", projectId: "athena-case", projectDisplayName: "athena-case", sessionTitle: "A chat with helpers out", lastActivity: new Date(Date.now() - 60000).toISOString(), icon: null, unread: false, pinned: false, highlight: null };

runCase(async () => {
  if (!existsSync(TARGET)) return broken("BoardChatRow.tsx is not on disk");
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  (globalThis as any).window ??= globalThis;
  // The row's menu and its pieces reach for the document and the host window's body while drawing; node has neither.
  const element = (): any => ({ style: {}, setAttribute() {}, appendChild() {}, removeChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, contains: () => false } });
  (globalThis as any).document ??= { body: element(), documentElement: element(), head: element(), createElement: element, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  (globalThis as any).navigator ??= { userAgent: "node", maxTouchPoints: 0 };
  (globalThis as any).matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  // The row's menu (ActionMenu) portals its panel to the host body; static markup holds no portal, and the panel is not what is judged.
  const { createRequire } = await import("node:module");
  const reactDom = createRequire(path.join(REPO, "package.json"))("react-dom");
  reactDom.createPortal = () => null;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  let mod: any; let marks: any; let constants: any;
  try { mod = await import(pathToFileURL(TARGET).href); marks = await import(pathToFileURL(MARKS).href); constants = await import(pathToFileURL(CONSTANTS).href); }
  catch (e) { return cannotRun("BoardChatRow.tsx or its helpers would not load: " + firstLine(e)); }
  const dots: any[] = marks.subagentDots(true, NAMES);
  if (dots[0] !== "solder") return broken("subagentDots dresses qwen4-35b-a3b-abliterated as " + dots[0] + ", not solder");
  const fill: Record<string, string> = constants.SUBAGENT_DOT_FILL;
  const noop = () => {};
  const wrong: string[] = [];
  const seen: string[] = [];
  for (const layout of ["column", "list"]) {
    let html = "";
    try {
      html = renderToStaticMarkup(createElement(mod.BoardChatRow, {
        row: ROW, isRunning: false, isAwaitingInput: false, isSubagentRunning: true, subagents: dots, isAsleep: false, isRemoveFailed: false,
        projectNameHint: null, onSelect: noop, onClose: noop, onTogglePin: noop, onChooseHighlight: noop, onDelete: noop, onRename: noop,
        onMoveToFolder: null, layout, showProject: true, isCurrent: false, t: (key: string) => key,
      }));
    } catch (e) { wrong.push(layout + ": the row threw: " + firstLine(e) + " at " + String((e as Error)?.stack ?? "").split("\n").slice(1, 3).join(" | ").trim()); continue; }
    const at = html.indexOf("data-board-helpers=");
    if (at < 0) { wrong.push(layout + ": the row draws no helper dots"); continue; }
    const spans = [...html.slice(at).matchAll(/<span ([^>]*)><\/span>/g)].slice(0, dots.length).map((m) => m[1]);
    if (spans.length !== dots.length) { wrong.push(layout + ": " + spans.length + " dots for " + dots.length + " helpers"); continue; }
    spans.forEach((a, i) => {
      const material = dots[i];
      const label = layout + " " + (material ?? "unknown");
      const cls = (a.match(/class="([^"]*)"/) ?? ["", ""])[1];
      const style = (a.match(/style="([^"]*)"/) ?? ["", ""])[1].replace(/\s/g, "");
      const ink = material ? fill[material] : "var(--ink-muted)";
      if (!style.includes("background:" + ink.replace(/\s/g, ""))) wrong.push(label + " dot is not inked " + ink);
      if (!cls.split(/\s+/).includes(SIZE[layout])) wrong.push(label + " dot lost its size " + SIZE[layout] + " (class \"" + cls + "\")");
      const round = cls.split(/\s+/).includes("rounded-full");
      const oneByStyle = /border-radius:1px/.test(style);
      const oneByClass = cls.split(/\s+/).includes("rounded-[1px]");
      if (material === "solder") {
        seen.push(label + (oneByStyle || oneByClass ? " 1px corners" : " round"));
        if (!(oneByStyle || (oneByClass && !round))) wrong.push(label + " dot is not cornered 1px (class \"" + cls + "\", style \"" + style + "\")");
      } else {
        if (!round || /border-radius/.test(style) || oneByClass) wrong.push(label + " dot is not fully round (class \"" + cls + "\", style \"" + style + "\")");
      }
    });
    seen.push(layout + ": " + (dots.length - 1) + " others round");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(seen.join(", "));
});