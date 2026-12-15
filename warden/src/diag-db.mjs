// `db.read { dsn, query, rows = 200 (1..500) }` — one read statement against a PostgreSQL database, for a diagnosis that has to
// see the row a check is about (operator, 2026-11-29: the diagnoser handed him looks it could not take).
//
// READ ONLY, THREE WAYS OVER. The query runs as its own `-c` between `BEGIN READ ONLY` and `ROLLBACK`, so the server itself
// refuses any write it tries (a `WITH … DELETE`, a `SELECT … FOR UPDATE`, `nextval`). It must start with a read keyword and hold
// no `;`, so it cannot end that transaction and open another. And the functions that act on the server from inside a read-only
// transaction (ending a backend, reloading config, advisory locks, large objects, reading the server's own files) are refused by
// name before psql runs, with comments and double quotes taken out first. That check is a courtesy, not the wall: PostgreSQL has
// more spellings than a pattern can know. The wall is the role the dsn names (`cerberus_diag`, set up by
// `warden/sql/cerberus_diag_role.sql`): SELECT on the service's own columns only, no credential column, no other schema, and no
// membership that lets it signal a backend not its own. The statement timeout ends a query before the warden's 10 s kill would.
//
// NO CREDENTIAL COMES BACK. Beside the role, the value of every column whose header names a credential (password, hash, salt,
// secret, token, key) is masked, so an alias the role allowed is still not handed to the model as a secret-shaped column.
// psql answers in CSV, whose quoted fields keep a line break or a tab inside one cell, so every record parses whole; psql's
// unaligned text escapes neither, and a row whose note held a line break once came back with its token unmasked. An answer
// that does not parse into whole records of the header's width is refused, never passed through. The model reads the records
// tab-separated, one per line, with a backslash, line break, carriage return or tab inside a cell written \\, \n, \r, \t.
//
// The password never passes through here: the dsn is refused when it holds one (`dsnHoldsPassword`, the `sql` probe's own check),
// and psql runs with `-w`, so libpq takes it from `~/.pgpass`. The answer is masked like every other (`diag-tools.mjs`).
import { dsnHoldsPassword } from './probe-kinds/sql.mjs';

const MAX_QUERY_CHARS = 8000;
const MAX_DSN_CHARS = 300;
const DEFAULT_ROWS = 200;
const MAX_ROWS = 500;
/** Inside the warden's 10 s kill, so the server's own refusal is what comes back. */
const STATEMENT_TIMEOUT_MS = 8000;

const POSTGRES_DSN = /^postgres(ql)?:\/\//i;
const READ_STATEMENT = /^\s*(select|with|show|explain|table|values)\b/i;
const SERVER_ACTS = /\b(pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_switch_wal|pg_promote|pg_create_\w+|pg_drop_\w+|pg_replication_\w+|pg_try_advisory\w*|pg_advisory\w*|set_config|lo_\w+|dblink\w*|pg_read_file|pg_read_binary_file|pg_ls_\w+|pg_stat_file|pg_file_\w+|pg_logical_\w+|pg_notify|pg_sleep\w*|pg_import_system_collations|pg_log_backend_memory_contexts)\s*\(/i;

const CREDENTIAL_HEADER = /password|passwd|hash|salt|secret|token|key|credential/i;
const MASKED_VALUE = '[masked: credential column]';

const refuse = (text) => ({ ok: false, text, truncated: false });

/** `statement` with its comments (nested ones too) and double quotes taken out: what the name check reads. */
function bareOf(statement) {
  let bare = statement.replace(/--[^\n]*/g, ' ');
  for (let before = ''; before !== bare; ) {
    before = bare;
    bare = bare.replace(/\/\*(?:(?!\/\*|\*\/)[\s\S])*\*\//g, ' ');
  }
  return bare.replace(/"/g, '');
}

/** psql's `--csv` answer (RFC 4180) as records of cells; null when a quote is left open or stands inside an unquoted cell. */
function parseCsvRecords(text) {
  const records = [];
  let record = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') {
      if (cell !== '') return null;
      quoted = true;
    } else if (c === ',') { record.push(cell); cell = ''; }
    else if (c === '\n') { record.push(cell); records.push(record); record = []; cell = ''; }
    else cell += c;
  }
  if (quoted) return null;
  if (cell !== '' || record.length > 0) { record.push(cell); records.push(record); }
  return records;
}

/** The records (header first) with the value of every credential-named column masked; null when any record is not the header's width. */
function maskCredentialColumns(records) {
  const [header, ...body] = records;
  if (!header || body.some((record) => record.length !== header.length)) return null;
  const hidden = header.flatMap((name, index) => (CREDENTIAL_HEADER.test(name) ? [index] : []));
  const masked = body.map((record) => record.map((cell, index) => (hidden.includes(index) && cell !== '' ? MASKED_VALUE : cell)));
  return [header, ...masked];
}

/**
 * The part of an answer the warden's output cap cut short (`capWholeLines`: whole lines, the last break left out) that ends
 * on a whole record. A quoted cell spans lines, so a cut inside one would otherwise leave a half record and refuse every row.
 */
function wholeRecordsOf(text) {
  let quoted = false;
  let end = 0;
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    else if ((i === text.length || text[i] === '\n') && !quoted) end = i;
  }
  return text.slice(0, end);
}

