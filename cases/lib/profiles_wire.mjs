// profiles_wire.mjs — Edit Agent Chains over a census the case says, every write under /api/agent-launch/ answered by the case.
//
// Usage (cases/shell/<name>.mjs):
//   const { page, strip, wire } = await openWire(t, { profiles: SAVED }, (call, held) => ({ status: 200, body: held, delay: 0 }));
//   wire   every write the page sent, { method, path, body }, oldest first. The answer is whatever the callback returns:
//          { status, body, delay? } — body is the census, or { error } for a refusal. Nothing reaches `launch-table`; the GET is the
//          running server's census reshaped by the case (profiles_strip.shape).
// NOTHING IS WRITTEN. The route is the browser context's, so a service worker's own fetch is answered here too.

import { withPage } from "./app.mjs";
import { openAgentChains, openAgents } from "./agents_settings.mjs";
import { shape, STRIP } from "./profiles_strip.mjs";

const LAUNCH = /\/api\/agent-launch(\/|\?|$)/;

export async function openWire(t, want, answer) {
  const page = await withPage(t);
  const wire = [];
  const state = { want, held: null };
  await page.context().route(LAUNCH, async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const real = await route.fetch();
      state.held = shape(state.want, await real.json());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state.held) });
    }
    let body = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    const call = { method: request.method(), path: new URL(request.url()).pathname, body };
    wire.push(call);
    const a = answer(call, state.held);
    if (a.delay) await new Promise((r) => setTimeout(r, a.delay));
    if (a.body && a.body.rows) state.held = a.body;
    return route.fulfill({ status: a.status, contentType: "application/json", body: JSON.stringify(a.body) }).catch(() => undefined);
  });
  await openAgents(page);
  await openAgentChains(page);
  return { page, wire, strip: page.locator(STRIP).first(), state };
}

export const PUT_PATH = "/api/agent-launch/profiles";
