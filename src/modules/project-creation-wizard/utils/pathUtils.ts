const SSH_PREFIXES = ['git@', 'ssh://'];
const WINDOWS_DRIVE_PATTERN = /^[A-Za-z]:\\?$/;

export const isSshGitUrl = (url: string): boolean => {
  const trimmedUrl = url.trim();
  return SSH_PREFIXES.some((prefix) => trimmedUrl.startsWith(prefix));
};

export const shouldShowGithubAuthentication = (githubUrl: string): boolean =>
  githubUrl.trim().length > 0 && !isSshGitUrl(githubUrl);

export const isCloneWorkflow = (githubUrl: string): boolean =>
  githubUrl.trim().length > 0;

export const getSuggestionRootPath = (inputPath: string): string => {
  const trimmedPath = inputPath.trim();
  const lastSeparatorIndex = Math.max(trimmedPath.lastIndexOf('/'), trimmedPath.lastIndexOf('\\'));
  if (lastSeparatorIndex === 2 && /^[A-Za-z]:/.test(trimmedPath)) {
    return `${trimmedPath.slice(0, 2)}\\`;
  }

  // A bare word has no folder of its own to browse, so it browses home; a path
  // whose only separator is the leading one ("/opt") lives in the root folder.
  if (lastSeparatorIndex < 0) {
    return '~';
  }

  return lastSeparatorIndex === 0 ? '/' : trimmedPath.slice(0, lastSeparatorIndex);
};

const WORKSPACE_ROOT_FOLDER = '~';
const HTTP_FORBIDDEN = 403;

// The server browses only inside its workspace root (the home folder by default) and answers 403 for any folder
// outside it, "/" and "/home" included. A typed prefix of the root ("/hom", "/home/ly") names such a parent, and the
// root's own children are then the ones that can start with what was typed. Answers the one folder to browse next, or
// null when the failure is not a refusal or the refused folder already was the root.
export const getSuggestionRetryPath = (browsedPath: string, status: number | undefined): string | null =>
  status === HTTP_FORBIDDEN && browsedPath !== WORKSPACE_ROOT_FOLDER ? WORKSPACE_ROOT_FOLDER : null;

// Handles root edge cases for Unix-like and Windows paths. `topPath` is the top folder the server lets a browser show
// (the browse answer's `root`, null when it names none): the server refuses the folder above it, so it has no parent to offer.
export const getParentPath = (currentPath: string, topPath: string | null = null): string | null => {
  if (currentPath === topPath || currentPath === '~' || currentPath === '/' || WINDOWS_DRIVE_PATTERN.test(currentPath)) {
    return null;
  }

  const lastSeparatorIndex = Math.max(currentPath.lastIndexOf('/'), currentPath.lastIndexOf('\\'));
  if (lastSeparatorIndex <= 0) {
    return '/';
  }

  if (lastSeparatorIndex === 2 && /^[A-Za-z]:/.test(currentPath)) {
    return `${currentPath.slice(0, 2)}\\`;
  }

  return currentPath.slice(0, lastSeparatorIndex);
};

export const joinFolderPath = (basePath: string, folderName: string): string => {
  const normalizedBasePath = basePath.trim().replace(/[\\/]+$/, '');
  const separator =
    normalizedBasePath.includes('\\') && !normalizedBasePath.includes('/') ? '\\' : '/';
  return `${normalizedBasePath}${separator}${folderName.trim()}`;
};
