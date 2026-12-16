// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/modules/project-creation-wizard/FolderReadFailure.tsx
// writes: none
//
// THE FAILURE STRIP'S SENTENCE STAYS READABLE WHILE THE NEXT READ IS OUT (card c-2762). The wizard's Browse folders is opened on a good listing, the first folder pressed with its read answered 500 (the strip says the folder could not be read), then Try again pressed with the next read held 9 s: the list and strip are dimmed and unpressable, but the strip's sentence is still the one thing that says what went wrong, so axe's contrast rule must find it at 4.5:1 or more, in light and dark at 1440x900 and 390x844. Browser case; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";
import { SETUP, BROWSE, RAW, LISTING } from "../lib/folder_failed_read.mjs";

const stepOf = (name, body) => ({ step: name, run: "async ({page}) => {" + SETUP + body + "}" });

const GOOD = `
  const out = await begin();
  await openWizardBrowser(out);
  return out;
`;
const FAIL = `
  const out = await begin();
  await page.locator(DLG + ' button').filter({ hasText: 'zzfake-one' }).first().click();
  await sleep(1500);
  return out;
`;
const AGAIN = `
  const out = await begin();
  await page.locator(DLG + ' button').filter({ hasText: 'Try again' }).first().click();
  await sleep(1200);
  const d = await readDialog();
  out.strip = /could not be read|outside the folders/.test(d.text || '');
  out.reading = /Reading folders/.test(d.text || '') || (await page.locator(DLG + ' [aria-busy="true"]').count()) > 0;
  return out;
`;

const STEPS = [
  { fake: BROWSE, answer: 200, body: LISTING }, { open: "home" }, stepOf("good", GOOD),
  { fake: BROWSE, answer: 500, body: RAW }, stepOf("fail", FAIL),
  { fake: BROWSE, answer: "delay", ms: 9000 }, stepOf("again", AGAIN),
  { check: ["contrast"] },
];

function find(value, into) {
  if (value === null || typeof value !== "object") return;
  if (value.contrast && Array.isArray(value.contrast.offenders)) into.contrast = value.contrast;
  if (value.probe === "folder-failed") into.probes.push(value);
  for (const inner of Object.values(value)) find(inner, into);
}

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], themes: ["light", "dark"], steps: STEPS }), timeoutMs: 230000 });
  const into = { probes: [], contrast: null };
  for (const line of String(ran.stdout).split("\n")) { try { find(JSON.parse(line), into); } catch { continue; } }
  const again = into.probes.filter((p) => p.strip !== undefined);
  if (again.length < 4) return cannotRun("the walk gave " + again.length + " of 4 readings of the held read (exit " + ran.status + ")");
  if (again.some((p) => !p.strip || !p.reading)) return cannotRun("the failure strip or the held read was not on screen: " + JSON.stringify(again.map((p) => [p.strip, p.reading])));
  if (!into.contrast) return cannotRun("the walk returned no contrast answer (exit " + ran.status + ")");
  const bad = into.contrast.offenders.filter((o) => /could not be read|outside the folders/.test(o.text || o.name || ""));
  if (bad.length) return broken(bad.map((o) => o.variant + ": the strip's sentence " + String(o.why).replace(/^contrast /, "reads ")).join("; ") + " (src/modules/project-creation-wizard/FolderBrowserModal.tsx, FolderReadFailure.tsx)");
  return held("the failure strip's sentence kept 4.5:1 contrast or more while the next read was held out, in light and dark at 1440 and 390 wide");
});