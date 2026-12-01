// The production client on :5184 serves Brotli twins made at quality 10 (card c-1623: quality 11 cost 12.3 s of
// each build for 1.9% fewer bytes). The live build is .prod-client/current; its stamp <build>.brotli-twins says the
// settings the build made its twins with. A fresh Chromium of the repo's own playwright, service workers blocked, loads
// the page at 1440x900 and then 390x844; every script and stylesheet under /assets/ that the page fetches and whose file
// is 1 KiB or more (smaller files get no twin) must come back Content-Encoding br, decode to the file's bytes, and its
// .br twin on disk must equal a quality-10 compression of the file (with the size hint the build passes; Brotli is
// deterministic, so a twin made at 11 differs). A build swapped in mid-read ends it CANNOT RUN. Nothing is written.
//
// protects: vite-plugins/precompressedAssets.js, scripts/prod-client-build.sh
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";

import { broken, CannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CURRENT = path.join(REPO, ".prod-client", "current");
const ORIGIN = "http://127.0.0.1:5184";
const QUALITY = 10;
const OLD_QUALITY = 11;
const MIN_BYTES = 1024;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const LOAD_MS = 30000;
const IDLE_MS = 8000;
const SHOWN = 4;
const ASSET = /^\/assets\/.+\.(?:js|css)$/;

function liveBuild() {
  try {
    return fs.realpathSync(CURRENT);
  } catch (error) {
    throw new CannotRun(`${CURRENT} does not resolve (${error.code}) — no production build to read`);
  }
}

const madeAt = (body, quality) =>
  brotliCompressSync(body, {
    params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: body.length },
  });

/** Which quality made this twin of body: "10", "11" or "neither". */
function qualityOf(body, twin) {
  if (madeAt(body, QUALITY).equals(twin)) return String(QUALITY);
  if (madeAt(body, OLD_QUALITY).equals(twin)) return String(OLD_QUALITY);
  return "neither 10 nor 11";
}

runCase(async (t) => {
  const build = liveBuild();
  const stampFile = build + ".brotli-twins";
  let stamp;
  try {
    stamp = fs.readFileSync(stampFile, "utf8").trim();
  } catch (error) {
    stamp = `(no stamp: ${error.code})`;
  }
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  t.defer(() => browser.close());

  const wrong = [];
  const twinQuality = new Map();
  const served = new Set();
  for (const viewport of SIZES) {
    const size = `${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport, serviceWorkers: "block" });
    const page = await context.newPage();
    const answers = [];
    page.on("response", (answer) => {
      const url = new URL(answer.url());
      if (url.origin === ORIGIN && ASSET.test(url.pathname)) answers.push(answer);
    });
    try {
      await page.goto(ORIGIN + "/", { waitUntil: "load", timeout: LOAD_MS });
    } catch (error) {
      throw new CannotRun(`${ORIGIN} did not answer — ${String(error.message).split("\n")[0]}`);
    }
    await page.waitForLoadState("networkidle", { timeout: IDLE_MS }).catch(() => {});
    for (const answer of answers) {
      const pathname = new URL(answer.url()).pathname;
      const file = path.join(build, pathname);
      if (!file.startsWith(build + path.sep)) continue;
      let body;
      try {
        body = fs.readFileSync(file);
      } catch (error) {
        wrong.push(`${size} ${pathname}: served but not in ${build} (${error.code})`);
        continue;
      }
      if (body.length < MIN_BYTES) continue;
      served.add(pathname);
      const headers = await answer.allHeaders();
      const encoding = headers["content-encoding"] || "identity";
      if (answer.status() !== 200 || encoding !== "br") wrong.push(`${size} ${pathname}: ${answer.status()} ${encoding}, not 200 br`);
      const decoded = await answer.body().catch(() => null);
      if (!decoded || !decoded.equals(body)) wrong.push(`${size} ${pathname}: decoded body is not the file's bytes`);
      if (twinQuality.has(pathname)) continue;
      let twin;
      try {
        twin = fs.readFileSync(file + ".br");
      } catch (error) {
        twinQuality.set(pathname, `no twin (${error.code})`);
        continue;
      }
      twinQuality.set(pathname, qualityOf(body, twin));
    }
    await context.close();
  }
  if (liveBuild() !== build) throw new CannotRun(`a build swapped in while the page was read (${build} → ${liveBuild()})`);
  if (served.size === 0) return broken(`the page at ${ORIGIN} fetched no script or stylesheet of 1 KiB or more under /assets/ from ${build}`);
  if (stamp !== `quality ${QUALITY}`) wrong.push(`${path.basename(stampFile)} reads "${stamp}", not "quality ${QUALITY}"`);
  const offQuality = [...twinQuality].filter(([, q]) => q !== String(QUALITY));
  if (offQuality.length) {
    wrong.push(
      `${offQuality.length} of ${twinQuality.size} twins not made at quality ${QUALITY}: ` +
        offQuality.slice(0, SHOWN).map(([p, q]) => `${p} (${q})`).join(", "),
    );
  }
  if (wrong.length) return broken(`vite-plugins/precompressedAssets.js BROTLI_QUALITY, build ${path.basename(build)}: ${wrong.slice(0, 6).join("; ")}`);
  return held(
    `at 1440x900 and 390x844 the ${served.size} scripts and stylesheets :5184 served from build ${path.basename(build)} came back br, decoded to the file's bytes, and every twin equals a quality-${QUALITY} compression; stamp "${stamp}"`,
  );
});
