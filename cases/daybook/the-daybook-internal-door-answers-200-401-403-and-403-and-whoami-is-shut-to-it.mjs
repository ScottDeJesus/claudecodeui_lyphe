// protects: /home/lyphe/.claude/gina/gina_app/doors.py, /home/lyphe/.claude/gina/gina_app/api/internal.py, /home/lyphe/.claude/gina/gina_app/internal_secret.py
// writes: none
// The Daybook running on 127.0.0.1:8020 with its .internal.env → GET /api/internal/feedback/notes with the file's secret, with a wrong secret, and with only Tailscale-User-Login, then GET /api/whoami with the secret → answers 200, 401, 403 and 403, and notes/999999999 with the secret answers 404, the secret never printed.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { broken, held, runCase } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/case.mjs";
const GINA = process.env.CASE_GINA_ROOT || "/home/lyphe/.claude/gina";
const ENV_FILE = process.env.CASE_ENV_FILE || path.join(GINA, ".internal.env");
const readSecret = () => (fs.readFileSync(ENV_FILE, "utf8").match(/^EIS_INTERNAL_SECRET=(.+)$/m) || [])[1]?.trim();

const BASE = process.env.CASE_DAYBOOK_URL || "http://127.0.0.1:8020";
const ask = async (p, h) => { const r = await fetch(BASE + p, { headers: h, signal: AbortSignal.timeout(8000) }); await r.arrayBuffer(); return r.status; };
runCase(async () => {
  let secret; try { secret = readSecret(); } catch (e) { return broken(".internal.env cannot be read: " + e.code); }
  if (!secret) return broken(".internal.env holds no EIS_INTERNAL_SECRET line");
  let got;
  try {
    got = [
      ["secret GET /api/internal/feedback/notes", 200, await ask("/api/internal/feedback/notes", { "x-internal-secret": secret })],
      ["wrong secret", 401, await ask("/api/internal/feedback/notes", { "x-internal-secret": "not-the-secret" })],
      ["tailnet login only on the internal path", 403, await ask("/api/internal/feedback/notes", { "tailscale-user-login": "walk@box" })],
      ["secret on /api/whoami", 403, await ask("/api/whoami", { "x-internal-secret": secret })],
      ["secret on an unknown note", 404, await ask("/api/internal/feedback/notes/999999999", { "x-internal-secret": secret })],
    ];
  } catch (e) { return broken("the Daybook did not answer at " + BASE + ": " + String(e.message).split("\n")[0]); }
  const wrong = got.filter(([, want, have]) => want !== have).map(([n, want, have]) => n + " answered " + have + ", not " + want);
  if (wrong.length) return broken(wrong.join("; "));
  return held("internal door: secret 200, wrong 401, tailnet-only 403, whoami with secret 403, unknown note 404");
});
