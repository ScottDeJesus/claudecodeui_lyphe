// protects: server/shared/cerberus-fix-types.ts, src/shared/cerberus-fix-types.ts, server/shared/cerberus-types.ts, src/shared/cerberus-types.ts
// writes: none
//
// ONE ADDRESS FOR THE CONTRACT (the arc's design; cerberus--fix-pipeline, interface G). The new types live in a sibling file,
// mirrored for the browser, and both cerberus-types.ts re-export it: nothing in it is redefined there. The Submission and the
// View each carry sizing: CerberusSizing | null. Read from the repo's files; nothing is run or written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string): string | null => { try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; } };
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/"/g, "'").replace(/\s+/g, "");
const SHAPES: Array<[string, RegExp]> = [
  ["automation with entry", /size:'fixable';by:'automation';entry:string;why:string/],
  ["command", /size:'fixable';by:'command';why:string/],
  ["change with rootCause and fix", /size:'fixable';by:'change';why:string;rootCause:string;fix:string/],
  ["you with what", /size:'fixable';by:'you';why:string;what:string/],
  ["feature too-big or design with title and words", /size:'feature';kind:('too-big'\|'design'|'design'\|'too-big');why:string;title:string;words:string/],
];
const typeBody = (text: string, name: string) => text.match(new RegExp("export type " + name + " = \\{([\\s\\S]*?)\\n\\};"))?.[1] ?? null;
const sizingOf = (text: string) => bare(text).match(/exporttypeCerberusSizing=([^=]*?)(;export|;$|$)/)?.[1] ?? "";

runCase(async () => {
  const wrong: string[] = [];
  const fixServer = read("server/shared/cerberus-fix-types.ts");
  const fixBrowser = read("src/shared/cerberus-fix-types.ts");
  if (fixServer === null) wrong.push("server/shared/cerberus-fix-types.ts is not there");
  if (fixBrowser === null) wrong.push("src/shared/cerberus-fix-types.ts is not there");
  if (fixServer !== null && fixBrowser !== null) {
    const sizing = sizingOf(fixServer);
    if (!sizing) wrong.push("the server fix-types file declares no CerberusSizing");
    const flat = sizing.replace(/;\}/g, "}").replace(/\{/g, "").replace(/\}/g, ";");
    for (const [label, shape] of SHAPES) if (!shape.test(flat)) wrong.push("CerberusSizing lacks the shape " + label);
    if (sizingOf(fixBrowser) !== sizing) wrong.push("the browser mirror's CerberusSizing differs from the server's");
  }
  for (const rel of ["server/shared/cerberus-types.ts", "src/shared/cerberus-types.ts"]) {
    const text = read(rel);
    if (text === null) { wrong.push(rel + " is not there"); continue; }
    if (!/export\s+(type\s+)?(\*|\{[^}]*\bCerberusSizing\b[^}]*\})\s+from\s+['"](\.\/|@\/shared\/)cerberus-fix-types(\.js)?['"]/.test(text)) wrong.push(rel + " does not re-export CerberusSizing from its cerberus-fix-types sibling");
    if (/export\s+type\s+CerberusSizing\b/.test(text)) wrong.push(rel + " declares CerberusSizing itself");
    for (const name of ["CerberusDiagnosisSubmission", "CerberusDiagnosisView"]) {
      const body = typeBody(text, name);
      // The browser half never carried the Submission (the agent hands it in on the server); where a contract holds it, it carries sizing.
      if (body === null) { if (name === "CerberusDiagnosisView" || rel.startsWith("server/")) wrong.push(rel + " holds no " + name); }
      else if (!/\bsizing:\s*CerberusSizing\s*\|\s*null;/.test(body)) wrong.push(rel + "'s " + name + " carries no sizing: CerberusSizing | null");
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("CerberusSizing's five shapes are declared once, mirrored for the browser, re-exported by both contracts, and both contracts' Submission and View carry sizing: CerberusSizing | null");
});
