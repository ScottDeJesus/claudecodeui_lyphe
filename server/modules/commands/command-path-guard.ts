import path from 'node:path';

/**
 * Where the commands router may read a custom slash command from: a `.md` file whose real path (every
 * symlink followed) lies in `~/.claude/commands` or in the `.claude/commands` of a project the account owns.
 * The project is named by its projects-table id; a folder named in a request body is only accepted when it is
 * that project, a folder inside it, or one of its worktrees.
 *
 * consumer: commands.routes.ts (`POST /api/commands/list`, `POST /api/commands/execute`).
 */

type RealPathFileSystem = Pick<typeof import('node:fs/promises'), 'realpath'>;
export type ProjectPathLookup = (projectId: string) => string | null | Promise<string | null>;

export type CommandFileVerdict =
  | { kind: 'allowed'; realPath: string }
  | { kind: 'missing' }
  | { kind: 'refused' };

const COMMAND_FILE_EXTENSION = '.md';
// worktree-create.service.ts puts a project's worktrees beside it, in `<project folder name>-worktrees/`.
const WORKTREES_FOLDER_SUFFIX = '-worktrees';
// realpath answers these for a path that is not there to read; any other code is a real fault and rises.
const UNREADABLE_PATH_CODES = new Set(['ENOENT', 'ENOTDIR', 'ELOOP', 'EACCES']);

/** The custom-commands folder of a project or home folder. */
export function commandsFolderOf(root: string): string {
  return path.join(root, '.claude', 'commands');
}

/**
 * The project folder whose commands may be read, or null when the request names no project the account owns.
 * `projectPath` (optional) must resolve, by real path, to the owned project, a folder inside it or one of its
 * worktrees; the folder is returned as the caller named it, so listed command paths read as the client sent them.
 */
export async function resolveOwnedProjectFolder(
  fs: RealPathFileSystem,
  lookupProjectPath: ProjectPathLookup,
  projectId: unknown,
  projectPath: unknown,
): Promise<string | null> {
  if (typeof projectId !== 'string' || projectId === '') return null;
  const ownedPath = await lookupProjectPath(projectId);
  if (!ownedPath) return null;
  if (projectPath === undefined || projectPath === null || projectPath === '') return path.resolve(ownedPath);
  if (typeof projectPath !== 'string') return null;

  const [realOwned, realRequested, realWorktrees] = await Promise.all([
    realPathOrNull(fs, ownedPath),
    realPathOrNull(fs, projectPath),
    realPathOrNull(fs, path.join(path.dirname(ownedPath), `${path.basename(ownedPath)}${WORKTREES_FOLDER_SUFFIX}`)),
  ]);
  if (realOwned === null || realRequested === null) return null;
  const isOwnedFolder = realRequested === realOwned
    || isStrictlyInside(realOwned, realRequested)
    || (realWorktrees !== null && isStrictlyInside(realWorktrees, realRequested));
  return isOwnedFolder ? path.resolve(projectPath) : null;
}

/**
 * Whether `commandPath` is a command file the caller may read. `missing` is only answered when the real path of
 * the nearest existing folder lies in an allowed folder, so the 404/403 difference says nothing about files
 * elsewhere on the host, symlinked folders included.
 */
export async function resolveCommandFile(
  fs: RealPathFileSystem,
  commandPath: unknown,
  allowedFolders: string[],
): Promise<CommandFileVerdict> {
  if (typeof commandPath !== 'string' || !commandPath.endsWith(COMMAND_FILE_EXTENSION)) return { kind: 'refused' };

  const realFolders = await Promise.all(allowedFolders.map((folder) => realPathOrNull(fs, folder)));
  const realFile = await realPathOrNull(fs, commandPath);
  if (realFile === null) {
    // Judged by the real path of the nearest folder that exists, so a symlinked folder inside an allowed one
    // cannot turn 404/403 into a test of which files exist where it points.
    const realParent = await nearestExistingRealPath(fs, path.dirname(path.resolve(commandPath)));
    const wouldBeAllowed = realParent !== null && realFolders.some(
      (folder) => folder !== null && (folder === realParent || isStrictlyInside(folder, realParent)),
    );
    return wouldBeAllowed ? { kind: 'missing' } : { kind: 'refused' };
  }
  if (!realFile.endsWith(COMMAND_FILE_EXTENSION)) return { kind: 'refused' };

  const isInsideAllowedFolder = realFolders.some((folder) => folder !== null && isStrictlyInside(folder, realFile));
  return isInsideAllowedFolder ? { kind: 'allowed', realPath: realFile } : { kind: 'refused' };
}

function isStrictlyInside(base: string, candidate: string): boolean {
  const relative = path.relative(base, candidate);
  return relative !== ''
    && relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

async function nearestExistingRealPath(fs: RealPathFileSystem, folder: string): Promise<string | null> {
  let current = folder;
  for (;;) {
    const realPath = await realPathOrNull(fs, current);
    if (realPath !== null) return realPath;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function realPathOrNull(fs: RealPathFileSystem, target: string): Promise<string | null> {
  try {
    return await fs.realpath(target);
  } catch (error) {
    if (error instanceof TypeError) {
      // A path Node will not take (a NUL byte, ERR_INVALID_ARG_VALUE) names nothing readable: a refusal, not a 500.
      return null;
    }
    if (error instanceof Error && 'code' in error && typeof error.code === 'string' && UNREADABLE_PATH_CODES.has(error.code)) {
      return null;
    }
    throw error;
  }
}
