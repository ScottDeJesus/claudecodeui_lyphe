// protects: src/modules/prd-editor/PRDEditor.tsx, src/modules/prd-editor/PrdEditorWorkspace.tsx, src/modules/prd-editor/modals/GenerateTasksModal.tsx, src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts
// writes: none
// The PRD editor's second dialog of its own, "Generate Tasks from PRD", opens over the editor from the header. An Escape
// then is that dialog's: it closes the dialog and PRDEditor's onClose is not called. The control first: with nothing open
// a plain Escape closes the untouched editor once. PRDEditor, the workspace it returns and the dialog the workspace
// returns are each mounted on the rig's stand-in dispatcher (lib/prd_editor_rig.mjs), as the page would mount them.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { findElement, firstLine, hooksRenderer, importSrc, installDom, loadReact, press, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const EDITOR = "src/modules/prd-editor/PRDEditor.tsx";
const HOOK = "src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts";
const DIALOG = "src/modules/prd-editor/modals/GenerateTasksModal.tsx";
const LOADED = "# Case PRD\n\nloaded text\n";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let editorMod: any;
  try { editorMod = await importSrc(EDITOR); } catch (e) { return cannotRun(EDITOR + " would not load: " + firstLine(e)); }
  dom.setConfirm(true);
  const { mount } = hooksRenderer(loadReact(), defer);
  let closes = 0;
  const props = {
    file: { name: "case-prd.md", content: LOADED, isExisting: true, projectId: "case-project", path: ".taskmaster/docs/case-prd.md" },
    isNewFile: false, project: { projectId: "case-project", name: "case-project" }, projectPath: "/tmp/case-project",
    onClose: () => { closes += 1; },
  };
  const editor = mount(editorMod.default, props);
  await settle(editor);
  const wsEl = findElement(editor.out, (e: any) => typeof e.props?.onContentChange === "function");
  if (!wsEl) return cannotRun(EDITOR + " did not reach its workspace under the rig");
  const ws = mount(wsEl.type, wsEl.props);
  await settle(editor, ws);

  press(dom.body, "Escape");
  await settle(editor, ws);
  if (closes !== 1) return cannotRun("a plain Escape on the untouched PRD called onClose " + closes + " time(s), not once");

  const header = findElement(ws.out, (e: any) => typeof e.props?.onOpenGenerateTasks === "function");
  if (!header) return cannotRun("the workspace returned no header with onOpenGenerateTasks");
  header.props.onOpenGenerateTasks();
  await settle(editor, ws);
  const dialogEl = () => findElement(ws.out, (e: any) => e.props && "isOpen" in e.props && typeof e.props.onClose === "function" && !("onConfirm" in e.props));
  if (!dialogEl() || !dialogEl().props.isOpen) return cannotRun("the Generate Tasks dialog did not open (alerts: " + (dom.asks.alert.join(" | ") || "none") + ")");
  const dialog = mount(dialogEl().type, dialogEl().props);
  await settle(editor, ws, dialog);

  press(dom.body, "Escape");
  await settle(editor, ws, dialog);
  if (closes !== 1) return broken(EDITOR + " with " + HOOK + ": Escape with the Generate Tasks dialog (" + DIALOG + ") open closed the PRD editor behind it — only the overwrite confirm counts as an inner dialog");
  // The key itself belongs to the kit's Dialog (a window capture listener the shallow rig does not run): the dialog must be drawn by it,
  // and what it does on Escape — onOpenChange(false) — must close this dialog.
  const kit = findElement(dialog.out, (e: any) => e.props && e.props.open === true && typeof e.props.onOpenChange === "function");
  if (!kit) return broken(DIALOG + ": the Generate Tasks dialog is not drawn by the kit's Dialog, so nothing takes Escape for it");
  kit.props.onOpenChange(false);
  await settle(editor, ws, dialog);
  if (dialogEl() && dialogEl().props.isOpen) return broken(DIALOG + ": the kit's Dialog closing (onOpenChange(false), what Escape does) left the Generate Tasks dialog open");
  if (closes !== 1) return broken(EDITOR + ": closing the Generate Tasks dialog also closed the PRD editor");
  return held("a plain Escape closed once; with the Generate Tasks dialog open Escape closed the dialog and left the editor open");
});