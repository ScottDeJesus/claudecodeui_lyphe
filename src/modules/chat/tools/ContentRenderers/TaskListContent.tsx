import React from 'react';

type TaskItem = {
  id: string;
  subject: string;
  status: 'pending' | 'in_progress' | 'completed';
  owner?: string;
  blockedBy?: string[];
};

type TaskListContentProps = {
  content: string;
};

const TASK_STATUSES: readonly TaskItem['status'][] = ['pending', 'in_progress', 'completed'];

// A row is only a line that STARTS with a task number ('#15.', '- #15', indented), so a note naming '#42' is no row.
const TASK_LINE = /^\s*(?:-\s*)?#(\d+)\.?\s*(.*)$/;
const STATUS_PREFIX = /^\[(\w+)\]\s*/;
const STATUS_SUFFIX = /\s*\(status:\s*(\w+)\)/;
// Owners are soul and agent names, which carry hyphens: anything but a closing paren.
const OWNER_SUFFIX = /\s*\(owner:\s*([^)]*)\)\s*$/;
const BLOCKED_BY_SUFFIX = /\s*blockedBy:\s*\[([^\]]*)\]\s*$/;

function toTaskStatus(word: string | undefined): TaskItem['status'] {
  return TASK_STATUSES.find(status => status === word) ?? 'pending';
}

function parseTaskLine(line: string): TaskItem | null {
  // Match patterns like: #15. [in_progress] Subject here
  // or: - #15 [in_progress] Subject (owner: agent) blockedBy: [1, 2]
  // or: #15. Subject here (status: in_progress)
  const lineMatch = line.match(TASK_LINE);
  if (!lineMatch) return null;
  const [, id, rest] = lineMatch;

  let subject = rest;
  let statusWord: string | undefined;
  const prefix = subject.match(STATUS_PREFIX);
  if (prefix) {
    statusWord = prefix[1];
    subject = subject.slice(prefix[0].length);
  }
  const suffix = subject.match(STATUS_SUFFIX);
  if (suffix) {
    statusWord = statusWord ?? suffix[1];
    subject = subject.replace(STATUS_SUFFIX, '');
  }

  // owner and blockedBy trail the subject in either order, so peel whichever sits last, twice.
  let owner: string | undefined;
  let blockedBy: string[] | undefined;
  for (let pass = 0; pass < 2; pass++) {
    const ownerMatch = owner === undefined ? subject.match(OWNER_SUFFIX) : null;
    if (ownerMatch) {
      owner = ownerMatch[1].trim();
      subject = subject.slice(0, ownerMatch.index);
      continue;
    }
    const blockedMatch = blockedBy === undefined ? subject.match(BLOCKED_BY_SUFFIX) : null;
    if (blockedMatch) {
      blockedBy = blockedMatch[1].split(',').map(s => s.trim()).filter(Boolean);
      subject = subject.slice(0, blockedMatch.index);
    }
  }

  return { id, subject: subject.trim(), status: toTaskStatus(statusWord), owner, blockedBy };
}

function parseTaskContent(content: string): TaskItem[] {
  return content
    .split('\n')
    .map(parseTaskLine)
    .filter((task): task is TaskItem => task !== null);
}

const statusConfig = {
  completed: {
    icon: (
      <svg className="h-3.5 w-3.5 text-[var(--pos-ink)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    textClass: 'line-through text-muted-foreground',
    badgeClass: 'bg-[var(--pos-soft)] text-[var(--pos-ink)] border-border'
  },
  in_progress: {
    icon: (
      <svg className="h-3.5 w-3.5 text-[var(--info-ink)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    textClass: 'text-foreground',
    badgeClass: 'bg-[var(--info-soft)] text-[var(--info-ink)] border-border'
  },
  pending: {
    icon: (
      <svg className="h-3.5 w-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" strokeWidth={2} />
      </svg>
    ),
    textClass: 'text-foreground',
    badgeClass: 'bg-muted text-muted-foreground border-border'
  }
};

/**
 * Renders task list results with proper status icons and compact layout
 * Parses text content from TaskList/TaskGet results
 *
 * Rendered by chat's ToolRenderer as the content of a task-list tool result.
 */
export const TaskListContent: React.FC<TaskListContentProps> = ({ content }) => {
  const tasks = parseTaskContent(content);

  // If we couldn't parse any tasks, fall back to text display
  if (tasks.length === 0) {
    return (
      <pre className="whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
        {content}
      </pre>
    );
  }

  const completed = tasks.filter(t => t.status === 'completed').length;
  const total = tasks.length;

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[11px] text-muted-foreground">
          {completed}/{total} completed
        </span>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-[var(--pos-dot)] transition-all"
            style={{ width: `${total > 0 ? (completed / total) * 100 : 0}%` }}
          />
        </div>
      </div>
      <div className="space-y-px">
        {tasks.map((task, index) => {
          // Two lines may name the same #n; the index keeps their keys apart.
          const config = statusConfig[task.status];
          return (
            <div
              key={`${index}-${task.id}`}
              className="group flex items-center gap-1.5 py-0.5"
            >
              <span className="shrink-0">{config.icon}</span>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                #{task.id}
              </span>
              <span className={`flex-1 truncate text-xs ${config.textClass}`}>
                {task.subject}
              </span>
              <span className={`shrink-0 rounded border px-1 py-px text-[10px] ${config.badgeClass}`}>
                {task.status.replace('_', ' ')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
