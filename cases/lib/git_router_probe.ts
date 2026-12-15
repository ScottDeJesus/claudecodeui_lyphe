// git_router_probe.ts — the child a git-router case starts: mounts the real createGitRouter (server/modules/git/git.routes.ts)
// on 127.0.0.1:0 over the scratch repository GIT_PROBE_SPEC names, with the AI runners stood in for (no model is called),
// sends one request, and prints one line `PROBE-RESULT {json}`: status, body bytes, code, the peak RSS growth while it ran.
import { once } from 'node:events';
import fsp from 'node:fs/promises';
import express from 'express';
import { createGitRouter } from '../../server/modules/git/git.routes.ts';

const quiet = () => {};
console.log = quiet; console.error = quiet; console.warn = quiet; console.info = quiet;
const spec = JSON.parse(process.env.GIT_PROBE_SPEC || '{}');
const standIn = async (_prompt: string, _options: unknown, writer: { send(d: unknown): void }) => {
  writer.send({ type: 'text', text: 'chore: probe' });
};
const app = express();
app.use(express.json());
app.use('/', createGitRouter({
  fileSystem: fsp,
  resolveProjectPathById: () => spec.repo,
  queryClaude: standIn,
  queryCursor: standIn,
} as never));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address() as { port: number };
const base = `http://127.0.0.1:${port}`;
const warm = await fetch(`${base}/file-with-diff?project=p&file=${encodeURIComponent(spec.warm)}`);
const warmText = await warm.text();
let warmError: string | null = null;
try { warmError = JSON.parse(warmText).error ?? null; } catch { warmError = 'unparsable warm answer'; }
const before = process.memoryUsage().rss;
let peak = before;
const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 1);
const started = Date.now();
const response = await fetch(base + spec.path, spec.body
  ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(spec.body) }
  : undefined);
const text = await response.text();
peak = Math.max(peak, process.memoryUsage().rss);
clearInterval(timer);
let json: Record<string, unknown> | null = null;
try { json = JSON.parse(text); } catch { json = null; }
const short = (v: unknown) => (typeof v === 'string' && v.length <= 200 ? v : null);
process.stdout.write('PROBE-RESULT ' + JSON.stringify({
  status: response.status,
  bytes: Buffer.byteLength(text),
  ms: Date.now() - started,
  growthMB: Math.round((peak - before) / 1048576),
  code: json?.code ?? null,
  error: short(json?.error),
  details: short(json?.details),
  warmStatus: warm.status,
  warmError,
  oldContentLength: typeof json?.oldContent === 'string' ? json.oldContent.length : null,
  oldContent: short(json?.oldContent),
  currentContent: short(json?.currentContent),
}) + '\n');
server.close();
process.exit(0);