// protects: server/index.ts
// writes: none
// The server entrypoint as written -> it builds the test-suite module over the one dispatcher store watch it starts, mounts
// its router at /api/test-suite behind authenticateToken, and starts and stops it (test-suite-screen, seams C and G). The
// module's own cases attach a stand-in watch and call start() themselves, so only this reading of server/index.ts sees an
// entrypoint that stopped starting the module: the routes would still answer and the face would never be told.
// INDEX is read; a probe points it at a copy.

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";

const INDEX = new URL("../../server/index.ts", import.meta.url);

runCase(async () => {
  const source = fs.readFileSync(INDEX, "utf8");
  const built = source.match(/const\s+(\w+)\s*=\s*createTestSuiteModule\(\s*(\w+)\s*\)/);
  if (!built) return broken("server/index.ts builds no createTestSuiteModule(<store watch>)");
  const mod = built[1];
  const watch = built[2];
  const at = (word) => new RegExp(word.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*"));
  const wants = [
    [new RegExp("const\\s+" + watch + "\\s*=\\s*createDispatcherStoreWatch\\("), "builds " + watch + " with createDispatcherStoreWatch"],
    [at(watch + ".start()"), "starts " + watch],
    [new RegExp("app\\.use\\(\\s*['\"]/api/test-suite['\"]\\s*,\\s*authenticateToken\\s*,\\s*" + mod + "\\.router\\s*\\)"), "mounts " + mod + ".router at /api/test-suite behind authenticateToken"],
    [at(mod + ".start()"), "calls " + mod + ".start()"],
    [at(mod + ".stop()"), "calls " + mod + ".stop()"],
  ];
  const missing = wants.filter((want) => !want[0].test(source)).map((want) => want[1]);
  if (missing.length > 0) return broken("server/index.ts no longer " + missing.join("; "));
  return held("server/index.ts builds " + mod + " over " + watch + ", mounts it behind authenticateToken, starts and stops it");
});
