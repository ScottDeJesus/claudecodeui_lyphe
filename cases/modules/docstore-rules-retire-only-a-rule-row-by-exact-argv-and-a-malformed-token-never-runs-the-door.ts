// protects: server/modules/rules/docstore-rules.service.ts
// writes: none
//
// The Rules screen's retire is the one verb of the lane that changes the doc store, so it may reach only a rule row, by its token
// alone, and say exactly what the operator did. A stand-in named by DOCSTORE_BIN logs every argument it is handed, each in brackets:
// a token that is not INV-digits must never run it, a row of another kind must never be retired, and a rule row is retired by one
// argument array whose reason is a single argument (no shell ever splits it).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const SERVICE = "../../server/modules/rules/docstore-rules.service.ts";
const PREFIX = path.join(os.tmpdir(), "case-rules-retire-");
const RULE_ROW = '{"row":{"token":"INV-7","title":"Stand-in rule","governs":["hooks/a.py"],"package":{"repo":"house","path":".","name":"stand-in"},"body":"The rule text.","invariant_kind":"rule","updated_at":"2026-11-30T09:00:00Z"}}';
const OTHER_ROW = RULE_ROW.replace(/INV-7/g, "INV-8").replace('"invariant_kind":"rule"', '"invariant_kind":"invariant"');
const STAND_IN = [
  "#!/bin/bash",
  "{ printf 'CALL'; printf ' [%s]' \"$@\"; printf '\\n'; } >> \"$RULES_CASE_LOG\"",
  "case \"$1 $2\" in",
  "  'get INV-7') echo '" + RULE_ROW + "' ;;",
  "  'get INV-8') echo '" + OTHER_ROW + "' ;;",
  "  retire\\ *) echo '{\"retired\":\"stand-in\"}' ;;",
  "  *) echo \"docstore: $2 is not a live token (stand-in)\" >&2; exit 2 ;;",
  "esac",
  "",
].join("\n");
const MALFORMED = ["inv-7", "INV-7 ", " INV-7", "INV-7\n", "INV-", "INV-7; touch x", "../INV-7", "INV-7 --actor x", "", "INV-0x7"];
const EXPECTED_RETIRE = "CALL [retire] [INV-7] [--reason] [Removed by the operator on the Rules screen] [--actor] [operator:rules-screen]";

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

runCase(async () => {
  const dir = fs.mkdtempSync(PREFIX);
  const savedBin = process.env.DOCSTORE_BIN;
  const savedLog = process.env.RULES_CASE_LOG;
  try {
    const bin = path.join(dir, "docstore");
    const log = path.join(dir, "calls.log");
    fs.writeFileSync(bin, STAND_IN, { mode: 0o755 });
    fs.writeFileSync(log, "");
    process.env.DOCSTORE_BIN = bin;
    process.env.RULES_CASE_LOG = log;
    const service: any = await import(SERVICE);
    const calls = () => fs.readFileSync(log, "utf8").split("\n").filter(Boolean);

    for (const token of MALFORMED) {
      const row = await service.readDocstoreRule(token);
      if (row !== null) return broken("readDocstoreRule(" + JSON.stringify(token) + ") answered a row, not null");
      const retired = await service.retireDocstoreRule(token);
      if (retired !== false) return broken("retireDocstoreRule(" + JSON.stringify(token) + ") answered " + JSON.stringify(retired) + ", not false");
    }
    if (calls().length > 0) return broken("a token that is not INV-digits reached the docstore program: " + calls()[0]);

    if ((await service.readDocstoreRule("INV-8")) !== null) return broken("readDocstoreRule(INV-8) answered a row whose invariant_kind is invariant");
    if ((await service.retireDocstoreRule("INV-8")) !== false) return broken("retireDocstoreRule(INV-8) did not answer false for a row of kind invariant");
    const strayRetire = calls().find((line) => line.startsWith("CALL [retire]"));
    if (strayRetire) return broken("a row that is not a rule was retired: " + strayRetire);

    const row = await service.readDocstoreRule("INV-7");
    if (!row || row.token !== "INV-7" || row.packageName !== "stand-in" || row.body !== "The rule text." || row.updatedAt !== "2026-11-30T09:00:00Z")
      return broken("readDocstoreRule(INV-7) did not answer the stand-in's rule row: " + JSON.stringify(row));
    const retired = await service.retireDocstoreRule("INV-7");
    if (retired !== true) return broken("retireDocstoreRule(INV-7) answered " + JSON.stringify(retired) + ", not true");
    const retires = calls().filter((line) => line.startsWith("CALL [retire]"));
    if (retires.length !== 1) return broken("retireDocstoreRule(INV-7) ran retire " + retires.length + " times");
    if (retires[0] !== EXPECTED_RETIRE) return broken("retire was handed " + retires[0] + " — not " + EXPECTED_RETIRE);
    return held(MALFORMED.length + " malformed tokens never ran the door; INV-8 (kind invariant) answered null/false and was not retired; INV-7 was retired once by " + retires[0]);
  } finally {
    restore("DOCSTORE_BIN", savedBin);
    restore("RULES_CASE_LOG", savedLog);
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
