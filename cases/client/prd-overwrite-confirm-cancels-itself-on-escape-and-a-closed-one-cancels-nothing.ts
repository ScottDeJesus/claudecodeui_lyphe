// protects: src/modules/prd-editor/modals/OverwriteConfirmModal.tsx
// writes: none
// The "File Already Exists" confirm the PRD editor opens over itself has an Escape of its own: with it open, Escape
// cancels it through onCancel and never confirms; with it closed, Escape cancels nothing. Its Escape is looked for
// first as a keydown listener on the page (the rig's document), then on the confirm's own elements (an onKeyDown, a
// dialog primitive's onEscapeKeyDown, or its onOpenChange(false)), so a confirm rebuilt on the shared Dialog holds too.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { allElements, firstLine, hooksRenderer, importSrc, installDom, loadReact, press, reactKey, runUnderSrcTsconfig, settle } from "../lib/prd_editor_rig.mjs";

runUnderSrcTsconfig(import.meta.url);

const MODAL = "src/modules/prd-editor/modals/OverwriteConfirmModal.tsx";

runCase(async (t: any) => {
  const defer = (f: () => unknown) => t.defer(f);
  const dom: any = installDom(defer);
  let mod: any;
  try { mod = await importSrc(MODAL); } catch (e) { return cannotRun(MODAL + " would not load: " + firstLine(e)); }
  if (typeof mod.default !== "function") return broken(MODAL + " has no default component");
  const { mount } = hooksRenderer(loadReact(), defer);
  let cancels = 0;
  let confirms = 0;
  const base = { isOpen: false, fileName: "case-prd.md", saving: false, onCancel: () => { cancels += 1; }, onConfirm: () => { confirms += 1; } };
  const inst = mount(mod.default, base);
  await settle(inst);
  press(dom.body, "Escape");
  if (cancels !== 0) return broken(MODAL + ": an Escape while the confirm was closed called onCancel");

  inst.props = { ...base, isOpen: true };
  inst.render();
  await settle(inst);
  press(dom.body, "Escape");
  await settle(inst);
  let how = "a keydown listener on the page";
  if (cancels === 0) {
    const els = allElements(inst.out);
    for (const el of els) {
      if (cancels > 0) break;
      if (typeof el.props.onKeyDown === "function") el.props.onKeyDown(reactKey("Escape"));
      if (cancels === 0 && typeof el.props.onEscapeKeyDown === "function") el.props.onEscapeKeyDown(reactKey("Escape"));
    }
    for (const el of els) {
      if (cancels > 0) break;
      if (typeof el.props.onOpenChange === "function") el.props.onOpenChange(false);
    }
    how = "the confirm's own elements";
  }
  if (cancels !== 1) return broken(MODAL + ": Escape with the overwrite confirm open called onCancel " + cancels + " time(s), not once — the confirm has no Escape of its own");
  if (confirms !== 0) return broken(MODAL + ": Escape confirmed the overwrite");
  return held("closed: Escape cancelled nothing; open: Escape cancelled once through " + how + " and confirmed nothing");
});