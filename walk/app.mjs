// CloudCLI's adapter for the house's walk library (hooks/web_walk, SEAM 3): how a browser context is signed in, how it
// wears a theme from first paint, how the library knows the app is up, and how the navigation is reached on a phone.
// Every address arrives in env from the house registry (hooks/web_walk/apps.toml); none is written here.
import { isAbsolute, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const PREFERENCES_URL = /\/api\/user\/preferences(?:[?#].*)?$/;
/** The localStorage key of the session (src/shared/authToken.ts AUTH_TOKEN_KEY). */
const AUTH_TOKEN_KEY = 'auth-token';
const SIGN_IN_LIMIT_MS = 15_000;
const READY_LIMIT_MS = 45_000;
const UNFOLD_LIMIT_MS = 8_000;
/** How long a standing rail is waited for before a door is pressed to bring it out (see unfold). */
const RAIL_SETTLE_MS = 4_000;
/** How many times unfold presses a door when no place shows after the press. */
const UNFOLD_ATTEMPTS = 2;
/** The Files view's label (locales/en common.json tabs.files), typed into the command palette. */
const FILES_VIEW_LABEL = 'Files';
/** The Git view's label (locales/en common.json tabs.git), typed into the command palette. */
const GIT_VIEW_LABEL = 'Git';
/** The sentence GitPanel's spinner shows until the first git read lands. */
const GIT_READING_TEXT = "Reading this project's git state";
/** DirectoryListing's empty folder title: a listed folder with no rows. */
const EMPTY_FOLDER = 'Nothing in this folder';
/** The workspace's loading view's heading (WorkspaceStateView.tsx, mainContent.loading). */
const WORKSPACE_LOADING = 'Loading CloudCLI';
/** The sessions home's address (src/shared/constants.ts SESSIONS_HOME_PATH), where a bare root lands. */
const SESSIONS_HOME_PATH = '/home';
/** The workspace's own root with a query, which the landing rule leaves on the workspace (see ready). */
const WORKSPACE_ADDRESS = '/?walk';
/**
 * What a walk's pages see of the signed-in account's stored preferences whatever the account holds: English labels (the
 * dictionary names things by their English words), an expanded sidebar and every rail button shown. Laid over the stored answer for this context only; nothing is written to the account.
 */
const WALK_PREFERENCES = Object.freeze({
  userLanguage: 'en',
  uiPreferences: Object.freeze({ sidebarVisible: true, hideFilesTab: false, hideGitTab: false, hideBrowserTab: false }),
});

/** A context signed in through the registry's signin module: its token() (checked on {api}/api/auth/user), else its DEV_USER's {api}/api/auth/login, seeded as localStorage auth-token. */
export async function context(browser, options, env) {
  const kit = await kitOf(env);
  const token = typeof kit.token === 'function' ? await mintedBy(kit, env.api) : await signIn(env.api, kit.DEV_USER);
  const browserContext = await browser.newContext(options);
  await browserContext.addInitScript(([key, value]) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // A sandboxed frame has an opaque origin and no storage; it needs no token.
    }
  }, [AUTH_TOKEN_KEY, token]);
  // The third-party calls the kit answers itself (GitHub's anonymous quota), so the console holds the app's own errors only.
  for (const { pattern, body } of kit.STUBBED_REQUESTS ?? []) {
    await browserContext.route(pattern, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
  }
  return browserContext;
}

/** Pins the stored theme (follow-the-sun off) on this context's own preference reads, and draws the matching scheme. */
export async function theme(browserContext, name) {
  await browserContext.route(PREFERENCES_URL, async (route) => {
    // A walk never writes the account: a preference write from the page is answered here and sent nowhere.
    if (route.request().method() !== 'GET') return route.fulfill({ status: 200, json: { success: true } });
    let answer;
    try {
      answer = await route.fetch();
    } catch {
      // The API dropped the read (or the context is closing): the page gets what it would have got with no pin.
      return route.fallback();
    }
    const body = await answer.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return route.fulfill({ response: answer });
    const stored = body.preferences && typeof body.preferences === 'object' ? body.preferences : {};
    body.preferences = {
      ...stored,
      ...WALK_PREFERENCES,
      uiPreferences: { ...stored.uiPreferences, ...WALK_PREFERENCES.uiPreferences },
      theme: name,
      themeFollowsSun: false,
    };
    return route.fulfill({ response: answer, json: body });
  });
  browserContext.on('page', (page) => {
    page.emulateMedia({ colorScheme: name }).catch(() => null);
  });
}

/**
 * Resolves once the app is signed in and the workspace is on screen. A bare root opens on the sessions home, drawn over the
 * workspace (useHeldWorkspace's landing rule); an address with a query is left alone, so WORKSPACE_ADDRESS stands the
 * workspace itself on screen. Throws fault "sign-in" when the sign-in form shows, "app-down" when the app draws no shell, and
 * "adapter", naming the controls sought, when the shell drew but no workspace control showed: the app is up and this
 * adapter's landmark no longer matches it (a renamed or moved control), which is the helper's breakage, never an outage.
 */
export async function ready(page, env) {
  // The sidebar region is in the page from the first render and always hidden (ProjectSidebarRegion keeps it mounted for the
  // Settings dialog): the shell is drawn once it is attached.
  const shell = page.locator('[data-sidebar-region="aside"]');
  const signInForm = page.locator('input[type="password"]');
  await waitFor(shell.or(signInForm).first(), 'attached', 'app-down', `the app drew no shell within ${READY_LIMIT_MS} ms at ${env.base}`);
  if (await signInForm.filter({ visible: true }).count()) {
    throw faulted('sign-in', `${env.base} drew its sign-in form: the walk's token was not taken`);
  }
  const at = new URL(page.url());
  // The home's address follows the landing by a replace in an effect, so the page may still stand at the bare root.
  if ((at.pathname === '/' && at.search === '') || at.pathname === SESSIONS_HOME_PATH) await page.goto(new URL(WORKSPACE_ADDRESS, env.base).href);
  // The way to every place marks the workspace: at a desk the standing rail's own head press (PlacesRail.tsx, where
  // PlacesMenu then draws nothing), else the Places menu's button in a head.
  const workspace = railHead(page).or(placesMenu(page)).filter({ visible: true }).first();
  await workspaceLoaded(page);
  await waitFor(workspace, 'visible', 'adapter', `the shell drew at ${env.base} but no workspace control showed within ${READY_LIMIT_MS} ms: sought the rail head [data-places-rail-head] or the Places "Menu" button; the adapter's landmark no longer matches the app`);
}

async function waitFor(locator, state, fault, why) {
  try {
    await locator.waitFor({ state, timeout: READY_LIMIT_MS });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    throw faulted(fault, why);
  }
}

/**
 * Makes the places rail's buttons reachable, so a route's {mark: <place id>} finds its place in every layout. First the
 * Settings panel a previous screen left open is closed (it stands over the rail). When a rail place is already on
 * screen (the rail standing at a desk), nothing is pressed. Otherwise one door brings the rail out: the Places menu's
 * button (on a phone, the drawer), else the rail's own head (a rail folded at a desk).
 */
export async function unfold(page) {
  await workspaceLoaded(page);
  await closeSettings(page);
  const railPlaces = page.locator('[data-places-rail-nav] [data-place]').filter({ visible: true });
  // A standing rail is drawn a beat after the Menu button and the rail head are (the pages draw their heads first), and both
  // doors TOGGLE it: pressed after the rail has drawn, a door folds it away and no place shows. So a rail still coming is
  // waited for before any door is pressed, and a press is checked: when no place shows after it, the rail is looked at again
  // before the next press.
  if (await railPlaces.first().waitFor({ state: 'visible', timeout: RAIL_SETTLE_MS }).then(() => true, () => false)) return;
  const doors = [placesMenu(page), railHead(page)];
  for (let attempt = 0; attempt < UNFOLD_ATTEMPTS; attempt += 1) {
    for (const door of doors) {
      const shown = door.filter({ visible: true });
      if (!(await shown.count())) continue;
      await shown.first().click();
      if (await railPlaces.first().waitFor({ state: 'visible', timeout: UNFOLD_LIMIT_MS }).then(() => true, () => false)) return;
      break;
    }
    if (await railPlaces.count()) return;
  }
}

async function kitOf(env) {
  if (!env.signin) throw faulted('sign-in', 'the registry row for cloudcli names no signin module');
  try {
    return await import(pathToFileURL(env.signin).href);
  } catch (error) {
    throw faulted('sign-in', `${env.signin} could not be loaded: ${error.message}`);
  }
}

/**
 * A signin module that signs its own token (walk/signin.mjs: the box's own user, the app's own secret) is asked for it, and
 * {api}/api/auth/user is asked whether it takes it before any page opens: signing makes no call, so this is where a down
 * api faults app-down at once instead of every screen waiting out its landmark.
 */
async function mintedBy(kit, api) {
  let token;
  try {
    token = await kit.token();
  } catch (error) {
    throw faulted('sign-in', `the signin module could not sign a token: ${error.message}`);
  }
  if (typeof token !== 'string' || !token) throw faulted('sign-in', "the signin module's token() gave no token");
  let response;
  try {
    response = await fetch(new URL('/api/auth/user', api), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(SIGN_IN_LIMIT_MS),
    });
  } catch (error) {
    throw faulted('app-down', `${api} did not answer the token check: ${error.cause?.code ?? error.message}`);
  }
  if (response.status === 401 || response.status === 403) {
    const signed = kit.signing?.();
    const how = signed ? ` signed for ${signed.username} with the secret from ${signed.secretFrom}` : '';
    throw faulted('sign-in', `${api}/api/auth/user answered ${response.status} to the signin module's token${how}: the server reads another secret or user`);
  }
  if (!response.ok) throw faulted('app-down', `${api}/api/auth/user answered ${response.status} to the token check`);
  return token;
}

async function signIn(api, user) {
  if (!user?.username || !user?.password) throw faulted('sign-in', 'the signin module exports neither token() nor DEV_USER {username, password}');
  let response;
  try {
    response = await fetch(new URL('/api/auth/login', api), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user.username, password: user.password }),
      signal: AbortSignal.timeout(SIGN_IN_LIMIT_MS),
    });
  } catch (error) {
    throw faulted('app-down', `${api} did not answer the sign-in: ${error.cause?.code ?? error.message}`);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.token !== 'string') {
    throw faulted('sign-in', `${api}/api/auth/login answered ${response.status} with no token for ${user.username}`);
  }
  return body.token;
}

