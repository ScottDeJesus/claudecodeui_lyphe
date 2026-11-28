// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/transcript-engine/index.ts, rust/transcript-engine/src/rows.rs, rust/transcript-engine/src/search/claude_row.rs
// writes: none
//
// The history the Claude provider draws, read through the engine's rows (rust-transcript-readers-rest, seam 4), is the
// history the old Node loop drew: a resume's byte-identical replays collapse into their first copy's place, a turn
// lookalike (api-request-blob) is no row of the conversation, a foreign session's row is not this chat's, and the edit
// anchor walks parentUuid through the same rows. The case makes a scratch database and transcript of its own.

import fs from 'node:fs';
import path from 'node:path';

import { broken, cannotRun, held, runCase } from '../lib/case.mjs';
import { scratchDir } from '../lib/scratch.mjs';

const PROVIDER = '../../server/modules/providers/list/claude/claude-sessions.provider.ts';
const DATABASE = '../../server/modules/database/index.ts';
const SID = 'a7e1a000-0000-4000-8000-0000000000c3';

const text = (words: string) => [{ type: 'text', text: words }];
const at = (second: number) => '2026-11-28T11:00:' + String(second).padStart(2, '0') + '.000Z';
const U1 = { type: 'user', sessionId: SID, uuid: 'U1', parentUuid: null, timestamp: at(0), message: { role: 'user', content: text('first prompt words') } };
const A1 = { type: 'assistant', sessionId: SID, uuid: 'A1', parentUuid: 'U1', timestamp: at(5), message: { id: 'msg_a1', role: 'assistant', model: 'claude-x', content: text('first answer words') } };
const ROWS = [
  U1,
  A1,
  { type: 'api-request-blob', sessionId: SID, uuid: 'U1', timestamp: at(6), message: { role: 'user', content: text('first prompt words') } },
  { type: 'api-request-blob', sessionId: SID, timestamp: at(7), message: { role: 'user', content: text('first prompt words') } },
  { type: 'user', sessionId: 'b0000000-0000-4000-8000-0000000000ff', uuid: 'A1', parentUuid: null, timestamp: at(8), message: { role: 'user', content: text('foreign words') } },
  U1,
  A1,
  { type: 'user', sessionId: SID, uuid: 'U2', parentUuid: 'A1', timestamp: at(20), message: { role: 'user', content: text('second prompt words') } },
  { type: 'assistant', sessionId: SID, uuid: 'A2', parentUuid: 'U2', timestamp: at(25), message: { id: 'msg_a2', role: 'assistant', model: 'claude-x', content: text('second answer words') } },
];

runCase(async (t: any) => {

  const dir = await scratchDir(t, 'history-once');
  process.env.DATABASE_PATH = path.join(dir, 'auth.db');
  fs.writeFileSync(process.env.DATABASE_PATH, '');
  const { getConnection, initializeDatabase } = await import(DATABASE);
  await initializeDatabase();
  const file = path.join(dir, SID + '.jsonl');
  fs.writeFileSync(file, ROWS.map((row) => JSON.stringify(row)).join('\n') + '\n');
  try {
    const db = getConnection();
    db.prepare("INSERT INTO projects (project_id, project_path) VALUES ('p-history-once', ?)").run(dir);
    db.prepare("INSERT INTO sessions (session_id, provider, project_path, jsonl_path, provider_session_id, custom_name, isArchived, created_at, updated_at) VALUES (?, 'claude', ?, ?, ?, 'history-once case', 0, '2026-11-28T10:00:00Z', '2026-11-28T10:00:00Z')").run(SID, dir, file, SID);
  } catch (error) {
    return cannotRun('the scratch database would not take the session row: ' + String((error as Error).message));
  }
  const { ClaudeSessionsProvider } = await import(PROVIDER);
  const provider = new ClaudeSessionsProvider();

  const history = await provider.fetchHistory(SID, { limit: null });
  const drawn = (words: string) => history.messages.filter((message: unknown) => JSON.stringify(message).includes(words)).length;
  const wrong: string[] = [];
  for (const [words, due] of [['first prompt words', 1], ['first answer words', 1], ['second prompt words', 1], ['second answer words', 1], ['foreign words', 0]] as const) {
    const count = drawn(words);
    if (count !== due) wrong.push('"' + words + '" drawn ' + count + ' times, not ' + due);
  }
  const anchor = await provider.resolveEditAnchor(SID, 'U2');
  if (!anchor || anchor.found !== true || anchor.resumeThroughId !== 'A1') wrong.push('the second prompt\'s edit anchor is ' + JSON.stringify(anchor) + ', not {found:true,resumeThroughId:"A1"}');

  if (wrong.length) return broken(wrong.join('; ') + ' (of ' + history.messages.length + ' messages)');
  return held(history.messages.length + ' messages: each prompt and answer once past two replays and two lookalikes, the foreign row never, and the edit anchor resumes through A1');
});
