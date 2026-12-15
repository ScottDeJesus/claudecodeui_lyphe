import type { TFunction } from 'i18next';

import { classifyDiffLines } from '@/shared/utils';
import type {
  FileStatusCode,
  GitCommitSummary,
  GitRemoteStatus,
  GitStatusResponse,
  Tone,
  UpstreamPosition,
} from '@/shared/types';

const FILE_STATUS_LABELS: Record<FileStatusCode, string> = {
  M: 'Modified',
  A: 'Added',
  D: 'Deleted',
  U: 'Untracked',
};

/**
 * The tone each file status speaks in — the ONLY place this module decides that, so the
 * changed-file rows and a commit's own file list can never disagree about what a colour means.
 *
 * `D` takes `danger` because the file is gone, which is the one state here that reports a
 * loss; it is the tone token, never a red of this module's own (doctrine §5). `U` is
 * neutral — an untracked file is unknown to git, not wrong.
 */
const FILE_STATUS_TONES: Record<FileStatusCode, Tone> = {
  M: 'warn',
  A: 'positive',
  D: 'danger',
  U: 'neutral',
};

/** Used by the changed-file rows and by a commit's file list to name a status in words. */
export function getStatusLabel(status: FileStatusCode): string {
  return FILE_STATUS_LABELS[status] || status;
}

/** Used by those same two lists to tone a status chip. */
export function getStatusTone(status: FileStatusCode): Tone {
  return FILE_STATUS_TONES[status] || 'neutral';
}

/**
 * What the chip actually prints. Untracked shows `?` rather than `U` because that is the
 * mark git itself uses for a path it has never seen, and the reader has met it before.
 */
export function getStatusChipLetter(status: FileStatusCode): string {
  return status === 'U' ? '?' : status;
}

/**
 * `git status --porcelain` collapses a wholly-untracked directory to one `?? dir/` entry, so a
 * trailing slash is the only thing that tells a folder from a file here. Both the row's label
 * and what opening it shows turn on this.
 */
export function isDirectoryPath(path: string): boolean {
  return path.endsWith('/');
}

/**
 * A git failure said in plain English, with the plumbing kept for whoever wants it.
 *
 * Used by the panel's repository error state and by a diff that would not read — one place
 * decides how a failure reads, so `fatal: bad object` and an Express error string cannot each
 * grow their own wording. `raw` is what a `title=` hands to a reader who wants the real text.
 */
export function describeGitFailure(error: string, details?: string): {
  title: string;
  detail: string | null;
  raw: string;
} {
  const raw = [error, details].filter(Boolean).join(' — ');

  // The one failure shape the panel can actually name: a registered project whose directory
  // has been moved or deleted. Everything else is git plumbing nobody should have to read.
  // The path is the LAST thing in the message and may carry spaces, so it runs to the end of
  // the line rather than to the first blank.
  const missingPath = raw.match(/path not found:\s*([^\n]+)/i)?.[1]?.trim();
  if (missingPath) {
    return { title: "This project's folder is missing", detail: missingPath, raw };
  }

  return { title: 'Git could not read this', detail: null, raw };
}

/**
 * Decides the panel's `UpstreamPosition` — ONE call, made by GitPanel, whose answer the header
 * and the Changes view both read — from the server's own flags, never from the TYPE of `ahead`.
 *
 * `/api/git/remote-status` has three shapes that are not "tracked": a repository with no
 * commits (`hasUpstream: false` WITH `ahead: 0`), a branch with no tracking ref
 * (`hasUpstream: false`, no `ahead` key at all), and a read that failed (`error` only). Two of
 * those carry a zero or nothing, and none of them may ever be shown as nothing left to push.
 */
