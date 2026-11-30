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

/** psql's tab-separated answer with the value of every credential-named column masked; a line that is not one whole row is left as it came. */
function maskCredentialColumns(text) {
  const lines = text.split('\n');
  const header = lines[0].split('\t');
  const hidden = header.flatMap((name, index) => (CREDENTIAL_HEADER.test(name) ? [index] : []));
  if (hidden.length === 0) return text;
  const rows = lines.slice(1).map((line) => {
    const cells = line.split('\t');
    if (cells.length !== header.length) return line;
    for (const index of hidden) if (cells[index] !== '') cells[index] = MASKED_VALUE;
    return cells.join('\t');
  });
  return [lines[0], ...rows].join('\n');
}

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
    '-X', '-q', '-w', '-A', '-F', '\t', '-P', 'footer=off', '-v', 'ON_ERROR_STOP=1', '-d', dsn,
    '-c', 'BEGIN READ ONLY',
    '-c', `SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`,
    '-c', statement,
    '-c', 'ROLLBACK',
  ]);
  if (!answer.ok) return answer;
  const lines = maskCredentialColumns(answer.text).split('\n');
  if (lines.at(-1) === '') lines.pop();
  // The first line is the header; `rows` counts what follows it.
  if (lines.length - 1 <= rows) return answer.text === '' ? { ...answer, text: '(no rows)' } : { ...answer, text: lines.join('\n') };
  return { ok: true, text: [...lines.slice(0, rows + 1), `[${lines.length - 1 - rows} more rows not shown: narrow the query or raise rows]`].join('\n'), truncated: true };
}
