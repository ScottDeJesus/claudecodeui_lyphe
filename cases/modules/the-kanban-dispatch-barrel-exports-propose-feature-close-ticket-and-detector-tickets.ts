// DOOR: the kanban-dispatch barrel is the module's public surface. MAN-10046 states that proposeFeature, closeTicket and
// detectorTickets, beside fileTicket and clearTicket, are exported through it; a caller in another module (Cerberus's
// diagnosis) imports them from the barrel, never from kanban-dispatch.door.ts.
//
// protects: server/modules/kanban-dispatch/index.ts, server/modules/kanban-dispatch/kanban-dispatch.door.ts
// writes: none

import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const DOORS = ["fileTicket", "clearTicket", "proposeFeature", "closeTicket", "detectorTickets"];

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder = await scratchDir(t, "door-barrel");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  const barrel: Record<string, unknown> = await import("../../server/modules/kanban-dispatch/index.ts");
  const missing = DOORS.filter((name) => typeof barrel[name] !== "function");
  if (missing.length > 0) {
    return broken(`the kanban-dispatch barrel holds no ${missing.join(", ")} (${missing.map((name) => typeof barrel[name]).join(", ")}): a caller of the module's door cannot reach them`);
  }
  return held("the kanban-dispatch barrel exports fileTicket, clearTicket, proposeFeature, closeTicket and detectorTickets, each a function");
});
