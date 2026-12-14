// protects: src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts
// writes: none
// The PRD editor's shortcuts listen on the document. CodeMirror's own Escape (closeSearchPanel, closeCompletion) runs on
// the editor node with preventDefault and no stopPropagation, so the same keydown bubbles on to the document: the hook
// must leave the editor open for a key CodeMirror already handled, close it for a plain Escape nobody handled, and still
// save on Ctrl+S. The hook runs under node on the rig's stand-in dispatcher and document (lib/prd_editor_rig.mjs).
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { firstLine, hooksRenderer, importSrc, installDom, loadReact, press, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const HOOK = "src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let mod: any;
  try { mod = await importSrc(HOOK); } catch (e) { return cannotRun(HOOK + " would not load: " + firstLine(e)); }
  if (typeof mod.usePrdKeyboardShortcuts !== "function") return broken(HOOK + " exports no usePrdKeyboardShortcuts");
  const { mount } = hooksRenderer(loadReact(), defer);
  let closes = 0;
  let saves = 0;
  const onClose = () => { closes += 1; };
  const onSave = () => { saves += 1; };
  // CodeMirror's Escape binding as @codemirror/view runs it: preventDefault, propagation left on.
  dom.editor.addEventListener("keydown", (ev: any) => { if (ev.key === "Escape") ev.preventDefault(); });
  const inst = mount((props: any) => { mod.usePrdKeyboardShortcuts(props); return null; }, { onSave, onClose });
  await settle(inst);

  press(dom.editor, "Escape");
  if (closes !== 0) return broken(HOOK + ": an Escape CodeMirror had already handled (defaultPrevented, as its search panel and autocomplete leave it) closed the PRD editor — onClose called " + closes + " time(s)");
  press(dom.body, "Escape");
  if (closes !== 1) return broken(HOOK + ": a plain Escape nothing had handled called onClose " + closes + " time(s), not once");
  press(dom.body, "s", { ctrl: true });
  if (saves !== 1) return broken(HOOK + ": Ctrl+S called onSave " + saves + " time(s), not once");
  return held("an Escape CodeMirror handled left the editor open; a plain Escape closed it once; Ctrl+S saved once");
});