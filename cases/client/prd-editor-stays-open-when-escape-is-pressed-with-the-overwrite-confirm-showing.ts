// protects: src/modules/prd-editor/PRDEditor.tsx, src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts, src/modules/prd-editor/modals/OverwriteConfirmModal.tsx
// writes: none
// A new PRD saved under a name the project already holds opens the overwrite confirm over the editor. An Escape then is
// the confirm's, never the editor's: PRDEditor's onClose is not called. The control first: with nothing open a plain
// Escape closes the editor once. PRDEditor runs under node on the rig's stand-in dispatcher; fetch answers the PRD list
// with the clashing name; the confirm element PRDEditor returns is mounted too, as the page would mount it.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { findElement, firstLine, hooksRenderer, importSrc, installDom, loadReact, press, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const EDITOR = "src/modules/prd-editor/PRDEditor.tsx";
const HOOK = "src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts";
const MODAL = "src/modules/prd-editor/modals/OverwriteConfirmModal.tsx";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let editorMod: any;
  let names: any;
  try {
    names = await importSrc("src/modules/prd-editor/utils/fileName.ts");
    editorMod = await importSrc(EDITOR);
  } catch (e) { return cannotRun(EDITOR + " would not load: " + firstLine(e)); }
  const clash = names.ensurePrdExtension("case-prd");
  dom.setPrdFiles([{ name: clash }]);
  dom.setConfirm(true);
  const { mount } = hooksRenderer(loadReact(), defer);
  let closes = 0;
  const props = { file: { name: clash }, isNewFile: true, initialContent: "case text\n", project: { projectId: "case-project", name: "case-project" }, projectPath: "/tmp/case-project", onClose: () => { closes += 1; } };
  const inst = mount(editorMod.default, props);
  await settle(inst);
  const workspace = () => findElement(inst.out, (e: any) => typeof e.props?.onContentChange === "function");
  const confirm = () => findElement(inst.out, (e: any) => e.props && "isOpen" in e.props && typeof e.props.onConfirm === "function");
  if (!workspace()) return cannotRun(EDITOR + " did not reach its workspace under the rig");
  if (!confirm()) return cannotRun(EDITOR + " returned no overwrite confirm element");

  press(dom.body, "Escape");
  await settle(inst);
  if (closes !== 1) return broken(EDITOR + ": a plain Escape with nothing open called onClose " + closes + " time(s), not once");

  workspace().props.onSave();
  await settle(inst);
  if (!confirm().props.isOpen) return cannotRun("saving a new PRD named " + clash + " beside an existing one did not open the overwrite confirm (alerts: " + (dom.asks.alert.join(" | ") || "none") + ")");
  const child = mount(confirm().type, confirm().props);
  await settle(inst, child);

  press(dom.body, "Escape");
  await settle(inst, child);
  if (closes !== 1) return broken(EDITOR + " with " + HOOK + ": Escape with the overwrite confirm open closed the PRD editor behind it (onClose called again) instead of the confirm (" + MODAL + ")");
  const after = confirm();
  return held("a plain Escape closed once; with the overwrite confirm open Escape left the editor open (confirm now " + (after && after.props.isOpen ? "still open" : "closed") + ")");
});