// How a walk of CloudCLI signs in on this box.
//
// Read through the registry's `signin` (hooks/web_walk/apps.toml) by walk/app.mjs, which seeds token() as localStorage
// auth-token, and by the house's cases that sign in on :3011. token() signs `{ userId, username }` with the app's own
// secret, as auth.middleware.ts generateToken and cases/lib/app.mjs mintChecksToken do: no password is kept anywhere,
// and the account is the box's own (the auth database's first active user, or CLOUDCLI_USER when set). The secret is
// READ, never made: JWT_SECRET from the environment or the repo's .env first, else the app_config row, the order the
// server reads them in. Kept here, tracked, on purpose: the walk's sign-in lived in .verify/lib/console.mjs, a kit git
// ignores, as the password of a `verve` user this box's auth database does not hold; once that folder left the disk no
// walk of CloudCLI could sign in (heal-web-screen-20261214-071118-832a).

import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DEFAULT_DATABASE = path.join(os.homedir(), '.cloudcli', 'auth.db');
const JWT_SECRET_ROW = 'jwt_secret';
const TOKEN_LIFE = '2h';

let lastSigning = null;

/** What the server would read for `name`, and where: its environment first, then the repo's .env; null when neither says. */
function serverSetting(name) {
  if (process.env[name]) return { value: process.env[name], from: `${name} in the environment` };
  let text;
  try {
    text = readFileSync(path.join(REPO, '.env'), 'utf8');
  } catch {
    return null;
  }
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && match[1] === name && match[2]) return { value: match[2].replace(/^(['"])(.*)\1$/, '$2'), from: `${name} in ${REPO}/.env` };
  }
  return null;
}

/** The account to sign in as and the stored secret, from the auth database opened read-only and closed again. */
async function readIdentity() {
  const { default: Database } = await import('better-sqlite3');
  const setting = serverSetting('DATABASE_PATH');
  const databasePath = setting?.value ?? DEFAULT_DATABASE;
  let database;
  try {
    database = new Database(databasePath, { readonly: true, fileMustExist: true });
  } catch (error) {
    throw new Error(`the app's auth database ${databasePath} (${setting?.from ?? 'the default path'}) would not open read-only — ${error.code ?? error.message}`);
  }
  try {
    const wanted = process.env.CLOUDCLI_USER;
    const user = wanted
      ? database.prepare('SELECT id, username FROM users WHERE username = ? AND is_active = 1').get(wanted)
      : database.prepare('SELECT id, username FROM users WHERE is_active = 1 ORDER BY id LIMIT 1').get();
    if (!user) throw new Error(wanted ? `CLOUDCLI_USER=${wanted} names no active user in ${databasePath}` : `${databasePath} holds no active user`);
    const config = database.prepare('SELECT value FROM app_config WHERE key = ?').get(JWT_SECRET_ROW);
    return { user, storedSecret: config?.value ?? null, databasePath };
  } finally {
    database.close();
  }
}

/** A token the running server takes: the account's `{ userId, username }` signed with the app's own secret. */
export async function token() {
  const { user, storedSecret, databasePath } = await readIdentity();
  const setting = serverSetting('JWT_SECRET');
  const secret = setting?.value ?? storedSecret;
  if (!secret) throw new Error(`no JWT secret: neither JWT_SECRET in the environment or ${REPO}/.env nor a ${JWT_SECRET_ROW} row in ${databasePath}`);
  lastSigning = { username: user.username, secretFrom: setting?.from ?? `the ${JWT_SECRET_ROW} row of ${databasePath}` };
  const { default: jwt } = await import('jsonwebtoken');
  return jwt.sign({ userId: user.id, username: user.username }, secret, { expiresIn: TOKEN_LIFE });
}

/** Whom the last token() signed for and where its secret was read, for a fault that names them; null before the first. */
export function signing() {
  return lastSigning;
}