export function describeUpstreamPosition(
  remoteStatus: GitRemoteStatus | null,
  status: GitStatusResponse | null,
): UpstreamPosition {
  if (!remoteStatus || remoteStatus.error) {
    return { kind: 'unread', reason: remoteStatus?.error ?? null };
  }
  if (remoteStatus.hasUpstream === true && typeof remoteStatus.ahead === 'number') {
    return {
      kind: 'tracked',
      ahead: remoteStatus.ahead,
      remoteBranch: remoteStatus.remoteBranch ?? null,
      // Absent and null both mean the server recorded no push from this copy; they render the same.
      lastPushedAt: remoteStatus.lastPushedAt ?? null,
    };
  }
  // `hasCommits` rides on /status, and it is the server's own reason for the first shape.
  if (status?.hasCommits === false) {
    return { kind: 'no-commits' };
  }
  if (remoteStatus.hasUpstream === false) {
    return { kind: 'no-upstream' };
  }
  // A body carrying neither flag is not a shape the server sends. Nothing is known from it.
  return { kind: 'unread', reason: null };
}

/**
 * How old a push has to be before the line drops the age and keeps the date: past a day the two
 * would be the same moment written twice, and the stamp is the one the reader can act on.
 */
const LAST_PUSH_AGE_LIMIT_SECONDS = 24 * 60 * 60;

/**
 * The header's last-pushed badge, or null when this branch has no push to describe.
 *
 * Only `tracked` has an upstream to have pushed to, so the other three kinds say their own thing
 * elsewhere and show no line at all: "not pushed from here" is a useless thing to read about a
 * branch that tracks nothing. On a tracked branch, a null `lastPushedAt` is the server's own
 * answer that this copy's reflog holds no push, and it is said in words rather than drawn as a
 * zero or a dash — the one state where the app knows there is no time to show.
 *
 * Otherwise: the age in words beside the local date and time (`Last pushed 2 hours ago · Sep 24,
 * 7:46 AM`), and past a day the date and time alone. `title` carries the same moment in full for
 * the tooltip. Used by GitStatusHeader; `language` is the app's chosen language, so the stamp
 * follows the words around it rather than the browser's own locale.
 */
export function describeLastPush(
  upstream: UpstreamPosition,
  t: TFunction,
  language: string,
): { label: string; title?: string } | null {
  if (upstream.kind !== 'tracked') return null;
  if (!upstream.lastPushedAt) return { label: t('gitPanel.neverPushed') };

  const pushedAt = new Date(upstream.lastPushedAt);
  const title = t('gitPanel.lastPushed', {
    when: pushedAt.toLocaleString(language, { dateStyle: 'full', timeStyle: 'short' }),
  });

  const stamp = formatPushStamp(pushedAt, language);
  const ageSeconds = Math.floor((Date.now() - pushedAt.getTime()) / 1000);
  if (ageSeconds >= LAST_PUSH_AGE_LIMIT_SECONDS) {
    return { label: t('gitPanel.lastPushed', { when: stamp }), title };
  }
  return { label: t('gitPanel.lastPushed', { when: `${describePushAge(ageSeconds, t)} · ${stamp}` }), title };
}

/**
 * `Sep 24, 7:46 AM` in the reader's own time zone, with the year added once the push was not this
 * year — an undated `Sep 24` would otherwise read as the most recent one.
 */
function formatPushStamp(pushedAt: Date, language: string): string {
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  };
  if (pushedAt.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
  return pushedAt.toLocaleString(language, options);
}

/**
 * The age in words, for a push younger than a day. A clock skewed the other way (a reflog entry
 * stamped in the future) floors at "just now" rather than counting backwards.
 */
function describePushAge(ageSeconds: number, t: TFunction): string {
  if (ageSeconds < 60) return t('gitPanel.age.justNow');

  const minutes = Math.floor(ageSeconds / 60);
  if (minutes < 60) return t('gitPanel.age.minutesAgo', { count: minutes });
  return t('gitPanel.age.hoursAgo', { count: Math.floor(minutes / 60) });
}

