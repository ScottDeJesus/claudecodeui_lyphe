// protects: server/modules/lean-context/
// writes: none
//
// ready asks the service's GET /health. A listed upstream is ok; an unlisted one is the upstream line naming the origin;
// a stopped service and a service that accepts and never answers are the down line, the silent one inside the 2-second
// bound. Stand-in service on a scratch loopback port (lib/lean_module.mjs); no model, nothing written outside scratch.

import { broken, held, runCase } from "../lib/case.mjs";
import { LINES, leanGround, standIn } from "../lib/lean_module.mjs";

const BOUND_MS = 4500; // the design bounds the ask at 2 seconds; the rest is the case's room

runCase(async (t: any) => {
  const service: any = await standIn(t);
  const ground: any = await leanGround(t, "lean-ready", { service });
  if (ground.missing) return broken(ground.missing);
  const { hooks } = ground;
  if (!hooks) return broken("the runtime context carries no lean hooks");
  const wrong: string[] = [];
  const api = "https://api.anthropic.com";
  const other = "https://gateway.example.net";

  const ok: any = await hooks.ready({ upstream: api });
  if (ok?.ok !== true) wrong.push(`a listed upstream answered ${JSON.stringify(ok)}`);

  const refused: any = await hooks.ready({ upstream: other });
  const wantUpstream = LINES.UPSTREAM.replace("<origin>", other);
  if (refused?.ok !== false || refused.line !== wantUpstream) wrong.push(`an unlisted upstream answered ${JSON.stringify(refused)}, not the upstream line naming ${other}`);

  service.mode.upstreams = [other, api];
  const second: any = await hooks.ready({ upstream: other });
  if (second?.ok !== true) wrong.push(`an upstream listed second answered ${JSON.stringify(second)}`);

  service.mode.hang = true;
  const began = Date.now();
  const silent: any = await hooks.ready({ upstream: api });
  const took = Date.now() - began;
  if (silent?.ok !== false || silent.line !== LINES.DOWN) wrong.push(`a service that never answers gave ${JSON.stringify(silent)}, not the down line`);
  if (took > BOUND_MS) wrong.push(`a silent service held ready for ${took} ms, past its 2-second bound`);
  service.mode.hang = false;

  await service.stop();
  const dead: any = await hooks.ready({ upstream: api });
  if (dead?.ok !== false || dead.line !== LINES.DOWN) wrong.push(`a stopped service gave ${JSON.stringify(dead)}, not the down line`);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(`listed upstreams ok (first and second); an unlisted one gave the upstream line naming its origin; a silent service gave the down line in ${took} ms; a stopped one gave the down line`);
});