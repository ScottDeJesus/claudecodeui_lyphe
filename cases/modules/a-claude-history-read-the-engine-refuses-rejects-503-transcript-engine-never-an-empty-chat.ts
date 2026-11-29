// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/engine-resident.ts, rust/transcript-engine/src/rows.rs
// writes: none
//
// An engine refusal is never drawn as an empty chat (rust-transcript-readers-rest, seam 4): the history reader reads
// through the door's readClaudeHistoryRows, and every catch between it and the history route throws a
// TRANSCRIPT_ENGINE_ AppError on, so the route answers 503. The case makes a scratch database and a transcript the
// engine cannot open (mode 000), asks the provider for its history and its edit anchor, then makes it readable.

import fs from 'node:fs';
import path from 'node:path';

import { broken, cannotRun, held, runCase } from '../lib/case.mjs';
import { scratchDir } from '../lib/scratch.mjs';

const PROVIDER = '../../server/modules/providers/list/claude/claude-sessions.provider.ts';
const DATABASE = '../../server/modules/database/index.ts';
const SID = 'a7e1a000-0000-4000-8000-0000000000b2';

const ROWS = [
  { type: 'user', sessionId: SID, uuid: 'U1', parentUuid: null, timestamp: '2026-11-28T10:00:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'a prompt the engine must read' }] } },
  { type: 'assistant', sessionId: SID, uuid: 'A1', parentUuid: 'U1', timestamp: '2026-11-28T10:00:05.000Z', message: { id: 'msg_a1', role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: 'an answer' }] } },
  { type: 'user', sessionId: SID, uuid: 'U2', parentUuid: 'A1', timestamp: '2026-11-28T10:01:00.000Z', message: { role: 'user', content: [{ type: 'text', text: 'a second prompt' }] } },
];

function judged(label: string, error: any, said: string[], wrong: string[]) {
  const code = error && error.code;
  if (typeof code === 'string' && code.startsWith('TRANSCRIPT_ENGINE_') && error.statusCode === 503) said.push(label + ' rejected ' + code + ' 503');
  else wrong.push(label + ' rejected with ' + (code || (error && error.name)) + ' ' + (error && error.statusCode || '') + ': ' + String(error && error.message).slice(0, 160));
}

runCase(async (t: any) => {
  if (typeof process.getuid === 'function' && process.getuid() === 0) return cannotRun('run as root, a mode-000 file is still readable');

  const dir = await scratchDir(t, 'history-refusal');
  process.env.DATABASE_PATH = path.join(dir, 'auth.db');
  fs.writeFileSync(process.env.DATABASE_PATH, '');
  const { getConnection, initializeDatabase } = await import(DATABASE);
  await initializeDatabase();
  const file = path.join(dir, SID + '.jsonl');
  fs.writeFileSync(file, ROWS.map((row) => JSON.stringify(row)).join('\n') + '\n');
  try {
    const db = getConnection();
    db.prepare("INSERT INTO projects (project_id, project_path) VALUES ('p-refusal-case', ?)").run(dir);
    db.prepare("INSERT INTO sessions (session_id, provider, project_path, jsonl_path, provider_session_id, custom_name, isArchived, created_at, updated_at) VALUES (?, 'claude', ?, ?, ?, 'history-refusal case', 0, '2026-11-28T10:00:00Z', '2026-11-28T10:00:00Z')").run(SID, dir, file, SID);
  } catch (error) {
    return cannotRun('the scratch database would not take the session row: ' + String((error as Error).message));
  }
  const { ClaudeSessionsProvider } = await import(PROVIDER);
  const provider = new ClaudeSessionsProvider();
  const said: string[] = [];
  const wrong: string[] = [];

  fs.chmodSync(file, 0o000);
  try {
    const answer = await provider.fetchHistory(SID, { limit: null });
    wrong.push('fetchHistory of an unreadable transcript resolved with ' + answer.messages.length + ' messages (total ' + answer.total + '): an empty chat');
  } catch (error) {
    judged('fetchHistory', error, said, wrong);
  }
  try {
    const anchor = await provider.resolveEditAnchor(SID, 'U2');
    wrong.push('resolveEditAnchor of an unreadable transcript resolved ' + JSON.stringify(anchor));
  } catch (error) {
    judged('resolveEditAnchor', error, said, wrong);
  }

  fs.chmodSync(file, 0o644);
  const readable = await provider.fetchHistory(SID, { limit: null });
  if (readable.messages.length === 0) return cannotRun('the same transcript, readable, drew no messages: the setup never reaches the history reader');

  if (wrong.length) return broken(wrong.join('; '));
  return held(said.join(', ') + '; the same file made readable drew ' + readable.messages.length + ' messages');
});
