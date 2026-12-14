// Which chrome-headless-shell a browser probe launches, said once for every probe in scripts/.
//
// CHROME_HEADLESS_SHELL wins when set. Otherwise the shell is the build the installed playwright-core
// names in its own browsers.json, under playwright's browser cache (PLAYWRIGHT_BROWSERS_PATH, else
// ~/.cache/ms-playwright). If that build is not on the box, the newest installed chromium_headless_shell
// build stands in. A build number was once written into each probe; the day playwright moved on and the
// old build was cleaned off, every probe died at spawn and its verdict said nothing about the app.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';

const MANIFEST_NAME = 'chromium-headless-shell';
const BUILD_DIR_PREFIX = 'chromium_headless_shell-';
const EXECUTABLE_IN_BUILD = path.join('chrome-headless-shell-linux64', 'chrome-headless-shell');

/** The chrome-headless-shell executable to launch; throws, naming what it looked for, when there is none. */
export function resolveHeadlessShell() {
  const override = process.env.CHROME_HEADLESS_SHELL;
  if (override) return override;
  const root = browsersRoot();
  const named = playwrightNamedShell(root);
  if (named && isExecutableFile(named)) return named;
  const newest = newestInstalledShell(root);
  if (newest) return newest;
  throw new Error(`no chrome-headless-shell under ${root} (playwright names ${named ?? 'no build'}): `
    + 'run `npx playwright install chromium-headless-shell` or set CHROME_HEADLESS_SHELL');
}

function browsersRoot() {
  return process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(homedir(), '.cache', 'ms-playwright');
}

/** The path of the build playwright-core itself would launch, or null when playwright-core is not installed. */
function playwrightNamedShell(root) {
  let packageDir;
  try {
    packageDir = path.dirname(createRequire(import.meta.url).resolve('playwright-core'));
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return null;
    throw error;
  }
  const { browsers } = JSON.parse(fs.readFileSync(path.join(packageDir, 'browsers.json'), 'utf8'));
  const entry = browsers.find((browser) => browser.name === MANIFEST_NAME);
  return entry ? path.join(root, BUILD_DIR_PREFIX + entry.revision, EXECUTABLE_IN_BUILD) : null;
}

function newestInstalledShell(root) {
  let names;
  try {
    names = fs.readdirSync(root);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const builds = names
    .filter((name) => name.startsWith(BUILD_DIR_PREFIX))
    .map((name) => ({ revision: Number(name.slice(BUILD_DIR_PREFIX.length)), executable: path.join(root, name, EXECUTABLE_IN_BUILD) }))
    .filter((build) => Number.isInteger(build.revision) && isExecutableFile(build.executable))
    .sort((a, b) => b.revision - a.revision);
  return builds[0]?.executable ?? null;
}

function isExecutableFile(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}