/**
 * Waits until the workspace's loading view ("Loading CloudCLI") is gone. A rail press made while it shows is lost: the workspace
 * mounts and stands on the place it last stood on, so the screen's tab or heading never shows. Fail-open: a view still loading
 * at the limit is left to the screen's own landmark to report.
 */
async function workspaceLoaded(page) {
  const loading = page.getByRole('heading', { name: WORKSPACE_LOADING, exact: true });
  await loading.waitFor({ state: 'hidden', timeout: READY_LIMIT_MS }).catch((error) => {
    if (error.name !== 'TimeoutError') throw error;
  });
}

/**
 * Called by the walk library after a screen's address is opened or its page reloaded: waits out the workspace's loading view, so a
 * screen reached by address (a chat at /session/{id}) is looked for once the pane is drawn, not inside the startup projects read.
 */
export async function landed(page, env) {
  // Just after the address loads the app may not have drawn its loader yet, so a bare wait for it to be hidden passes at once:
  // the workspace's own control is drawn first (in the same render as the loader), then the loader is waited out.
  await waitFor(railHead(page).or(placesMenu(page)).filter({ visible: true }).first(), 'visible', 'adapter', `no workspace control showed within ${READY_LIMIT_MS} ms of opening ${page.url()} at ${env.base}`);
  await workspaceLoaded(page);
}

