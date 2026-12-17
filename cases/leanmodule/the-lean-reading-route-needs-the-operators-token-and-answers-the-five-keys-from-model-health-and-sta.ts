// protects: server/modules/lean-context/, server/index.ts
// writes: none
//
// GET /api/lean-context/reading?provider=&model=&sessionId= — the operator's token, then { available, why, running,
// freedTokens, keys }. Served by createLeanContextModule(app) on a loopback express app over the scratch database, the
// token made from its own secret, the service a stand-in whose /stats answers keys 7, freed_tokens 500.

import { broken, held, runCase } from "../lib/case.mjs";
import { LINES, leanGround, standIn } from "../lib/lean_module.mjs";

const KEYS = ["available", "freedTokens", "keys", "running", "why"];

runCase(async (t: any) => {
  const service: any = await standIn(t);
  const ground: any = await leanGround(t, "lean-reading", { service });
  if (ground.missing) return broken(ground.missing);
  const { door } = ground;
  const wrong: string[] = [];
  const id = ground.newChat(true, false);
  const route = (provider: string, model: string, session: string | null) =>
    `/api/lean-context/reading?provider=${encodeURIComponent(provider)}&model=${encodeURIComponent(model)}${session ? `&sessionId=${session}` : ""}`;
  const shape = (b: any) => Object.keys(b ?? {}).sort().join(",");

  const signedOut = await door(route("claude", "opus[1m]", id), { auth: false });
  if (signedOut.status !== 401 && signedOut.status !== 403) wrong.push(`the route answered ${signedOut.status} without a token, not 401`);

  const opus = await door(route("claude", "opus[1m]", id));
  const b = opus.json;
  if (opus.status !== 200) wrong.push(`Opus answered ${opus.status} ${opus.text.slice(0, 120)}`);
  else {
    if (shape(b) !== KEYS.join(",")) wrong.push(`Opus's answer has keys ${shape(b)}, not ${KEYS.join(",")}`);
    if (b.available !== true || b.running !== true || b.freedTokens !== 500 || b.keys !== 7) wrong.push(`Opus's answer was ${opus.text.slice(0, 200)}, not available/running with 500 tokens and 7 keys`);
    if (b.why) wrong.push(`an available model carries why ${JSON.stringify(b.why)}`);
  }

  const fable = await door(route("claude", "fable", id));
  if (fable.json?.available !== true) wrong.push(`Fable answered ${fable.text.slice(0, 160)}, not available`);

  const sonnet = await door(route("claude", "sonnet[1m]", id));
  if (sonnet.json?.available !== false || sonnet.json?.why !== LINES.MODEL) wrong.push(`Sonnet answered ${sonnet.text.slice(0, 200)}, not available false with the model line`);
  if (sonnet.json?.running !== true) wrong.push("Sonnet's answer did not carry running true from /health");

  const other = await door(route("codex", "gpt-5", id));
  if (other.json?.available !== false || other.json?.why !== LINES.MODEL) wrong.push(`a codex ask answered ${other.text.slice(0, 200)}, not available false with the model line`);

  const noSession = await door(route("claude", "opus[1m]", null));
  if (noSession.json?.running !== true || noSession.json?.freedTokens !== null || noSession.json?.keys !== null) wrong.push(`with no session id the answer was ${noSession.text.slice(0, 200)}, not null freedTokens and keys`);

  await service.stop();
  const down = await door(route("claude", "opus[1m]", id));
  if (down.status !== 200 || down.json?.running !== false || down.json?.freedTokens !== null || down.json?.keys !== null) wrong.push(`with the service stopped the answer was ${down.status} ${down.text.slice(0, 200)}, not 200 running false with null figures`);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("signed out refused; Opus and Fable available with 500 tokens and 7 keys; Sonnet and codex available false with the model line; no session id and a stopped service gave null figures, the stopped one running false");
});