/**
 * The first `ahead` commits of THIS branch's history, taken from a list that was read for the
 * History graph and so spans every ref (`git log --branches --remotes --tags --topo-order`) —
 * or null when that list cannot say which those are.
 *
 * Topo-order puts children before parents, so nothing ABOVE the entry decorated `HEAD` can be
 * reachable from HEAD — a commit on another branch, or the remote's own newer commits when this
 * branch is behind — and the slice starts at HEAD rather than at the top. When HEAD is not in
 * the window at all (fifty or more newer commits on some other ref pushed it below the cut) the
 * whole window is other refs' commits, and a slice from its top would be a list of PUSHED
 * commits under a heading saying they are not: that is the null. What neither can rule out is
 * a foreign commit sorted BELOW HEAD inside the first `ahead` entries — the list is only
 * provably `@{u}..HEAD` when it is read as such, a server read this panel has not got
 * (git.routes.ts `/commits` asks every ref, for the graph).
 */
export function selectUnpushedCommits(commits: GitCommitSummary[], ahead: number): GitCommitSummary[] | null {
  if (ahead <= 0) return [];
  const headIndex = commits.findIndex((commit) =>
    commit.refs?.some((ref) => ref === 'HEAD' || ref.startsWith('HEAD -> ')));
  if (headIndex === -1) return null;
  return commits.slice(headIndex, headIndex + ahead);
}

// ---------------------------------------------------------------------------
// Parse `git show` output to extract per-file change info
// ---------------------------------------------------------------------------

export type CommitFileChange = {
  path: string;
  directory: string;
  filename: string;
  status: FileStatusCode;
  insertions: number;
  deletions: number;
};

export type CommitFileSummary = {
  files: CommitFileChange[];
  totalFiles: number;
  totalInsertions: number;
  totalDeletions: number;
};

/**
 * Used by the History tab's `CommitHistoryItem` to draw the stats card and the changed-file list
 * of an opened commit from the SAME text the diff viewer below them prints — one read, so the
 * two halves of that card cannot describe different commits.
 *
 * Everything is counted off the patch, so a commit with no patch counts to zero: `git show`
 * omits a MERGE's patch and prints only its header, and such a row draws Files 0 / +0 / -0 above
 * the header it did get. Known, and left as it is — the fix is a per-file read this panel does
 * not make (`.verify/phase-10.mjs` §7c measures what the route really returns for a merge).
 */
export function parseCommitFiles(showOutput: string): CommitFileSummary {
  const files: CommitFileChange[] = [];
  // Split on file diff boundaries
  const fileDiffs = showOutput.split(/^diff --git /m).slice(1);

  for (const section of fileDiffs) {
    const lines = section.split('\n');
    // Extract path from "a/path b/path"
    const header = lines[0] ?? '';
    const match = header.match(/^a\/(.+?) b\/(.+)/);
    if (!match) continue;

    const pathA = match[1];
    const pathB = match[2];

    // Determine status
    let status: FileStatusCode = 'M';
    const joined = lines.slice(0, 6).join('\n');
    if (joined.includes('new file mode')) status = 'A';
    else if (joined.includes('deleted file mode')) status = 'D';

    const filePath = status === 'D' ? pathA : pathB;

    // Counted by place, not prefix: a '---'/'+++' inside a hunk is a changed line whose text starts '--'/'++'.
    const kinds = classifyDiffLines(lines);
    const insertions = kinds.filter((kind) => kind === 'add').length;
    const deletions = kinds.filter((kind) => kind === 'remove').length;

    const lastSlash = filePath.lastIndexOf('/');
    const directory = lastSlash >= 0 ? filePath.substring(0, lastSlash + 1) : '';
    const filename = lastSlash >= 0 ? filePath.substring(lastSlash + 1) : filePath;

    files.push({ path: filePath, directory, filename, status, insertions, deletions });
  }

  return {
    files,
    totalFiles: files.length,
    totalInsertions: files.reduce((sum, f) => sum + f.insertions, 0),
    totalDeletions: files.reduce((sum, f) => sum + f.deletions, 0),
  };
}
