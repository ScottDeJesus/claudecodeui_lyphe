// The card-config relay carries the diagnosed lane's width: GET /api/kanban-dispatch/settings answers diagnosedWidth
// from the dispatcher's diagnosed_width, and no width (each board's is its own); PUT {diagnosedWidth} relays --diagnosed-width alone and answers
// the value back; a value outside 1-4 or not whole is a 400 naming diagnosedWidth and reaches no dispatcher.
//
// protects: server/modules/kanban-dispatch/kanban-dispatch.routes.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { routesRig } from "../lib/dispatch_routes.mjs";

const config = (diagnosed: number) => JSON.stringify({ threshold: 0.8, age_days: 3, diagnosed_width: diagnosed, boards: {}, board_default: 1, path: "/nowhere/cards.toml" });

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await routesRig(t, "diagnosed-width", [
    { has: ["card", "config", "--diagnosed-width", "2"], stdout: config(2) },
    { has: ["card", "config"], stdout: config(3) },
  ]);
  await rig.open();
  let route: any;
  try {
    route = await rig.mount();
  } catch (e: any) {
    return cannotRun("the kanban-dispatch router would not mount: " + String(e?.message ?? e).split("\n")[0]);
  }
  const wrong: string[] = [];
  const got = await route("GET", "/settings");
  if (got.status !== 200 || got.json?.diagnosedWidth !== 3 || "width" in (got.json ?? {})) wrong.push("GET /settings answered " + got.status + " " + got.text.slice(0, 160) + ", not diagnosedWidth 3 and no shared width");

  const before = (await rig.calls()).length;
  const put = await route("PUT", "/settings", { diagnosedWidth: 2 });
  if (put.status !== 200 || put.json?.diagnosedWidth !== 2) wrong.push("PUT {diagnosedWidth: 2} answered " + put.status + " " + put.text.slice(0, 160) + ", not diagnosedWidth 2");
  const sent = (await rig.calls()).slice(before).map((c: any) => c.argv);
  const relayed = sent.find((argv: string[]) => argv.includes("--diagnosed-width"));
  if (!relayed) wrong.push("the PUT relayed no --diagnosed-width: the dispatcher heard " + JSON.stringify(sent));
  else {
    if (relayed[relayed.indexOf("--diagnosed-width") + 1] !== "2") wrong.push("the PUT relayed " + JSON.stringify(relayed));
    if (["--width", "--threshold", "--age-days"].some((f) => relayed.includes(f))) wrong.push("the PUT of diagnosedWidth alone also relayed " + JSON.stringify(relayed));
  }

  for (const bad of [0, 5, 1.5]) {
    const at = (await rig.calls()).length;
    const r = await route("PUT", "/settings", { diagnosedWidth: bad });
    if (r.status !== 400 || !/diagnosedWidth/.test(r.text)) wrong.push("PUT {diagnosedWidth: " + bad + "} answered " + r.status + " " + r.text.slice(0, 120));
    const more = (await rig.calls()).length - at;
    if (more !== 0) wrong.push("PUT {diagnosedWidth: " + bad + "} reached the dispatcher " + more + " time(s)");
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("GET carries diagnosedWidth 3 and no shared width; PUT {diagnosedWidth: 2} relayed --diagnosed-width 2 alone and answered 2; 0, 5 and 1.5 were 400s naming diagnosedWidth and reached no dispatcher");
});