/** One record as one tab-separated line, so a line break or tab inside a cell cannot pass for a new row or cell. */
const lineOf = (record) => record.map((cell) => cell.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')).join('\t');

export async function readDatabaseTool(args, { run }) {
  const { dsn, query } = args;
  if (typeof dsn !== 'string' || !POSTGRES_DSN.test(dsn) || dsn.length > MAX_DSN_CHARS) return refuse('dsn must be postgresql://role@host:port/db');
  if (dsnHoldsPassword(dsn)) return refuse('The dsn must not hold a password; it comes from ~/.pgpass');
  if (typeof query !== 'string' || query.trim() === '' || query.length > MAX_QUERY_CHARS) return refuse(`query must be a text of 1 to ${MAX_QUERY_CHARS} characters`);
  const statement = query.trim().replace(/;\s*$/, '');
  if (!READ_STATEMENT.test(statement)) return refuse('Refused: a query starts with SELECT, WITH, SHOW, EXPLAIN, TABLE or VALUES');
  if (statement.includes(';')) return refuse('Refused: one statement, with no ; inside it');
  const acts = SERVER_ACTS.exec(bareOf(statement));
  if (acts) return refuse(`Refused: ${acts[1]} acts on the server`);
  const rows = args.rows ?? DEFAULT_ROWS;
  if (!Number.isInteger(rows) || rows < 1 || rows > MAX_ROWS) return refuse(`rows must be a whole number from 1 to ${MAX_ROWS}`);

  const answer = await run('psql', [
    '-X', '-q', '-w', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', dsn,
    '-c', 'BEGIN READ ONLY',
    '-c', `SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`,
    '-c', statement,
    '-c', 'ROLLBACK',
  ]);
  if (!answer.ok) return answer;
  if (answer.text === '') return { ...answer, text: '(no rows)' };
  // An answer that ran to its end must parse whole; one the output cap cut is read up to its last whole record, still truncated.
  const records = parseCsvRecords(answer.truncated ? wholeRecordsOf(answer.text) : answer.text);
  const masked = records && maskCredentialColumns(records);
  if (!masked) return refuse("Refused: psql's answer did not parse into whole rows of the header's columns, so its credential columns could not be masked");
  const [header, ...body] = masked.map(lineOf);
  if (body.length <= rows) return { ...answer, text: [header, ...body].join('\n') };
  return { ok: true, text: [header, ...body.slice(0, rows), `[${body.length - rows} more rows not shown: narrow the query or raise rows]`].join('\n'), truncated: true };
}
