/**
 * Git's branch-name rules (those of `git check-ref-format --branch`), checked without starting git, so a name a
 * route hands to git can only ever be read as a branch: never as an option ('-f', '--force' discard uncommitted
 * work) nor as a pathspec ('.' discards every unstaged change under the folder).
 * Used by the git panel's routes (modules/git/git.routes.ts) and the agent route (modules/agent/agent.routes.ts).
 */
export type BranchNameVerdict = { valid: true } | { valid: false; error: string };

type BranchNameRule = { pattern: RegExp; message: string };

const BRANCH_NAME_RULES: readonly BranchNameRule[] = [
  { pattern: /^-/, message: 'Branch name cannot start with a dash' },
  { pattern: /^@$/, message: 'Branch name cannot be @' },
  // Also refuses '.' and '..', which git reads as a pathspec rather than a branch.
  { pattern: /(^|\/)\./, message: 'No part of a branch name can start with a dot' },
  { pattern: /\.$/, message: 'Branch name cannot end with a dot' },
  { pattern: /\.\./, message: 'Branch name cannot contain consecutive dots (..)' },
  { pattern: /\s/, message: 'Branch name cannot contain spaces' },
  { pattern: /[~^:?*\[\\]/, message: 'Branch name cannot contain special characters: ~ ^ : ? * [ \\' },
  { pattern: /@\{/, message: 'Branch name cannot contain @{' },
  { pattern: /\/$/, message: 'Branch name cannot end with a slash' },
  { pattern: /^\//, message: 'Branch name cannot start with a slash' },
  { pattern: /\/\//, message: 'Branch name cannot contain consecutive slashes' },
  { pattern: /\.lock(\/|$)/, message: 'No part of a branch name can end with .lock' },
  { pattern: /[\x00-\x1F\x7F]/, message: 'Branch name cannot contain control characters' },
];

/** Judges a branch name from a request body; anything that is not a non-empty string is refused. */
export function validateBranchName(branchName: unknown): BranchNameVerdict {
  if (typeof branchName !== 'string' || branchName.trim() === '') {
    return { valid: false, error: 'Branch name cannot be empty' };
  }
  for (const { pattern, message } of BRANCH_NAME_RULES) {
    if (pattern.test(branchName)) {
      return { valid: false, error: message };
    }
  }
  return { valid: true };
}
