// protects: electron/main.js, electron/viewHost.js, electron/desktopWindow.js
// writes: none
//
// Card "Desktop app passes any URL a page opens to shell.openExternal, with no scheme check": every content
// view's window-open handler (electron/viewHost.js configureChildWebContents, electron/desktopWindow.js on the
// main window) hands a page-requested URL to electron/main.js openExternalUrl, which handed anything not
// cloudcli:// to shell.openExternal. This case holds the cure: read from disk, openExternalUrl and each
// setWindowOpenHandler argument run in node's vm with electron's shell, the deep-link handler and console stood
// in for (names they use from the top of their own file are pulled in as written). Refused schemes never reach
// shell.openExternal and the refusal is thrown or logged; http: and https: still open; cloudcli:// still goes to
// handleDeepLink; each handler still answers deny. A BROKEN line names each place that fails. Nothing is opened,
// nothing written.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const ELECTRON = path.join(REPO, "electron");
const REFUSED = [
  "file:///etc/passwd",
  "FILE:///etc/passwd",
  "smb://10.0.0.1/share",
  "ms-msdt:/id PCWDiagnostic /skip force",
  "search-ms:query=x&crumb=location:\\\\10.0.0.1\\share",
  "javascript:alert(1)",
  "vscode://file/etc/passwd",
  "httpx://example.com/",
  "https-evil:payload",
];
const OPENED = ["https://example.com/a?b=1", "http://localhost:3001/x"];
const CALLBACK = "cloudcli://auth/callback?code=case";
const HANDLER_URLS = ["file:///etc/passwd", "smb://10.0.0.1/share", "ms-msdt:/id PCWDiagnostic", "https://example.com/"];
const SETTLE_MS = 40;
const MAX_ROUNDS = 30;

class Unresolved extends Error {}
const isRef = (e) => e && e.name === "ReferenceError" && / is not defined$/.test(String(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function skipNoise(src, i) {
  const c = src[i], n = src[i + 1];
  if (c === "/" && n === "/") { const e = src.indexOf("\n", i); return e < 0 ? src.length : e; }
  if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); return e < 0 ? src.length : e + 2; }
  if (c === '"' || c === "'" || c === "`") { let j = i + 1; while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1; return j + 1; }
  return -1;
}
function scanBalanced(src, i) {
  let depth = 0;
  while (i < src.length) {
    const s = skipNoise(src, i);
    if (s >= 0) { i = s; continue; }
    const c = src[i];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && --depth === 0) return i;
    i++;
  }
  throw new Unresolved("unbalanced source while reading a definition");
}
function statementEnd(src, i) {
  let depth = 0;
  while (i < src.length) {
    const s = skipNoise(src, i);
    if (s >= 0) { i = s; continue; }
    const c = src[i];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (depth === 0 && c === ";") return i + 1;
    else if (depth === 0 && c === "\n" && !/^[ \t.?:|&+\-*/=,)\]}]/.test(src.slice(i + 1, i + 2)) && !/[=,(\[{+\-*/?:|&]\s*$/.test(src.slice(Math.max(0, i - 3), i))) return i;
    i++;
  }
  return src.length;
}
function importedLocals(clause) {
  const out = {};
  const ns = /\*\s+as\s+([\w$]+)/.exec(clause);
  if (ns) out[ns[1]] = "*";
  const named = /\{([\s\S]*?)\}/.exec(clause);
  if (named) for (const part of named[1].split(",")) {
    const m = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part);
    if (m) out[m[2] || m[1]] = m[1];
  }
  const t = clause.trim();
  const def = /^([\w$]+)/.exec(t);
  if (def && !t.startsWith("{") && !t.startsWith("*")) out[def[1]] = "default";
  return out;
}
async function resolveName(name, src, dir) {
  const esc = name.replace(/\$/g, "\\$");
  let m = new RegExp(`^(?:export\\s+)?(?:async\\s+)?function\\s*\\*?\\s*${esc}\\s*\\(`, "m").exec(src);
  if (m) {
    const close = scanBalanced(src, m.index + m[0].length - 1);
    const end = scanBalanced(src, src.indexOf("{", close));
    return { code: src.slice(m.index, end + 1).replace(/^export\s+/, "") };
  }
  m = new RegExp(`^(?:export\\s+)?class\\s+${esc}\\b`, "m").exec(src);
  if (m) {
    const end = scanBalanced(src, src.indexOf("{", m.index));
    return { code: src.slice(m.index, end + 1).replace(/^export\s+/, "") };
  }
  m = new RegExp(`^(?:export\\s+)?(?:const|let|var)\\s+${esc}\\b`, "m").exec(src);
  if (m) {
    const code = src.slice(m.index, statementEnd(src, m.index)).replace(/^export\s+/, "");
    return { code: code.trimEnd().endsWith(";") ? code : code + ";" };
  }
  for (const im of src.matchAll(/^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)) {
    const local = importedLocals(im[1]);
    if (!(name in local)) continue;
    const spec = im[2];
    const target = spec.startsWith(".") ? pathToFileURL(path.resolve(dir, spec)).href : spec;
    let mod;
    try { mod = await import(target); } catch (e) {
      throw new Unresolved(`${name} comes from ${spec}, which would not load outside Electron (${String(e.message).split("\n")[0]})`);
    }
    const which = local[name];
    return { value: which === "*" ? mod : which === "default" ? mod.default : mod[which] };
  }
  throw new Unresolved(`${name} is used but not declared at the top of ${path.basename(dir)}/…`);
}

