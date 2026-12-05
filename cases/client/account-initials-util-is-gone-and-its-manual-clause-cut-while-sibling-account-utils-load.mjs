// protects: src/modules/accounts/utils/accountInitials.ts, docs/MANUAL.md, src/modules/accounts/utils/accountInUseUsage.ts, src/modules/accounts/utils/usageWindows.ts
// writes: none
//
// Card "accountInitials.ts has no caller left since its last call site was removed" (b-158 c-1994): the util's last call
// site (AccountRailButton's avatar) went in 9857244f9, so the card deletes the file and cuts the MANUAL clause naming it.
// This case holds that: the file is absent; no file under src/ names accountInitials; the MANUAL sentence naming MAN-8862
// still stands and no MANUAL line names utils/accountInitials; a signed-in page at 1440x900 and 390x844 cannot import
// the util from the dev client, while its siblings accountInUseUsage.ts and usageWindows.ts still load. A BROKEN line
// names each thing found wrong. Nothing is written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const UTIL = "src/modules/accounts/utils/accountInitials.ts";
const MANUAL = "docs/MANUAL.md";
const GONE = "/" + UTIL;
const SIBLINGS = ["/src/modules/accounts/utils/accountInUseUsage.ts", "/src/modules/accounts/utils/usageWindows.ts"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs|md)$/.test(e.name)) out.push(p);
  }
  return out;
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  if (fs.existsSync(path.join(REPO, UTIL))) wrong.push(`${UTIL} still stands`);
  const naming = walk(path.join(REPO, "src")).filter((f) => /\baccountInitials\b/.test(fs.readFileSync(f, "utf8")));
  if (naming.length) wrong.push(`accountInitials still named in ${naming.map((f) => path.relative(REPO, f)).join(", ")}`);
  const man = fs.readFileSync(path.join(REPO, MANUAL), "utf8");
  if (/utils\/accountInitials/.test(man)) wrong.push(`${MANUAL} still names utils/accountInitials`);
  if (!/MAN-8862/.test(man)) wrong.push(`${MANUAL} lost its MAN-8862 sentence`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async ({ gone, siblings }) => {
      const load = async (p) => {
        try { return { names: Object.keys(await import(p + "?case=" + Date.now())) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
      };
      const out = { w: window.innerWidth, gone: await load(gone), siblings: [] };
      for (const s of siblings) out.siblings.push([s, await load(s)]);
      return out;
    }, { gone: GONE, siblings: SIBLINGS });
    if (got.w !== size.viewport.width) wrong.push(`the page opened ${got.w} wide, not ${size.name}`);
    if (!got.gone.error) wrong.push(`at ${size.name} the dev client still serves ${UTIL} (exports ${got.gone.names.join(", ")})`);
    for (const [s, r] of got.siblings) {
      if (r.error) wrong.push(`at ${size.name} ${s} would not load: ${r.error}`);
      else if (!r.names.length) wrong.push(`at ${size.name} ${s} exports nothing`);
    }
    said.push(`${size.name}: util not served, siblings ${got.siblings.filter(([, r]) => !r.error).length}/2 load`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`accountInitials.ts is gone, nothing under src/ names it, the MANUAL drops its clause and keeps MAN-8862; ${said.join("; ")}`);
});
