// protects: src/modules/prd-editor/PRDEditor.tsx, src/modules/prd-editor/hooks/usePrdKeyboardShortcuts.ts
// writes: none
// Closing the PRD editor drops what it holds. An untouched PRD closes on Escape at once; once its text differs from what
// was loaded, Escape asks first, and an answer of no (window.confirm stood in to say no) or a question of the editor's own
// still showing leaves the editor open: onClose is not called. PRDEditor runs under node on the rig's stand-in
// dispatcher with a PRD whose content arrives with its file, so nothing is fetched to load it.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { findElement, firstLine, hooksRenderer, importSrc, installDom, loadReact, press, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const EDITOR = "src/modules/prd-editor/PRDEditor.tsx";
const LOADED = "# Case PRD\n\nloaded text\n";
const EDITED = LOADED + "an unsaved line\n";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let editorMod: any;
  try { editorMod = await importSrc(EDITOR); } catch (e) { return cannotRun(EDITOR + " would not load: " + firstLine(e)); }
  dom.setConfirm(false);
  const { mount } = hooksRenderer(loadReact(), defer);
  let closes = 0;
  const props = {
    file: { name: "case-prd.md", content: LOADED, isExisting: true, projectId: "case-project", path: ".taskmaster/docs/case-prd.md" },
    isNewFile: false, project: { projectId: "case-project", name: "case-project" }, projectPath: "/tmp/case-project",
    onClose: () => { closes += 1; },
  };
  const inst = mount(editorMod.default, props);
  await settle(inst);
  const workspace = () => findElement(inst.out, (e: any) => typeof e.props?.onContentChange === "function");
  if (!workspace() || workspace().props.content !== LOADED) return cannotRun(EDITOR + " did not show the loaded PRD under the rig");

  press(dom.body, "Escape");
  await settle(inst);
  if (closes !== 1) return broken(EDITOR + ": Escape on an untouched PRD called onClose " + closes + " time(s), not once at once");

  workspace().props.onContentChange(EDITED);
  await settle(inst);
  if (workspace().props.content !== EDITED) return cannotRun(EDITOR + " did not take the edited text under the rig");
  press(dom.body, "Escape");
  await settle(inst);
  if (closes !== 1) return broken(EDITOR + ": Escape on a PRD with unsaved text closed the editor and dropped the text — no question was answered yes (confirm asked " + dom.asks.confirm.length + " time(s), answered no)");
  return held("untouched: Escape closed at once; edited: Escape left the editor open (" + (dom.asks.confirm.length ? "confirm asked and answered no" : "the editor's own question is showing") + ")");
});