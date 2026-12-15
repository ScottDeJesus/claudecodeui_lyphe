// @ts-nocheck -- temporary while Git workflows are extracted into the injected service.
import path from 'path';

import express from 'express';

import { validateBranchName as checkBranchNameRules } from '@/shared/git-branch-name.js';
import type { ProviderRunFunction } from '@/shared/types.js';
import { answerUnexpectedServerError } from '@/shared/unexpected-server-error.js';
import { AppError } from '@/shared/utils.js';

import { parseGitLogWithStats } from './git-parsing.service.js';
import { deleteLocalBranch, readLastPushedAt } from './git-branch.service.js';
import { spawnAsync } from './git-command.service.js';
import {
  getCurrentBranchName,
  getRepositoryRootPath,
  readHeadFileSize,
  repositoryHasCommits,
  resolveRepositoryFilePath,
  validateGitRepository,
} from './git-repository.service.js';
import { MAXIMUM_DIFF_FILE_BYTES, readGitFileDiff, readGitStatus } from './git-status.service.js';

type GitRouterDependencies = {
  fileSystem: typeof import('node:fs/promises');
  resolveProjectPathById(projectId: string): string | null;
  queryClaude: ProviderRunFunction;
  queryCursor: ProviderRunFunction;
};

/** Creates Git routes around explicit repository, filesystem, and AI adapters; git commands run through git-command.service.ts. */
export function createGitRouter(dependencies: GitRouterDependencies): express.Router {
const fs = dependencies.fileSystem;
const projectsDb = { getProjectPathById: dependencies.resolveProjectPathById };
const queryClaudeSDK = dependencies.queryClaude;
const spawnCursor = dependencies.queryCursor;
const router = express.Router();
const COMMIT_DIFF_CHARACTER_LIMIT = 500_000;
// git show is stopped after this many bytes, which always hold the characters kept (UTF-8 spends at most four per character).
const COMMIT_DIFF_BYTE_LIMIT = COMMIT_DIFF_CHARACTER_LIMIT * 4;
// The commit-message prompt keeps only the head of the diffs, so each file's git diff is stopped once it holds that much.
const COMMIT_MESSAGE_DIFF_CHARACTERS = 4000;
const COMMIT_MESSAGE_DIFF_BYTES = COMMIT_MESSAGE_DIFF_CHARACTERS * 4;
// The commit-message prompt keeps only the head of each untracked file.
const UNTRACKED_CONTEXT_CHARACTERS = 1000;
// UTF-8 spends at most four bytes per character, so this many bytes always holds the characters kept.
const UNTRACKED_CONTEXT_BYTES = UNTRACKED_CONTEXT_CHARACTERS * 4;

/** Reads at most byteLimit bytes from the start of a regular file, never the whole file. */
async function readFileHead(filePath, byteLimit) {
  const handle = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(byteLimit);
    const { bytesRead } = await handle.read(buffer, 0, byteLimit, 0);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** Answers 413 FILE_TOO_LARGE for a file, working or committed copy, over the diff ceiling. */
function refuseOversizedFile(res, bytes) {
  return res.status(413).json({
    error: `File is ${bytes} bytes, over the ${MAXIMUM_DIFF_FILE_BYTES}-byte limit for a diff`,
    code: 'FILE_TOO_LARGE',
  });
}

// Input validation helpers (defense-in-depth)
function validateCommitRef(commit) {
  // Allow hex hashes, HEAD, HEAD~N, HEAD^N, tag names, branch names
  if (!/^[a-zA-Z0-9._~^{}@\/-]+$/.test(commit)) {
    throw new AppError('Invalid commit reference', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  return commit;
}

function validateBranchName(branch) {
  if (!/^[a-zA-Z0-9._\/-]+$/.test(branch)) {
    throw new AppError('Invalid branch name', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  const verdict = checkBranchNameRules(branch);
  if (!verdict.valid) {
    throw new AppError(`Invalid branch name: ${verdict.error}`, { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  return branch;
}

function validateRemoteName(remote) {
  if (!/^[a-zA-Z0-9._-]+$/.test(remote)) {
    throw new AppError('Invalid remote name', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  return remote;
}

function validateProjectPath(projectPath) {
  if (!projectPath || projectPath.includes('\0')) {
    throw new AppError('Invalid project path', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  const resolved = path.resolve(projectPath);
  // Must be an absolute path after resolution
  if (!path.isAbsolute(resolved)) {
    throw new AppError('Invalid project path: must be absolute', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  // Block obviously dangerous paths
  if (resolved === '/' || resolved === path.sep) {
    throw new AppError('Invalid project path: root directory not allowed', { code: 'INVALID_GIT_INPUT', statusCode: 400 });
  }
  return resolved;
}

/**
 * Resolve the absolute project directory for a given DB `projectId`.
 *
 * After the projectName → projectId migration, every git endpoint receives
 * the DB primary key (`project` query/body param). The legacy filesystem
 * resolver that walked Claude's JSONL history is no longer used here; the
 * path comes straight from the `projects` table and is then sanity-checked
 * by `validateProjectPath` before any `git` command runs against it.
 */
async function getActualProjectPath(projectId) {
  const projectPath = await projectsDb.getProjectPathById(projectId);
  if (!projectPath) {
    throw new AppError(`Unable to resolve project path for "${projectId}"`, { code: 'PROJECT_NOT_FOUND', statusCode: 404 });
  }
  return validateProjectPath(projectPath);
}

// A failed git child or fs call names server paths in its message and stderr, so none of that text leaves the server.
const GIT_FAILURE_DETAILS = 'The git command failed on the server; the server log holds the details.';

/** The sentence the browser may read about a failure: a declared AppError's own, otherwise the fixed one. */
function describeGitFailure(error) {
  return error instanceof AppError ? error.message : GIT_FAILURE_DETAILS;
}

/** Answers a failed Git action: a declared AppError with its own status and sentence, anything else as a pathless 500 with the whole error logged. */
function answerGitActionError(res, error, logMessage, publicMessage) {
  if (error instanceof AppError) {
    console.error(logMessage, error);
    return res.status(error.statusCode).json({ error: error.message });
  }
  answerUnexpectedServerError(res, error, { logger: console, logMessage, publicMessage });
}

/** Read routes answer a failure inside a 200 body, which the panel shows in place of the data: same sentences, whole error logged. */
function answerGitReadError(res, error, logMessage, publicMessage) {
  console.error(logMessage, error);
  res.json({ error: error instanceof AppError ? error.message : publicMessage });
}

// Get Git status for a project; parsing is isolated in git-parsing.service.ts.
router.get('/status', async (req, res) => {
  const { project } = req.query;

  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    const status = await readGitStatus(projectPath);

    if ('notGitRepository' in status) {
      // A project without a repository is an expected state, not a failure.
      return res.json({
        error: 'Not a git repository',
        details: status.details,
        notGitRepository: true
      });
    }

    res.json(status);
  } catch (error) {
    console.error('Git status error:', error);
    res.json({
      error: 'Git operation failed',
      details: describeGitFailure(error),
      notGitRepository: false
    });
  }
});

// Initialize a new git repository in the project directory
router.post('/init', async (req, res) => {
  const { project } = req.body;

  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);

    let isAlreadyRepository = false;
    try {
      await validateGitRepository(projectPath);
      isAlreadyRepository = true;
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'NOT_A_GIT_REPOSITORY') {
        throw error;
      }
      // Not a repository yet — proceed with git init.
    }

    if (isAlreadyRepository) {
      return res.json({ success: true, output: 'Repository already initialized' });
    }

    const { stdout, stderr } = await spawnAsync('git', ['init'], { cwd: projectPath });
    res.json({ success: true, output: stdout.trim() || stderr.trim() });
  } catch (error) {
    console.error('Git init error:', error);
    res.json({ success: false, error: describeGitFailure(error) });
  }
});

// Get diff for a specific file
router.get('/diff', async (req, res) => {
  const { project, file } = req.query;
  
  if (!project || !file) {
    return res.status(400).json({ error: 'Project id and file path are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    const diff = await readGitFileDiff(projectPath, file);

    res.json({ diff });
  } catch (error) {
    answerGitReadError(res, error, 'Git diff error:', 'Reading the diff failed on the server');
  }
});

// Get file content with diff information for CodeEditor
router.get('/file-with-diff', async (req, res) => {
  const { project, file } = req.query;

  if (!project || !file) {
    return res.status(400).json({ error: 'Project id and file path are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);

    // Validate git repository
    await validateGitRepository(projectPath);

    const {
      repositoryRootPath,
      repositoryRelativeFilePath,
    } = await resolveRepositoryFilePath(projectPath, file);

    // Check file status
    const { stdout: statusOutput } = await spawnAsync(
      'git',
      ['status', '--porcelain', '--', repositoryRelativeFilePath],
      { cwd: repositoryRootPath },
    );
    const isUntracked = statusOutput.startsWith('??');
    const isDeleted = statusOutput.trim().startsWith('D ') || statusOutput.trim().startsWith(' D');

    let currentContent = '';
    let oldContent = '';

    if (isDeleted) {
      // The committed copy is the only copy; ask its size before git show prints it whole.
      const headBytes = await readHeadFileSize(repositoryRootPath, repositoryRelativeFilePath);
      if (headBytes !== null && headBytes > MAXIMUM_DIFF_FILE_BYTES) {
        return refuseOversizedFile(res, headBytes);
      }
      const { stdout: headContent } = await spawnAsync(
        'git',
        ['show', `HEAD:${repositoryRelativeFilePath}`],
        { cwd: repositoryRootPath },
      );
      oldContent = headContent;
      currentContent = headContent; // Show the deleted content in editor
    } else {
      // Get current file content
      const filePath = path.join(repositoryRootPath, repositoryRelativeFilePath);
      const stats = await fs.stat(filePath);

      if (stats.isDirectory()) {
        return res.status(400).json({ error: 'Cannot show diff for directories' });
      }
      // A FIFO or device would block the read until a writer appears.
      if (!stats.isFile()) {
        return res.status(400).json({ error: 'Only regular files can be shown', code: 'NOT_A_REGULAR_FILE' });
      }
      if (stats.size > MAXIMUM_DIFF_FILE_BYTES) {
        return refuseOversizedFile(res, stats.size);
      }

      if (!isUntracked) {
        // A working copy under the ceiling says nothing of the committed one, which may be any size.
        const headBytes = await readHeadFileSize(repositoryRootPath, repositoryRelativeFilePath);
        if (headBytes !== null && headBytes > MAXIMUM_DIFF_FILE_BYTES) {
          return refuseOversizedFile(res, headBytes);
        }
        // null: staged but never committed, so there is no old content.
        if (headBytes !== null) {
          const { stdout: headContent } = await spawnAsync(
            'git',
            ['show', `HEAD:${repositoryRelativeFilePath}`],
            { cwd: repositoryRootPath },
          );
          oldContent = headContent;
        }
      }

      currentContent = await fs.readFile(filePath, 'utf-8');
    }

    res.json({
      currentContent,
      oldContent,
      isDeleted,
      isUntracked
    });
  } catch (error) {
    answerGitReadError(res, error, 'Git file-with-diff error:', 'Reading the file and its diff failed on the server');
  }
});

// Create initial commit
router.post('/initial-commit', async (req, res) => {
  const { project } = req.body;

  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);

    // Validate git repository
    await validateGitRepository(projectPath);

    // Check if there are already commits
    try {
      await spawnAsync('git', ['rev-parse', 'HEAD'], { cwd: projectPath });
      return res.status(400).json({ error: 'Repository already has commits. Use regular commit instead.' });
    } catch (error) {
      // No HEAD - this is good, we can create initial commit
    }

    // Add all files
    await spawnAsync('git', ['add', '.'], { cwd: projectPath });

    // Create initial commit
    const { stdout } = await spawnAsync('git', ['commit', '-m', 'Initial commit'], { cwd: projectPath });

    res.json({ success: true, output: stdout, message: 'Initial commit created successfully' });
  } catch (error) {

    // Handle the case where there's nothing to commit
    if (gitFailureText(error).includes('nothing to commit')) {
      return res.status(400).json({
        error: 'Nothing to commit',
        details: 'No files found in the repository. Add some files first.'
      });
    }

    answerGitActionError(res, error, 'Git initial commit error:', 'Creating the initial commit failed on the server');
  }
});

// Commit changes
router.post('/commit', async (req, res) => {
  const { project, message, files } = req.body;
  
  if (!project || !message || !files || files.length === 0) {
    return res.status(400).json({ error: 'Project name, commit message, and files are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    
    // Validate git repository
    await validateGitRepository(projectPath);
    const repositoryRootPath = await getRepositoryRootPath(projectPath);
    
    // Stage selected files
    for (const file of files) {
      const { repositoryRelativeFilePath } = await resolveRepositoryFilePath(projectPath, file);
      await spawnAsync('git', ['add', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
    }

    // Commit with message
    const { stdout } = await spawnAsync('git', ['commit', '-m', message], { cwd: repositoryRootPath });
    
    res.json({ success: true, output: stdout });
  } catch (error) {
    answerGitActionError(res, error, 'Git commit error:', 'The commit failed on the server');
  }
});

// Stage files (git add). Mirrors what the UI shows as the "Staged" section,
// so the app's staging state and the real git index never drift apart.
router.post('/stage', async (req, res) => {
  const { project, files } = req.body;

  if (!project || !Array.isArray(files) || files.length === 0) {
    return res.status(400).json({ error: 'Project id and files are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const repositoryRootPath = await getRepositoryRootPath(projectPath);

    for (const file of files) {
      const { repositoryRelativeFilePath } = await resolveRepositoryFilePath(projectPath, file);
      await spawnAsync('git', ['add', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
    }

    res.json({ success: true });
  } catch (error) {
    answerGitActionError(res, error, 'Git stage error:', 'Staging the files failed on the server');
  }
});

// Unstage files (remove from the index, keep the worktree changes)
router.post('/unstage', async (req, res) => {
  const { project, files } = req.body;

  if (!project || !Array.isArray(files) || files.length === 0) {
    return res.status(400).json({ error: 'Project id and files are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const repositoryRootPath = await getRepositoryRootPath(projectPath);
    const hasCommits = await repositoryHasCommits(projectPath);

    for (const file of files) {
      const { repositoryRelativeFilePath } = await resolveRepositoryFilePath(projectPath, file);
      if (hasCommits) {
        await spawnAsync('git', ['reset', 'HEAD', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
      } else {
        // No HEAD to reset against before the first commit; dropping the
        // index entry is the only way to unstage while keeping the file.
        await spawnAsync('git', ['rm', '--cached', '-r', '--force', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
      }
    }

    res.json({ success: true });
  } catch (error) {
    answerGitActionError(res, error, 'Git unstage error:', 'Unstaging the files failed on the server');
  }
});

// Revert latest local commit (keeps changes staged)
router.post('/revert-local-commit', async (req, res) => {
  const { project } = req.body;

  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    try {
      await spawnAsync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: projectPath });
    } catch (error) {
      return res.status(400).json({
        error: 'No local commit to revert',
        details: 'This repository has no commit yet.',
      });
    }

    try {
      // Soft reset rewinds one commit while preserving all file changes in the index.
      await spawnAsync('git', ['reset', '--soft', 'HEAD~1'], { cwd: projectPath });
    } catch (error) {
      const errorDetails = `${error.stderr || ''} ${error.message || ''}`;
      const isInitialCommit = errorDetails.includes('HEAD~1') &&
        (errorDetails.includes('unknown revision') || errorDetails.includes('ambiguous argument'));

      if (!isInitialCommit) {
        throw error;
      }

      // Initial commit has no parent; deleting HEAD uncommits it and keeps files staged.
      await spawnAsync('git', ['update-ref', '-d', 'HEAD'], { cwd: projectPath });
    }

    res.json({
      success: true,
      output: 'Latest local commit reverted successfully. Changes were kept staged.',
    });
  } catch (error) {
    answerGitActionError(res, error, 'Git revert local commit error:', 'Reverting the commit failed on the server');
  }
});

// Get list of branches
router.get('/branches', async (req, res) => {
  const { project } = req.query;
  
  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    
    // Validate git repository
    await validateGitRepository(projectPath);
    
    // Get all branches
    const { stdout } = await spawnAsync('git', ['branch', '-a'], { cwd: projectPath });

    const rawLines = stdout
      .split('\n')
      .map(b => b.trim())
      .filter(b => b && !b.includes('->'));

    // Local branches (may start with '* ' for current)
    const localBranches = rawLines
      .filter(b => !b.startsWith('remotes/'))
      .map(b => (b.startsWith('* ') ? b.substring(2) : b));

    // Remote branches — strip 'remotes/<remote>/' prefix
    const remoteBranches = rawLines
      .filter(b => b.startsWith('remotes/'))
      .map(b => b.replace(/^remotes\/[^/]+\//, ''))
      .filter(name => !localBranches.includes(name)); // skip if already a local branch

    // Backward-compat flat list (local + unique remotes, deduplicated)
    const branches = [...localBranches, ...remoteBranches]
      .filter((b, i, arr) => arr.indexOf(b) === i);

    res.json({ branches, localBranches, remoteBranches });
  } catch (error) {
    answerGitReadError(res, error, 'Git branches error:', 'Listing the branches failed on the server');
  }
});

// Checkout branch
router.post('/checkout', async (req, res) => {
  const { project, branch } = req.body;
  
  if (!project || !branch) {
    return res.status(400).json({ error: 'Project id and branch are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    
    // Checkout the branch
    validateBranchName(branch);
    const { stdout } = await spawnAsync('git', ['checkout', branch, '--'], { cwd: projectPath });
    
    res.json({ success: true, output: stdout });
  } catch (error) {
    answerGitActionError(res, error, 'Git checkout error:', 'Switching branches failed on the server');
  }
});

// Create new branch
router.post('/create-branch', async (req, res) => {
  const { project, branch } = req.body;
  
  if (!project || !branch) {
    return res.status(400).json({ error: 'Project id and branch name are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    
    // Create and checkout new branch
    validateBranchName(branch);
    const { stdout } = await spawnAsync('git', ['checkout', '-b', branch], { cwd: projectPath });
    
    res.json({ success: true, output: stdout });
  } catch (error) {
    answerGitActionError(res, error, 'Git create branch error:', 'Creating the branch failed on the server');
  }
});

// Delete a local branch
router.post('/delete-branch', async (req, res) => {
  const { project, branch, force = false } = req.body;

  if (!project || !branch) {
    return res.status(400).json({ error: 'Project id and branch name are required' });
  }

  if (typeof force !== 'boolean') {
    return res.status(400).json({ error: 'force must be a boolean' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    validateBranchName(branch);
    const stdout = await deleteLocalBranch({
      projectPath,
      branch,
      force,
      runCommand: spawnAsync,
    });
    res.json({ success: true, output: stdout });
  } catch (error) {
    answerGitActionError(res, error, 'Git delete branch error:', 'Deleting the branch failed on the server');
  }
});

// Fields are joined with the ASCII unit separator so pipes (or anything else
// typed into a commit subject) cannot break parsing.
const GIT_LOG_PRETTY_FORMAT = '%H%x1f%P%x1f%D%x1f%an%x1f%ae%x1f%ad%x1f%s';

// Get recent commits (across all branches, in graph order)
router.get('/commits', async (req, res) => {
  const { project, limit = 10 } = req.query;

  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const parsedLimit = Number.parseInt(String(limit), 10);
    const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, 100)
      : 10;

    // Branches/remotes/tags (not --all, which would drag in refs/stash) with
    // `--topo-order` guarantee children appear before their parents across
    // every branch, which the frontend lane-assignment relies on.
    // `--shortstat` replaces the previous per-commit `git show --stat` calls.
    const { stdout } = await spawnAsync(
      'git',
      [
        'log',
        '--branches',
        '--remotes',
        '--tags',
        '--topo-order',
        '--shortstat',
        `--pretty=format:${GIT_LOG_PRETTY_FORMAT}`,
        '--date=iso-strict',
        '-n', String(safeLimit)
      ],
      { cwd: projectPath },
    );

    res.json({ commits: parseGitLogWithStats(stdout) });
  } catch (error) {
    answerGitReadError(res, error, 'Git commits error:', 'Listing the commits failed on the server');
  }
});

// Get diff for a specific commit
router.get('/commit-diff', async (req, res) => {
  const { project, commit } = req.query;
  
  if (!project || !commit) {
    return res.status(400).json({ error: 'Project id and commit hash are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);

    // Validate commit reference (defense-in-depth)
    validateCommitRef(commit);

    // Get diff for the commit
    const { stdout, isStdoutTruncated } = await spawnAsync(
      'git', ['show', commit],
      { cwd: projectPath, maxStdoutBytes: COMMIT_DIFF_BYTE_LIMIT }
    );

    const isTruncated = isStdoutTruncated || stdout.length > COMMIT_DIFF_CHARACTER_LIMIT;
    const diff = isTruncated
      ? `${stdout.slice(0, COMMIT_DIFF_CHARACTER_LIMIT)}\n\n... Diff truncated to keep the UI responsive ...`
      : stdout;

    res.json({ diff, isTruncated });
  } catch (error) {
    answerGitReadError(res, error, 'Git commit diff error:', 'Reading the commit failed on the server');
  }
});

// Generate commit message based on staged changes using AI
router.post('/generate-commit-message', async (req, res) => {
  const { project, files, provider = 'claude' } = req.body;

  if (!project || !files || files.length === 0) {
    return res.status(400).json({ error: 'Project id and files are required' });
  }

  // Validate provider
  if (!['claude', 'cursor'].includes(provider)) {
    return res.status(400).json({ error: 'provider must be "claude" or "cursor"' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const repositoryRootPath = await getRepositoryRootPath(projectPath);

    // Get diff for selected files
    let diffContext = '';
    for (const file of files) {
      try {
        const { repositoryRelativeFilePath } = await resolveRepositoryFilePath(projectPath, file);
        const { stdout } = await spawnAsync(
          'git', ['diff', 'HEAD', '--', repositoryRelativeFilePath],
          { cwd: repositoryRootPath, maxStdoutBytes: COMMIT_MESSAGE_DIFF_BYTES }
        );
        if (stdout) {
          diffContext += `\n--- ${repositoryRelativeFilePath} ---\n${stdout}`;
        }
      } catch (error) {
        console.error(`Error getting diff for ${file}:`, error);
      }
    }

    // If no diff found, might be untracked files
    if (!diffContext.trim()) {
      // Try to get content of untracked files
      for (const file of files) {
        try {
          const { repositoryRelativeFilePath } = await resolveRepositoryFilePath(projectPath, file);
          const filePath = path.join(repositoryRootPath, repositoryRelativeFilePath);
          const stats = await fs.stat(filePath);

          if (stats.isDirectory()) {
            diffContext += `\n--- ${repositoryRelativeFilePath} (new directory) ---\n`;
          } else if (stats.isFile()) {
            const head = await readFileHead(filePath, UNTRACKED_CONTEXT_BYTES);
            diffContext += `\n--- ${repositoryRelativeFilePath} (new file) ---\n${head.substring(0, UNTRACKED_CONTEXT_CHARACTERS)}\n`;
          }
        } catch (error) {
          console.error(`Error reading file ${file}:`, error);
        }
      }
    }

    // Generate commit message using AI
    const message = await generateCommitMessageWithAI(files, diffContext, provider, projectPath);

    res.json({ message });
  } catch (error) {
    answerGitActionError(res, error, 'Generate commit message error:', 'Generating the commit message failed on the server');
  }
});

/**
 * Generates a commit message using AI (Claude SDK or Cursor CLI)
 * @param {Array<string>} files - List of changed files
 * @param {string} diffContext - Git diff content
 * @param {string} provider - 'claude' or 'cursor'
 * @param {string} projectPath - Project directory path
 * @returns {Promise<string>} Generated commit message
 */
async function generateCommitMessageWithAI(files, diffContext, provider, projectPath) {
  // Create the prompt
  const prompt = `Generate a conventional commit message for these changes.

REQUIREMENTS:
- Format: type(scope): subject
- Include body explaining what changed and why
- Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore
- Subject under 50 chars, body wrapped at 72 chars
- Focus on user-facing changes, not implementation details
- Consider what's being added AND removed
- Return ONLY the commit message (no markdown, explanations, or code blocks)

FILES CHANGED:
${files.map(f => `- ${f}`).join('\n')}

DIFFS:
${diffContext.substring(0, COMMIT_MESSAGE_DIFF_CHARACTERS)}

Generate the commit message:`;

  try {
    // Create a simple writer that collects the response
    let responseText = '';
    const writer = {
      send: (data) => {
        try {
          const parsed = typeof data === 'string' ? JSON.parse(data) : data;
          console.log('🔍 Writer received message type:', parsed.type);

          // Handle different message formats from Claude SDK and Cursor CLI
          // Claude SDK sends: {type: 'claude-response', data: {message: {content: [...]}}}
          if (parsed.type === 'claude-response' && parsed.data) {
            const message = parsed.data.message || parsed.data;
            console.log('📦 Claude response message:', JSON.stringify(message, null, 2).substring(0, 500));
            if (message.content && Array.isArray(message.content)) {
              // Extract text from content array
              for (const item of message.content) {
                if (item.type === 'text' && item.text) {
                  console.log('✅ Extracted text chunk:', item.text.substring(0, 100));
                  responseText += item.text;
                }
              }
            }
          }
          // Cursor CLI sends: {type: 'cursor-output', output: '...'}
          else if (parsed.type === 'cursor-output' && parsed.output) {
            console.log('✅ Cursor output:', parsed.output.substring(0, 100));
            responseText += parsed.output;
          }
          // Also handle direct text messages
          else if (parsed.type === 'text' && parsed.text) {
            console.log('✅ Direct text:', parsed.text.substring(0, 100));
            responseText += parsed.text;
          }
        } catch (e) {
          // Ignore parse errors
          console.error('Error parsing writer data:', e);
        }
      },
      setSessionId: () => {}, // No-op for this use case
    };

    console.log('🚀 Calling AI agent with provider:', provider);
    console.log('📝 Prompt length:', prompt.length);

    // Call the appropriate agent
    if (provider === 'claude') {
      await queryClaudeSDK(prompt, {
        cwd: projectPath,
        permissionMode: 'bypassPermissions',
        model: 'sonnet',
        unattended: true // No person is there to answer an MCP server's request for input
      }, writer);
    } else if (provider === 'cursor') {
      await spawnCursor(prompt, {
        cwd: projectPath,
        skipPermissions: true
      }, writer);
    }

    console.log('📊 Total response text collected:', responseText.length, 'characters');
    console.log('📄 Response preview:', responseText.substring(0, 200));

    // Clean up the response
    const cleanedMessage = cleanCommitMessage(responseText);
    console.log('🧹 Cleaned message:', cleanedMessage.substring(0, 200));

    return cleanedMessage || 'chore: update files';
  } catch (error) {
    console.error('Error generating commit message with AI:', error);
    // Fallback to simple message
    return `chore: update ${files.length} file${files.length !== 1 ? 's' : ''}`;
  }
}

/**
 * Cleans the AI-generated commit message by removing markdown, code blocks, and extra formatting
 * @param {string} text - Raw AI response
 * @returns {string} Clean commit message
 */
function cleanCommitMessage(text) {
  if (!text || !text.trim()) {
    return '';
  }

  let cleaned = text.trim();

  // Remove markdown code blocks
  cleaned = cleaned.replace(/```[a-z]*\n/g, '');
  cleaned = cleaned.replace(/```/g, '');

  // Remove markdown headers
  cleaned = cleaned.replace(/^#+\s*/gm, '');

  // Remove leading/trailing quotes
  cleaned = cleaned.replace(/^["']|["']$/g, '');

  // If there are multiple lines, take everything (subject + body)
  // Just clean up extra blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  // Remove any explanatory text before the actual commit message
  // Look for conventional commit pattern and start from there
  const conventionalCommitMatch = cleaned.match(/(feat|fix|docs|style|refactor|perf|test|build|ci|chore)(\(.+?\))?:.+/s);
  if (conventionalCommitMatch) {
    cleaned = cleaned.substring(cleaned.indexOf(conventionalCommitMatch[0]));
  }

  return cleaned.trim();
}

// Get remote status (ahead/behind commits with smart remote detection)
router.get('/remote-status', async (req, res) => {
  const { project } = req.query;
  
  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    const branch = await getCurrentBranchName(projectPath);
    const hasCommits = await repositoryHasCommits(projectPath);

    const { stdout: remoteOutput } = await spawnAsync('git', ['remote'], { cwd: projectPath });
    const remotes = remoteOutput.trim().split('\n').filter(r => r.trim());
    const hasRemote = remotes.length > 0;
    const fallbackRemoteName = hasRemote
      ? (remotes.includes('origin') ? 'origin' : remotes[0])
      : null;

    // Repositories initialized with `git init` can have a branch but no commits.
    // Return a non-error state so the UI can show the initial-commit workflow.
    if (!hasCommits) {
      return res.json({
        hasRemote,
        hasUpstream: false,
        branch,
        remoteName: fallbackRemoteName,
        ahead: 0,
        behind: 0,
        isUpToDate: false,
        message: 'Repository has no commits yet'
      });
    }

    // Check if there's a remote tracking branch (smart detection)
    let trackingBranch;
    let upstreamRef;
    let remoteName;
    try {
      const { stdout } = await spawnAsync('git', ['rev-parse', '--abbrev-ref', `${branch}@{upstream}`], { cwd: projectPath });
      trackingBranch = stdout.trim();
      remoteName = trackingBranch.split('/')[0]; // Extract remote name (e.g., "origin/main" -> "origin")
      // The FULL name of that same ref, for the two reads that have to name one ref exactly. Git
      // resolves a short name by its own dwim order, where `refs/heads/<name>` comes BEFORE
      // `refs/remotes/<name>`: a repository holding a local branch called `origin/main` would have
      // the counts and the push reflog read off THAT branch, while the panel names the
      // remote-tracking one — and the reflog read would answer "not pushed from here" about a
      // branch that was. `@{upstream}` resolves through the branch's own configuration, never
      // through that order.
      const { stdout: fullRef } = await spawnAsync('git', ['rev-parse', '--symbolic-full-name', `${branch}@{upstream}`], { cwd: projectPath });
      upstreamRef = fullRef.trim();
    } catch (error) {
      return res.json({
        hasRemote,
        hasUpstream: false,
        branch,
        remoteName: fallbackRemoteName,
        message: 'No remote tracking branch configured'
      });
    }

    // Get ahead/behind counts
    const { stdout: countOutput } = await spawnAsync(
      'git', ['rev-list', '--count', '--left-right', `${upstreamRef}...HEAD`],
      { cwd: projectPath }
    );
    
    const [behind, ahead] = countOutput.trim().split('\t').map(Number);

    // When this copy last pushed, read off the upstream ref's own reflog — the same local-only
    // source as the counts above, and null when it records no push (cloned here and never pushed,
    // or the entry has expired) so the panel can say that instead of inventing a time.
    const lastPushedAt = await readLastPushedAt({
      projectPath,
      trackingRef: upstreamRef,
      runCommand: spawnAsync
    });

    res.json({
      hasRemote: true,
      hasUpstream: true,
      branch,
      remoteBranch: trackingBranch,
      remoteName,
      ahead: ahead || 0,
      behind: behind || 0,
      isUpToDate: ahead === 0 && behind === 0,
      lastPushedAt
    });
  } catch (error) {
    answerGitReadError(res, error, 'Git remote status error:', 'Reading the remote status failed on the server');
  }
});

// Fetch from remote (using smart remote detection)
router.post('/fetch', async (req, res) => {
  const { project } = req.body;
  
  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    // Get current branch and its upstream remote
    const branch = await getCurrentBranchName(projectPath);

    let remoteName = 'origin'; // fallback
    try {
      const { stdout } = await spawnAsync('git', ['rev-parse', '--abbrev-ref', `${branch}@{upstream}`], { cwd: projectPath });
      remoteName = stdout.trim().split('/')[0]; // Extract remote name
    } catch (error) {
      // No upstream, try to fetch from origin anyway
      console.log('No upstream configured, using origin as fallback');
    }

    validateRemoteName(remoteName);
    const { stdout } = await spawnAsync('git', ['fetch', remoteName], { cwd: projectPath });

    res.json({ success: true, output: stdout || 'Fetch completed successfully', remoteName });
  } catch (error) {
    console.error('Git fetch error:', error);
    const gitSaid = gitFailureText(error);
    res.status(500).json({ 
      error: 'Fetch failed', 
      details: gitSaid.includes('Could not resolve host') 
        ? 'Unable to connect to remote repository. Check your internet connection.'
        : gitSaid.includes('fatal: \'origin\' does not appear to be a git repository')
        ? 'No remote repository configured. Add a remote with: git remote add origin <url>'
        : describeGitFailure(error)
    });
  }
});

// Pull from remote (fetch + merge using smart remote detection)
router.post('/pull', async (req, res) => {
  const { project } = req.body;
  
  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    // Get current branch and its upstream remote
    const branch = await getCurrentBranchName(projectPath);

    let remoteName = 'origin'; // fallback
    let remoteBranch = branch; // fallback
    try {
      const { stdout } = await spawnAsync('git', ['rev-parse', '--abbrev-ref', `${branch}@{upstream}`], { cwd: projectPath });
      const tracking = stdout.trim();
      remoteName = tracking.split('/')[0]; // Extract remote name
      remoteBranch = tracking.split('/').slice(1).join('/'); // Extract branch name
    } catch (error) {
      // No upstream, use fallback
      console.log('No upstream configured, using origin/branch as fallback');
    }

    validateRemoteName(remoteName);
    validateBranchName(remoteBranch);
    const { stdout } = await spawnAsync('git', ['pull', remoteName, remoteBranch], { cwd: projectPath });

    res.json({
      success: true,
      output: stdout || 'Pull completed successfully',
      remoteName,
      remoteBranch
    });
  } catch (error) {
    console.error('Git pull error:', error);

    // Enhanced error handling for common pull scenarios
    let errorMessage = 'Pull failed';
    let details = describeGitFailure(error);
    const gitSaid = gitFailureText(error);
    
    if (gitSaid.includes('CONFLICT')) {
      errorMessage = 'Merge conflicts detected';
      details = 'Pull created merge conflicts. Please resolve conflicts manually in the editor, then commit the changes.';
    } else if (gitSaid.includes('Please commit your changes or stash them')) {
      errorMessage = 'Uncommitted changes detected';  
      details = 'Please commit or stash your local changes before pulling.';
    } else if (gitSaid.includes('Could not resolve host')) {
      errorMessage = 'Network error';
      details = 'Unable to connect to remote repository. Check your internet connection.';
    } else if (gitSaid.includes('fatal: \'origin\' does not appear to be a git repository')) {
      errorMessage = 'Remote not configured';
      details = 'No remote repository configured. Add a remote with: git remote add origin <url>';
    } else if (/divergent branches|have diverged/i.test(gitSaid)) {
      // git 2.27+ says "divergent branches … Need to specify how to reconcile"; older git said "have diverged".
      // Whole phrases, because gitSaid also holds the command line, whose branch name may contain "diverge".
      errorMessage = 'Branches have diverged';
      details = 'Your local branch and the remote branch each have commits the other lacks. Reconcile them with a merge (git pull --no-rebase) or a rebase (git pull --rebase), or set pull.rebase to choose one by default.';
    }
    
    res.status(500).json({ 
      error: errorMessage, 
      details: details
    });
  }
});

/**
 * Which kind of refusal a failed `git push` is, read off git's own words, most specific first.
 *
 * A protected-branch refusal and a behind-the-remote one BOTH contain "rejected" — the first as
 * `! [remote rejected] main -> main (protected branch hook declined)` after GitHub's GH006 or
 * GitLab's "protected branches" line, the second as `! [rejected] … (fetch first|non-fast-forward)`
 * — so a bare "rejected" test told an operator to pull when the cure was a permission or rule
 * change. Any other `[remote rejected]` is the remote's own hook saying no, whose words git has
 * already printed. The client's receipt makes the same split (git-delegation/runEvidence.ts).
 */
type PushRefusal = 'protected' | 'behind-remote' | 'remote-hook';

const PUSH_REFUSAL_PATTERNS: [RegExp, PushRefusal][] = [
  [/GH006|GH013|protected branch|repository rule violations/i, 'protected'],
  [/\[rejected\]|non-fast-forward|fetch first|Updates were rejected/i, 'behind-remote'],
  [/\[remote rejected\]|hook declined/i, 'remote-hook'],
];

function classifyPushRefusal(gitMessage: string): PushRefusal | null {
  for (const [pattern, refusal] of PUSH_REFUSAL_PATTERNS) {
    if (pattern.test(gitMessage)) return refusal;
  }
  return null;
}

/**
 * What git itself said about a failed command. spawnAsync's Error message only names the command
 * ("Command failed: git push origin main"); git's reason is on `stderr` or `stdout` — "nothing to
 * commit" and a merge's CONFLICT lines are printed to stdout — so a test that read the message
 * alone could never see "[rejected]", a protected branch, a hostname failure or a conflict.
 */
function gitFailureText(error): string {
  const stderr = typeof error?.stderr === 'string' ? error.stderr : '';
  const stdout = typeof error?.stdout === 'string' ? error.stdout : '';
  return `${stderr}\n${stdout}\n${error?.message ?? ''}`;
}

const PROTECTED_BRANCH_DETAILS =
  'The remote protects this branch and takes no direct pushes to it. Push to another branch, or ask the repository owner to change the branch rule or your access.';

// Push commits to remote repository
router.post('/push', async (req, res) => {
  const { project } = req.body;
  
  if (!project) {
    return res.status(400).json({ error: 'Project id is required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    // Get current branch and its upstream remote
    const branch = await getCurrentBranchName(projectPath);

    let remoteName = 'origin'; // fallback
    let remoteBranch = branch; // fallback
    try {
      const { stdout } = await spawnAsync('git', ['rev-parse', '--abbrev-ref', `${branch}@{upstream}`], { cwd: projectPath });
      const tracking = stdout.trim();
      remoteName = tracking.split('/')[0]; // Extract remote name
      remoteBranch = tracking.split('/').slice(1).join('/'); // Extract branch name
    } catch (error) {
      // No upstream, use fallback
      console.log('No upstream configured, using origin/branch as fallback');
    }

    validateRemoteName(remoteName);
    validateBranchName(remoteBranch);
    const { stdout } = await spawnAsync('git', ['push', remoteName, remoteBranch], { cwd: projectPath });

    res.json({
      success: true,
      output: stdout || 'Push completed successfully',
      remoteName,
      remoteBranch
    });
  } catch (error) {
    console.error('Git push error:', error);
    
    // Enhanced error handling for common push scenarios
    let errorMessage = 'Push failed';
    let details = describeGitFailure(error);
    
    const gitSaid = gitFailureText(error);
    const refusal = classifyPushRefusal(gitSaid);
    if (refusal === 'protected') {
      errorMessage = 'Push refused: protected branch';
      details = PROTECTED_BRANCH_DETAILS;
    } else if (refusal === 'behind-remote') {
      errorMessage = 'Push rejected';
      details = 'The remote has newer commits. Pull first to merge changes before pushing.';
    } else if (refusal === 'remote-hook') {
      errorMessage = 'Push refused by the remote';
    } else if (gitSaid.includes('Could not resolve host')) {
      errorMessage = 'Network error';
      details = 'Unable to connect to remote repository. Check your internet connection.';
    } else if (gitSaid.includes('fatal: \'origin\' does not appear to be a git repository')) {
      errorMessage = 'Remote not configured';
      details = 'No remote repository configured. Add a remote with: git remote add origin <url>';
    } else if (gitSaid.includes('Permission denied')) {
      errorMessage = 'Authentication failed';
      details = 'Permission denied. Check your credentials or SSH keys.';
    } else if (gitSaid.includes('no upstream branch')) {
      errorMessage = 'No upstream branch';
      details = 'No upstream branch configured. Use: git push --set-upstream origin <branch>';
    }
    
    res.status(500).json({ 
      error: errorMessage, 
      details: details
    });
  }
});

// Publish branch to remote (set upstream and push)
router.post('/publish', async (req, res) => {
  const { project, branch } = req.body;
  
  if (!project || !branch) {
    return res.status(400).json({ error: 'Project id and branch are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);

    // Validate branch name
    validateBranchName(branch);

    // Get current branch to verify it matches the requested branch
    const currentBranchName = await getCurrentBranchName(projectPath);

    if (currentBranchName !== branch) {
      return res.status(400).json({
        error: `Branch mismatch. Current branch is ${currentBranchName}, but trying to publish ${branch}`
      });
    }

    // Check if remote exists
    let remoteName = 'origin';
    try {
      const { stdout } = await spawnAsync('git', ['remote'], { cwd: projectPath });
      const remotes = stdout.trim().split('\n').filter(r => r.trim());
      if (remotes.length === 0) {
        return res.status(400).json({
          error: 'No remote repository configured. Add a remote with: git remote add origin <url>'
        });
      }
      remoteName = remotes.includes('origin') ? 'origin' : remotes[0];
    } catch (error) {
      return res.status(400).json({
        error: 'No remote repository configured. Add a remote with: git remote add origin <url>'
      });
    }

    // Publish the branch (set upstream and push)
    validateRemoteName(remoteName);
    const { stdout } = await spawnAsync('git', ['push', '--set-upstream', remoteName, branch], { cwd: projectPath });
    
    res.json({ 
      success: true, 
      output: stdout || 'Branch published successfully', 
      remoteName,
      branch
    });
  } catch (error) {
    console.error('Git publish error:', error);
    
    // Enhanced error handling for common publish scenarios
    let errorMessage = 'Publish failed';
    let details = describeGitFailure(error);
    
    const gitSaid = gitFailureText(error);
    const refusal = classifyPushRefusal(gitSaid);
    if (refusal === 'protected') {
      errorMessage = 'Publish refused: protected branch';
      details = PROTECTED_BRANCH_DETAILS;
    } else if (refusal === 'behind-remote') {
      errorMessage = 'Publish rejected';
      details = 'The remote branch already exists and has different commits. Use push instead.';
    } else if (refusal === 'remote-hook') {
      errorMessage = 'Publish refused by the remote';
    } else if (gitSaid.includes('Could not resolve host')) {
      errorMessage = 'Network error';
      details = 'Unable to connect to remote repository. Check your internet connection.';
    } else if (gitSaid.includes('Permission denied')) {
      errorMessage = 'Authentication failed';
      details = 'Permission denied. Check your credentials or SSH keys.';
    } else if (gitSaid.includes('fatal:') && gitSaid.includes('does not appear to be a git repository')) {
      errorMessage = 'Remote not configured';
      details = 'Remote repository not properly configured. Check your remote URL.';
    }
    
    res.status(500).json({ 
      error: errorMessage, 
      details: details
    });
  }
});

// Discard changes for a specific file
router.post('/discard', async (req, res) => {
  const { project, file } = req.body;
  
  if (!project || !file) {
    return res.status(400).json({ error: 'Project id and file path are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const {
      repositoryRootPath,
      repositoryRelativeFilePath,
    } = await resolveRepositoryFilePath(projectPath, file);

    // Check file status to determine correct discard command
    const { stdout: statusOutput } = await spawnAsync(
      'git',
      ['status', '--porcelain', '--', repositoryRelativeFilePath],
      { cwd: repositoryRootPath },
    );

    if (!statusOutput.trim()) {
      return res.status(400).json({ error: 'No changes to discard for this file' });
    }

    const status = statusOutput.substring(0, 2);

    if (status === '??') {
      // Untracked file or directory - delete it
      const filePath = path.join(repositoryRootPath, repositoryRelativeFilePath);
      const stats = await fs.stat(filePath);

      if (stats.isDirectory()) {
        await fs.rm(filePath, { recursive: true, force: true });
      } else {
        await fs.unlink(filePath);
      }
    } else if (status.includes('M') || status.includes('D')) {
      // Modified or deleted file - restore from HEAD
      await spawnAsync('git', ['restore', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
    } else if (status.includes('A')) {
      // Added file - unstage it
      await spawnAsync('git', ['reset', 'HEAD', '--', repositoryRelativeFilePath], { cwd: repositoryRootPath });
    }
    
    res.json({ success: true, message: `Changes discarded for ${repositoryRelativeFilePath}` });
  } catch (error) {
    answerGitActionError(res, error, 'Git discard error:', 'Discarding the changes failed on the server');
  }
});

// Delete untracked file
router.post('/delete-untracked', async (req, res) => {
  const { project, file } = req.body;
  
  if (!project || !file) {
    return res.status(400).json({ error: 'Project id and file path are required' });
  }

  try {
    const projectPath = await getActualProjectPath(project);
    await validateGitRepository(projectPath);
    const {
      repositoryRootPath,
      repositoryRelativeFilePath,
    } = await resolveRepositoryFilePath(projectPath, file);

    // Check if file is actually untracked
    const { stdout: statusOutput } = await spawnAsync(
      'git',
      ['status', '--porcelain', '--', repositoryRelativeFilePath],
      { cwd: repositoryRootPath },
    );
    
    if (!statusOutput.trim()) {
      return res.status(400).json({ error: 'File is not untracked or does not exist' });
    }

    const status = statusOutput.substring(0, 2);
    
    if (status !== '??') {
      return res.status(400).json({ error: 'File is not untracked. Use discard for tracked files.' });
    }

    // Delete the untracked file or directory
    const filePath = path.join(repositoryRootPath, repositoryRelativeFilePath);
    const stats = await fs.stat(filePath);

    if (stats.isDirectory()) {
      // Use rm with recursive option for directories
      await fs.rm(filePath, { recursive: true, force: true });
      res.json({ success: true, message: `Untracked directory ${repositoryRelativeFilePath} deleted successfully` });
    } else {
      await fs.unlink(filePath);
      res.json({ success: true, message: `Untracked file ${repositoryRelativeFilePath} deleted successfully` });
    }
  } catch (error) {
    answerGitActionError(res, error, 'Git delete untracked error:', 'Deleting the untracked file failed on the server');
  }
});

return router;
}
