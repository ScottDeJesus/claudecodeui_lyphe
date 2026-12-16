// at_work_reload.mjs — the reload step every At work walk uses when it fakes GET /api/dispatch-souls/launches (card c-2777).
//   reloadStep(view) -> the source of a web-walk step: keeps the view (floor or list) in localStorage, silences the page's socket, reloads, and waits for the first paint.
// Why the socket is silenced: SoulLaunchFeed republishes every soul_launch_state frame whole and the REST seed never overwrites a newer reading, so on a box with running
// agents the first live frame replaces the faked roster and the floor draws the live agents. A socket routed to nothing never delivers that frame, so the fake holds.
// The route is set before the reload so it covers the connection the reloaded page opens.
export const reloadStep = (view) => "async ({page}) => { await page.evaluate((v) => localStorage.setItem('at-work.view', v), " + JSON.stringify(view) + "); await page.routeWebSocket(() => true, () => {}); await page.reload(); await page.waitForTimeout(2500); }";