/** Runs `tail` (after the top-level names it needs) in a fresh vm context and hands its value to `use`. */
function builder(file, provided, tail) {
  const src = fs.readFileSync(file, "utf8");
  const dir = path.dirname(file);
  const decls = [];
  const values = {};
  const asked = new Set();
  return async (use) => {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const ctx = vm.createContext({ ...provided, ...values });
      try {
        const v = vm.runInContext(decls.join("\n") + "\n" + tail, ctx, { filename: file });
        return await use(v);
      } catch (e) {
        const m = isRef(e) && /^(\S+) is not defined/.exec(e.message);
        if (!m || asked.has(m[1]) || m[1] in provided) throw e;
        asked.add(m[1]);
        const got = await resolveName(m[1], src, dir);
        if ("code" in got) decls.unshift(got.code);
        else values[m[1]] = got.value;
      }
    }
    throw new Unresolved(`${path.basename(file)} needed more than ${MAX_ROUNDS} top-level names`);
  };
}

const lineOf = (src, i) => src.slice(0, i).split("\n").length;

runCase(async () => {
  const rec = { opened: [], deep: [], said: [] };
  const fresh = () => { rec.opened.length = 0; rec.deep.length = 0; rec.said.length = 0; };
  const say = (...a) => rec.said.push(a.map(String).join(" "));
  const provided = {
    shell: { openExternal: async (u) => { rec.opened.push(String(u)); } },
    handleDeepLink: async (u) => { rec.deep.push(String(u)); },
    console: { log() {}, info() {}, debug() {}, warn: say, error: say },
    URL, URLSearchParams, setTimeout, clearTimeout,
    process: { platform: process.platform, env: {} },
  };
  const wrong = new Map();
  const add = (key, url) => { if (!wrong.has(key)) wrong.set(key, []); if (url) wrong.get(key).push(url); };

  const mainFile = path.join(ELECTRON, "main.js");
  const mainSrc = fs.readFileSync(mainFile, "utf8");
  if (!/^(?:export\s+)?(?:async\s+)?function\s+openExternalUrl\s*\(/m.test(mainSrc)) {
    return broken("electron/main.js holds no top-level openExternalUrl for the window-open handlers to call");
  }
  let openFn;
  try {
    const fnCode = (await resolveName("openExternalUrl", mainSrc, ELECTRON)).code;
    const attemptMain = builder(mainFile, provided, fnCode + "\n;openExternalUrl");
    openFn = await attemptMain(async (fn) => {
      const tryOpen = async (url) => {
        fresh();
        let threw = null;
        try { await fn(url); } catch (e) { if (isRef(e)) throw e; threw = e; }
        return { opened: [...rec.opened], deep: [...rec.deep], said: rec.said.length > 0, threw };
      };
      for (const url of REFUSED) {
        const r = await tryOpen(url);
        if (r.opened.length) add("electron/main.js openExternalUrl handed to shell.openExternal", url);
        else if (!r.threw && !r.said) add("electron/main.js openExternalUrl dropped without a throw or a console.warn/error", url);
      }
      for (const url of OPENED) {
        const r = await tryOpen(url);
        if (!r.opened.includes(url)) add(`electron/main.js openExternalUrl no longer opens${r.threw ? ` (threw: ${String(r.threw.message).split("\n")[0]})` : ""}`, url);
      }
      const cb = await tryOpen(CALLBACK);
      if (!cb.deep.includes(CALLBACK) || cb.opened.length) add("electron/main.js openExternalUrl no longer sends the callback to handleDeepLink alone", CALLBACK);
      return fn;
    });
  } catch (e) {
    if (e instanceof Unresolved) return cannotRun(`electron/main.js: ${e.message}`);
    throw e;
  }

  for (const base of ["viewHost.js", "desktopWindow.js"]) {
    const file = path.join(ELECTRON, base);
    const src = fs.readFileSync(file, "utf8");
    const at = [...src.matchAll(/setWindowOpenHandler\s*\(/g)];
    if (!at.length) { add(`electron/${base} sets no window-open handler`); continue; }
    for (const m of at) {
      const open = m.index + m[0].length - 1;
      const arg = src.slice(open + 1, scanBalanced(src, open));
      const place = `electron/${base}:${lineOf(src, m.index)}`;
      try {
        await builder(file, provided, `(function(){ return (${arg}); })`)(async (outer) => {
          for (const url of HANDLER_URLS) {
            fresh();
            const errs = [];
            const showError = (title, error) => errs.push(error ?? title);
            const self = { openExternalUrl: openFn, showError, actions: { showError } };
            const handler = outer.call(self);
            const ret = await handler({ url, frameName: "", features: "", disposition: "new-window", referrer: { url: "", policy: "default" } });
            await sleep(SETTLE_MS);
            const ref = errs.find(isRef);
            if (ref) throw ref;
            if (ret?.action !== "deny") add(`${place} window-open handler did not answer deny`, url);
            if (url.startsWith("https:")) {
              if (!rec.opened.includes(url)) add(`${place} window-open handler no longer opens`, url);
            } else if (rec.opened.length) add(`${place} window-open handler let it reach shell.openExternal`, url);
            else if (!errs.length && !rec.said.length) add(`${place} window-open handler refused without a word`, url);
          }
        });
      } catch (e) {
        if (e instanceof Unresolved) return cannotRun(`${place}: ${e.message}`);
        throw e;
      }
    }
  }

  if (wrong.size) return broken([...wrong].map(([k, urls]) => (urls.length ? `${k}: ${urls.join(", ")}` : k)).join("; "));
  return held(`openExternalUrl refused ${REFUSED.length} schemes (thrown or logged), opened http/https, sent cloudcli:// to handleDeepLink; viewHost.js and desktopWindow.js handlers denied the window and let only https reach shell.openExternal`);
});