/** Closes the Settings panel when it shows (its heading "Settings"), by its own close button (Settings.tsx, settings close). */
async function closeSettings(page) {
  const panel = page.getByRole('heading', { name: 'Settings', exact: true }).filter({ visible: true });
  if (!(await panel.count())) return;
  await page.getByRole('button', { name: "Close", exact: true }).filter({ visible: true }).first().click();
  await panel.first().waitFor({ state: 'hidden', timeout: UNFOLD_LIMIT_MS });
}

/** The standing rail's head press (PlacesRail.tsx, data-places-rail-head), which folds and unfolds the rail at a desk. */
function railHead(page) {
  return page.locator('[data-places-rail-head]');
}

/** The Places menu's button (PlacesMenu.tsx, places.menu), which brings the rail out where it is hidden: on a phone, as a drawer. */
function placesMenu(page) {
  return page.getByRole('button', { name: 'Menu', exact: true });
}

/** The screens' moves (a dictionary entry's `move`), each called with the page, the screen's parameters and env. */
export const moves = Object.freeze({ 'files-tab': openFilesTab, 'git-tab': openGitTab, 'open-file': openFile });

/** A view with no place on the rail, through the command palette: its nav row is named "Go to <label>" and runs setActiveTab. */
async function openViewThroughPalette(page, viewLabel) {
  const paletteRow = `Go to ${viewLabel}`;
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog').filter({ visible: true }).last();
  await palette.waitFor({ state: 'visible', timeout: UNFOLD_LIMIT_MS });
  await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill(viewLabel);
  const row = palette.getByRole('option', { name: paletteRow, exact: true }).or(palette.getByRole('button', { name: paletteRow, exact: true }));
  await row.first().click({ timeout: UNFOLD_LIMIT_MS });
}

