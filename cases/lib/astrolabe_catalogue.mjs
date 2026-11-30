// astrolabe_catalogue.mjs — the Astrolabe style guide copy (design-system/astrolabe) served from disk to a page of the
// checks browser under a made-up origin, the way its catalogue shows a component page: the page's own HTML with the
// catalogue's components/bundle.css, React 18.3.1's UMD build (from the repo's node_modules) and components/bundle.js
// put in its head, so window.React, window.ReactDOM and window.Astrolabe stand before the page's script. Every request
// off that origin is refused (the Geist font link included). Nothing is written.
//
//   await onCatalogue(page, size, "components/Slider/preview.html", async (errors) => { ... });
//   await onCatalogue(page, size, null, async (errors) => { ... });   // a bare page holding only the head

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DESIGN_SYSTEM = path.join(REPO, "design-system");
export const ASTROLABE = path.join(DESIGN_SYSTEM, "astrolabe");
export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];

const ORIGIN = "http://astrolabe-catalogue.case";
const REACT = {
  "/__react/react.js": path.join(REPO, "node_modules/react/umd/react.production.min.js"),
  "/__react/react-dom.js": path.join(REPO, "node_modules/react-dom/umd/react-dom.production.min.js"),
};
const HEAD =
  '<link rel="stylesheet" href="/components/bundle.css">' +
  '<script src="/__react/react.js"></script><script src="/__react/react-dom.js"></script>' +
  '<script src="/components/bundle.js"></script>';
const BARE = '<!doctype html><html lang="en"><head><meta charset="utf-8">' + HEAD + '</head><body><div id="root"></div></body></html>';
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

/** The first React UMD file that is not on disk, or null when both are. */
export function missingReact() {
  return Object.values(REACT).find((file) => !fs.existsSync(file)) || null;
}

/** A file of the style guide as text, or null when it is not there. */
export function readGuide(rel) {
  const file = path.join(DESIGN_SYSTEM, rel);
  return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, "utf8") : null;
}

/**
 * Show one page of the catalogue (rel under design-system/astrolabe, or null for a bare page with the head) at size,
 * hand body the list the page's uncaught errors land in, and take the route and the listener off again.
 */
export async function onCatalogue(page, size, rel, body) {
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 160));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/__bare") return route.fulfill({ contentType: "text/html", body: BARE });
      if (REACT[url.pathname]) return route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(REACT[url.pathname]) });
      const file = path.resolve(ASTROLABE, decodeURIComponent(url.pathname).replace(/^[/]+/, ""));
      if (!file.startsWith(ASTROLABE + "/") || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      if (path.extname(file) === ".html") {
        const html = fs.readFileSync(file, "utf8");
        const at = html.search(/<\/head>/i);
        return route.fulfill({ contentType: "text/html", body: at >= 0 ? html.slice(0, at) + HEAD + html.slice(at) : HEAD + html });
      }
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
    }));
    await page.goto(ORIGIN + (rel ? "/" + rel.split("/").map(encodeURIComponent).join("/") : "/__bare"), { waitUntil: "load" });
    return await body(errors);
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}
