// protects: src/modules/prd-editor/hooks/usePrdDocument.ts, src/modules/prd-editor/hooks/usePrdSave.ts, src/modules/prd-editor/utils/fileName.ts, src/modules/prd-editor/PRDEditor.tsx, src/modules/prd-editor/PrdEditorWorkspace.tsx
// writes: none
// An opened PRD keeps the extension it was opened with. case-spec.md is opened while the project also holds
// case-spec.txt; with its filename untouched, Save must write case-spec.md at once (no overwrite confirm, since it is
// the editor's own file), Download must name the file case-spec.md, the overwrite prompt's label must read case-spec.md,
// and the workspace must hand Generate Tasks the name case-spec.md. PRDEditor and PrdEditorWorkspace run under node on
// the rig's stand-in dispatcher (lib/prd_editor_rig.mjs); fetch is wrapped to read each write's body.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { allElements, findElement, firstLine, hooksRenderer, importSrc, installDom, loadReact, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const EDITOR = "src/modules/prd-editor/PRDEditor.tsx";
const WORKSPACE = "src/modules/prd-editor/PrdEditorWorkspace.tsx";
const SAVE_PATH = "src/modules/prd-editor/hooks/usePrdDocument.ts + hooks/usePrdSave.ts + utils/fileName.ts";
const OPENED = "case-spec.md";
const SIBLING = "case-spec.txt";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let editorMod: any;
  let workspaceMod: any;
  let generateMod: any;
  try {
    editorMod = await importSrc(EDITOR);
    workspaceMod = await importSrc(WORKSPACE);
    generateMod = await importSrc("src/modules/prd-editor/modals/GenerateTasksModal.tsx");
  } catch (e) { return cannotRun("the PRD editor would not load: " + firstLine(e)); }

  // Every write's url and body, read off the wrapped fetch; every anchor the editor creates, for Download's name.
  const writes: { url: string; body: string }[] = [];
  const baseFetch = globalThis.fetch;
  const wrapped = async (url: any, init: any = {}) => {
    if ((init.method || "GET") !== "GET") writes.push({ url: String(url), body: typeof init.body === "string" ? init.body : String(init.body ?? "") });
    return baseFetch(url, init);
  };
  Object.defineProperty(globalThis, "fetch", { value: wrapped, configurable: true, writable: true });
  dom.window.fetch = wrapped;
  const anchors: any[] = [];
  const baseCreate = dom.document.createElement;
  dom.document.createElement = (tag: string) => { const el = baseCreate(tag); if (String(tag).toLowerCase() === "a") anchors.push(el); return el; };

  dom.setPrdFiles([{ name: OPENED }, { name: SIBLING }]);
  dom.setConfirm(true);
  const { mount } = hooksRenderer(loadReact(), defer);
  const props = {
    file: { name: OPENED, content: "case spec text\n", isExisting: true }, isNewFile: false, initialContent: "case spec text\n",
    project: { projectId: "case-project", name: "case-project" }, projectPath: "/tmp/case-project", onClose: () => {},
  };
  const inst = mount(editorMod.default, props);
  await settle(inst);
  const workspace = () => findElement(inst.out, (e: any) => typeof e.props?.onContentChange === "function");
  const confirm = () => findElement(inst.out, (e: any) => e.props && "isOpen" in e.props && typeof e.props.onConfirm === "function");
  if (!workspace()) return cannotRun(EDITOR + " did not reach its workspace under the rig");
  if (!confirm()) return cannotRun(EDITOR + " returned no overwrite confirm element");

  const fails: string[] = [];

  // PRDEditor: the overwrite prompt's label, built from the field while the prompt is closed.
  const label = String(confirm().props.fileName);
  if (label !== OPENED) fails.push(EDITOR + ": the overwrite prompt label reads " + label + ", not " + OPENED);

  // PRDEditor: Download's file name.
  try { workspace().props.onDownload(); } catch (e) { return cannotRun("Download threw under the rig: " + firstLine(e)); }
  const downloaded = anchors.length ? String(anchors[anchors.length - 1].download) : "(no anchor)";
  if (downloaded !== OPENED) fails.push(EDITOR + ": Download names the file " + downloaded + ", not " + OPENED);

  // PrdEditorWorkspace: mounted on the props PRDEditor hands it, the name it gives Generate Tasks.
  let ws: any;
  try { ws = mount(workspaceMod.default, { ...workspace().props }); await settle(ws); }
  catch (e) { return cannotRun(WORKSPACE + " would not mount under the rig: " + firstLine(e)); }
  const gen = allElements(ws.out).find((e: any) => e.type === generateMod.default);
  if (!gen) return cannotRun(WORKSPACE + " rendered no GenerateTasksModal element");
  if (String(gen.props.fileName) !== OPENED) fails.push(WORKSPACE + ": the workspace names the PRD " + gen.props.fileName + ", not " + OPENED);
  ws.unmount();

  // usePrdDocument + usePrdSave + fileName.ts: Save with the name untouched writes the opened file, no confirm.
  workspace().props.onContentChange("case spec text, edited\n");
  await settle(inst);
  const w0 = writes.length;
  workspace().props.onSave();
  await settle(inst);
  const made = writes.slice(w0);
  const asked = Boolean(confirm().props.isOpen);
  if (asked) fails.push(SAVE_PATH + ": saving the untouched " + OPENED + " opened the overwrite confirm for " + confirm().props.fileName);
  if (made.length !== 1 && !asked) return cannotRun("saving made " + made.length + " write(s), not 1 (alerts: " + (dom.asks.alert.join(" | ") || "none") + ")");
  if (made.length === 1) {
    const m = /"fileName"\s*:\s*"([^"]*)"/.exec(made[0].body) || /([\w.-]+\.(?:txt|md))/.exec(decodeURIComponent(made[0].url));
    if (!m) return cannotRun("the save write carries no file name in its body or url: " + made[0].url);
    if (m[1] !== OPENED) fails.push(SAVE_PATH + ": saving the untouched " + OPENED + " wrote " + m[1]);
  } else if (asked) {
    fails.push(SAVE_PATH + ": the untouched " + OPENED + " was not written (the save target is not the opened file)");
  }

  if (fails.length) return broken(fails.join("; "));
  return held("opened " + OPENED + " beside " + SIBLING + ": saved as " + OPENED + " with no confirm, downloaded as " + OPENED + ", prompt label and Generate Tasks name " + OPENED);
});