/** The Git tab: ready once its Source control section shows and has read the repository. GitPanel draws that section in every
 *  state, its reading spinner included, so the tab counts as open only when the spinner is gone (a shot never pictures it). */
async function openGitTab(page) {
  await openViewThroughPalette(page, GIT_VIEW_LABEL);
  await page.getByRole('region', { name: 'Source control', exact: true }).waitFor({ state: 'visible', timeout: READY_LIMIT_MS });
  await page.getByText(GIT_READING_TEXT, { exact: true }).waitFor({ state: 'hidden', timeout: READY_LIMIT_MS });
}

/** The Files tab (ProjectCommandPalette's Files row runs setActiveTab('files')). */
async function openFilesTab(page) {
  await openViewThroughPalette(page, FILES_VIEW_LABEL);
  // The strip draws before the listing has read its folder: the tab counts as open once a row (or the empty folder's
  // sentence) shows, so a shot never pictures "Reading this folder…".
  const listing = page.getByRole('region', { name: 'Folder contents', exact: true });
  await listing.getByRole('button').or(listing.getByText(EMPTY_FOLDER, { exact: true })).first().waitFor({ state: 'visible', timeout: READY_LIMIT_MS });
}

/**
 * Opens params.file (an absolute path) as a person does: the strip's folder that holds it (the deepest, since ~/.claude and its repositories are
 * both folders), back to that folder's top by its breadcrumb, then each folder of the path and the file in the listing.
 */
async function openFile(page, params) {
  const strip = page.getByRole('group', { name: 'Folders', exact: true });
  await strip.waitFor({ state: 'visible', timeout: READY_LIMIT_MS });
  const roots = await strip.locator('button[title]').evaluateAll((chips) => chips.map((chip) => ({ path: chip.title, pressed: chip.getAttribute('aria-pressed') === 'true' })));
  const { root, segments } = placeOf(roots, String(params.file));
  if (!root.pressed) await strip.getByTitle(root.path, { exact: true }).click();
  const crumbs = page.getByRole('navigation', { name: 'Folder path', exact: true }).getByRole('button');
  if (await crumbs.count()) await crumbs.first().click();
  const listing = page.getByRole('region', { name: 'Folder contents', exact: true });
  // A folder's read is as slow as the Files tab's own (openFilesTab waits READY_LIMIT_MS for it), so each press waits that long for its row.
  for (const segment of segments) await listing.getByTitle(segment, { exact: true }).first().click({ timeout: READY_LIMIT_MS });
}

/** The strip folder holding the file and the names to press under it; throws naming the folders when none holds it. */
function placeOf(roots, file) {
  // Absolute only: a relative path would resolve against whichever chip the context last pressed, which a walk cannot choose.
  if (!isAbsolute(file)) throw new Error(`file "${file}" is not an absolute path; give the file's full path under a folder of the Files strip`);
  const wanted = posix.normalize(file);
  const root = roots.filter((each) => wanted.startsWith(each.path + '/')).sort((a, b) => b.path.length - a.path.length)[0];
  if (!root) {
    throw new Error(`no folder on the Files strip holds ${wanted}: Files browses the git repositories and pinned folders (${roots.map((each) => each.path).join(', ')}), never a chat's own project`);
  }
  return { root, segments: posix.relative(root.path, wanted).split('/') };
}

function faulted(fault, why) {
  return Object.assign(new Error(why), { fault });
}
