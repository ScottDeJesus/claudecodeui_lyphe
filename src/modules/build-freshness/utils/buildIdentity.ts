/** Where a built page's content-hashed files live; the dev client's index.html names none. */
const HASHED_ASSET_PREFIX = '/assets/';

/** The page the production client serves at every address; reading it says which build is served now. */
const SERVED_PAGE_PATH = '/index.html';

/**
 * The hashed entry script and stylesheets a page names, sorted and joined: the first half of a build's identity.
 *
 * The names are content hashes, so a forced rebuild of unchanged source reads the same and raises no
 * notice. A change to a lazy chunk still reaches the entry's name: every importer carries the names of
 * the chunks it loads in its own bytes, so a renamed chunk renames each importer up to the entry.
 * Null for a page that names no hashed file (the dev client, served from source).
 */
export function readAssetNames(page: Document): string | null {
  const names = [...page.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]')]
    .map((element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '')
    .filter((name) => name.startsWith(HASHED_ASSET_PREFIX))
    .sort();
  return names.length > 0 ? names.join(' ') : null;
}

/**
 * The page's own inline scripts (the boot report, the boot retry, the worker registration), joined: the
 * second half of a build's identity. index.html is a build input whose inline code renames no hashed
 * file. Read from a served page only: the live document may gain inline scripts at run time.
 */
export function readInlineScripts(page: Document): string {
  return [...page.querySelectorAll('script:not([src])')].map((script) => script.textContent ?? '').join('\n');
}

/**
 * The page the server answers with now, or null when it answered none.
 * `no-store` keeps the HTTP cache out of it, and the service worker leaves a no-store request to the
 * network (public/sw.js), so the answer is never an old copy. A network failure rises as fetch's TypeError.
 */
export async function fetchServedPage(): Promise<Document | null> {
  const response = await fetch(SERVED_PAGE_PATH, { cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) return null;
  return new DOMParser().parseFromString(await response.text(), 'text/html');
}
