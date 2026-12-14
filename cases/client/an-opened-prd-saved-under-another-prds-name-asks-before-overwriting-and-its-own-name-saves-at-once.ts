// protects: src/modules/prd-editor/hooks/usePrdSave.ts, src/modules/prd-editor/PRDEditor.tsx
// writes: none
// An existing PRD opened in the editor keeps an editable filename. Saved under its own name it writes at once, with no
// overwrite confirm. Renamed to ANOTHER PRD the project holds (typed without its extension) and saved, it must open the
// overwrite confirm and write nothing until the confirm is accepted; accepting then writes once. PRDEditor runs under
// node on the rig's stand-in dispatcher (lib/prd_editor_rig.mjs); fetch answers the PRD list with both names, and every
// non-GET fetch is a write.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { findElement, firstLine, hooksRenderer, importSrc, installDom, loadReact, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const EDITOR = "src/modules/prd-editor/PRDEditor.tsx";
const HOOK = "src/modules/prd-editor/hooks/usePrdSave.ts";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let editorMod: any;
  let names: any;
  try {
    names = await importSrc("src/modules/prd-editor/utils/fileName.ts");
    editorMod = await importSrc(EDITOR);
  } catch (e) { return cannotRun(EDITOR + " would not load: " + firstLine(e)); }
  const own = names.ensurePrdExtension("case-prd-a");
  const other = names.ensurePrdExtension("case-prd-b");
  dom.setPrdFiles([{ name: own }, { name: other }]);
  dom.setConfirm(true);
  const { mount } = hooksRenderer(loadReact(), defer);
  const props = {
    file: { name: own, content: "case text a\n", isExisting: true }, isNewFile: false, initialContent: "case text a\n",
    project: { projectId: "case-project", name: "case-project" }, projectPath: "/tmp/case-project", onClose: () => {},
  };
  const inst = mount(editorMod.default, props);
  await settle(inst);
  const workspace = () => findElement(inst.out, (e: any) => typeof e.props?.onContentChange === "function");
  const confirm = () => findElement(inst.out, (e: any) => e.props && "isOpen" in e.props && typeof e.props.onConfirm === "function");
  const writes = () => dom.fetchCalls.filter((c: any) => c.method !== "GET").length;
  if (!workspace()) return cannotRun(EDITOR + " did not reach its workspace under the rig");
  if (!confirm()) return cannotRun(EDITOR + " returned no overwrite confirm element");
  workspace().props.onContentChange("case text a, edited\n");
  await settle(inst);

  // Control: the opened file saved under its own name writes at once, no confirm.
  const w0 = writes();
  workspace().props.onSave();
  await settle(inst);
  if (writes() !== w0 + 1) return cannotRun("saving the opened " + own + " under its own name made " + (writes() - w0) + " write(s), not 1 (alerts: " + (dom.asks.alert.join(" | ") || "none") + ")");
  if (confirm().props.isOpen) return broken(HOOK + " with " + EDITOR + ": saving the opened " + own + " under its own name opened the overwrite confirm");

  // The defect: renamed to another existing PRD, Save must ask first and write nothing.
  workspace().props.onFileNameChange("case-prd-b");
  await settle(inst);
  const w1 = writes();
  workspace().props.onSave();
  await settle(inst);
  const opened = Boolean(confirm().props.isOpen);
  const wrote = writes() - w1;
  if (!opened || wrote !== 0) {
    return broken(HOOK + " and " + EDITOR + ": the opened " + own + " renamed to the existing " + other + " and saved " +
      (opened ? "opened" : "did NOT open") + " the overwrite confirm and made " + wrote + " write(s) before any confirm");
  }
  confirm().props.onConfirm();
  await settle(inst);
  if (writes() !== w1 + 1) return broken(EDITOR + ": accepting the overwrite confirm for " + other + " made " + (writes() - w1) + " write(s), not 1");
  return held("own name " + own + " saved at once with no confirm; renamed to " + other + " opened the confirm with 0 writes, and accepting it wrote once");
});