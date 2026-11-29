// protects: src/modules/cerberus/sheet/DiagnosisSize.tsx, server/modules/cerberus/read-model/diagnosis-views.ts, server/modules/database/repositories/cerberus-diagnoses.db.ts
// writes: none
//
// A DIAGNOSIS MADE BEFORE SIZES IS NOT A NO-CAUSE FINDING (cerberus--fix-pipeline, interface G). Every diagnosis ended before
// the size landed stored sizing NULL, and many of them stored evidence [] while their summary named a cause (the evidence gate
// came later). The pill "No cause found" is the agent's own ending — sizing null beside no evidence, submitted on purpose — and
// must not be drawn over a diagnosis that was simply never sized. Scratch store; nothing live. The panel's DiagnosisSize is
// rendered to markup in a child with the browser tsconfig (its @/ is src/), with a t that returns its key.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TSX = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-presize-pill-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  let db: any;
  let views: any;
  try {
    db = await import(ROOT + "/server/modules/database/index.ts");
    views = await import(ROOT + "/server/modules/cerberus/read-model/diagnosis-views.ts");
  } catch (error) {
    return cannotRun("the database barrel or diagnosis-views.ts would not load: " + msg(error));
  }
  const T = Date.now() - 60000;
  const D = db.cerberusDiagnosesDb;
  try {
    db.getCerberusConnection();
    D.insert({ id: "presize", node: "case-node", check_key: "svc/presize", asked_by: "case", by: "you", model: "haiku", started_at: T });
    // As end was called before sizes: no sizing field at all.
    D.end("presize", "done", {
      endedAt: T + 1000,
      summary: "The check is red because of a standing backlog of 1171 open normalization issues.",
      evidence: JSON.stringify([]),
    });
  } catch (error) {
    return cannotRun("the scratch store would not take a diagnosis ended as before sizes: " + msg(error));
  }
  const view = views.diagnosisViewById("presize");
  if (!view) return cannotRun("diagnosisViewById read nothing for the ended diagnosis");
  const viewFile = path.join(dir, "view.json");
  fs.writeFileSync(viewFile, JSON.stringify(view));
  const render = path.join(dir, "render.tsx");
  fs.writeFileSync(
    render,
    [
      "import fs from 'node:fs';",
      "import { createElement } from 'react';",
      "import { renderToStaticMarkup } from 'react-dom/server';",
      "import { DiagnosisSize } from " + JSON.stringify(ROOT + "/src/modules/cerberus/sheet/DiagnosisSize.tsx") + ";",
      "const diagnosis = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));",
      "const t = (key: string) => key;",
      "process.stdout.write('MARKUP:' + renderToStaticMarkup(createElement(DiagnosisSize as any, { diagnosis, t })));",
    ].join("\n"),
  );
  let out = "";
  try {
    out = execFileSync(TSX, [render, viewFile], { encoding: "utf8", timeout: 90000, env: { ...process.env, TSX_TSCONFIG_PATH: ROOT + "/tsconfig.json" } });
  } catch (error) {
    return cannotRun("DiagnosisSize would not render: " + msg((error as any)?.stderr || error));
  }
  const markup = out.slice(out.indexOf("MARKUP:") + 7);
  if (out.indexOf("MARKUP:") < 0) return cannotRun("the render printed no markup: " + out.slice(0, 200));
  if (markup.includes("size_none")) {
    return broken(
      "a diagnosis ended before sizes (done, its summary naming a cause, evidence [], no size given; view sizing " +
        JSON.stringify(view.sizing) + ") is labeled “No cause found” in its Diagnosis panel: " + markup.slice(0, 160),
    );
  }
  return held("a diagnosis ended before sizes draws no “No cause found” pill (markup: " + (markup.slice(0, 120) || "nothing") + ")");
});
