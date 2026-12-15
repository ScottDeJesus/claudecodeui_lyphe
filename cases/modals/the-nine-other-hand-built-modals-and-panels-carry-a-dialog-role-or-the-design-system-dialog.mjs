// protects: src/modules/mcp/McpServerFormModal.tsx, src/modules/task-master/modals/CreateTaskModal.tsx, src/modules/task-master/modals/TaskDetailModal.tsx, src/modules/task-master/modals/TaskHelpModal.tsx, src/modules/task-master/modals/TaskMasterSetupModal.tsx, src/modules/prd-editor/modals/GenerateTasksModal.tsx, src/modules/prd-editor/modals/OverwriteConfirmModal.tsx, src/modules/version-upgrade/VersionUpgradeModal.tsx, src/modules/browser-use/BrowserUsePanel.tsx
// writes: none
//
// THE NINE OTHER HAND-BUILT OVERLAYS CARRY A DIALOG ROLE OR THE DESIGN SYSTEM'S DIALOG (card c-2728, the diagnosis's ALSO list). Each of these
// files draws a fixed overlay as plain divs: no role, no name, no focus trap, so Tab walks the page behind and Escape reaches nothing, the
// same fault as the New project wizard. The case reads each file's source from disk and holds each to one sentence: it must contain role="dialog",
// role="alertdialog", or a <Dialog, <DialogContent, <AlertDialog or <Sheet element of the design system. The BROKEN line names the files that
// do not. Nothing is run, nothing is written; no model call.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const FILES = [
  "src/modules/mcp/McpServerFormModal.tsx",
  "src/modules/task-master/modals/CreateTaskModal.tsx",
  "src/modules/task-master/modals/TaskDetailModal.tsx",
  "src/modules/task-master/modals/TaskHelpModal.tsx",
  "src/modules/task-master/modals/TaskMasterSetupModal.tsx",
  "src/modules/prd-editor/modals/GenerateTasksModal.tsx",
  "src/modules/prd-editor/modals/OverwriteConfirmModal.tsx",
  "src/modules/version-upgrade/VersionUpgradeModal.tsx",
  "src/modules/browser-use/BrowserUsePanel.tsx"
];
const SEMANTIC = /role=["'{]+\s*["']?(alert)?dialog|<(Alert)?Dialog(Content)?[\s>]|<Sheet(Content)?[\s>]/;

runCase(async () => {
  const lacking = [];
  for (const f of FILES) {
    let src;
    try { src = fs.readFileSync(fileURLToPath(new URL("../../" + f, import.meta.url)), "utf8"); } catch (e) { return cannotRun("cannot read " + f + ": " + e.message); }
    if (!SEMANTIC.test(src)) lacking.push(f.split("/").pop().replace(/\.tsx$/, ""));
  }
  if (lacking.length) return broken(lacking.length + " of " + FILES.length + " draw an overlay with no dialog role or Dialog/Sheet: " + lacking.join(", "));
  return held("all " + FILES.length + " files carry a dialog role or the design system's Dialog or Sheet");
});
