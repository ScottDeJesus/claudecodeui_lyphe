import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge, validators } from 'tailwind-merge';

import { CANVAS_REST_FRAME_MS, CORE_GAUGE_GAPS, PLACE_GROUPS, PLACE_GROUP_KEY, SCREEN_FRAME_PX } from '@/shared/constants';
import type { RoadmapFeatureWord, RoadmapPicture } from '@/shared/roadmap-types';
import { playSound } from '@/shared/sounds';
import type { AffectedAreasTrouble, ChatAttachment, DispatcherModelWord, PlaceGroupId, Project, ProjectSession, SlashCommand, SoundName } from '@/shared/types';

//----------------- DEPLOYMENT MODE ------------

/**
 * Indicates whether the app runs in Platform mode (hosted) or OSS mode (self-hosted).
 * Read it to hide or gate features that only exist in one of the two deployments.
 */
export const IS_PLATFORM = import.meta.env?.VITE_IS_PLATFORM === 'true';

// ---------------------------

//----------------- TAILWIND CLASS COMPOSITION ------------

/**
 * The merger `cn` runs. It is built through `extendTailwindMerge` — rather than importing
 * `twMerge` — so the rendered transcript's five named text sizes are known as FONT SIZES.
 *
 * tailwind-merge 3 reads an unknown `text-<name>` as a text COLOUR, so an unextended merger
 * answers `cn('text-md-body', 'text-foreground')` with the colour alone: the class list still
 * builds, the element just quietly stops following the reader's chat text size, and no type
 * error ever says so. The five names are the `--text-*` keys of `src/tailwind/names.css` — `md-body`,
 * `md-meta`, `md-code`, `md-stat` and `chat-tool`.
 *
 * The bare `outline` is the second place the merger needs telling. tailwind-merge 3 reads it as a WIDTH, and
 * Tailwind 4 writes it as the solid style with a 1px width; a site written `outline outline-2` wants both kept. Unextended,
 * the merger reads the pair as two widths and keeps the last, so the ring loses its style and is not drawn (measured on the
 * dispatcher's StatusFlow: its selected node lost `outline`). So bare `outline` is moved into the style group, beside
 * `outline-hidden` and `outline-dashed`; Tailwind 4 writes `.outline` before `.outline-2`, so the width still wins.
 */
const twMerge = extendTailwindMerge({
  override: {
    classGroups: {
      'outline-w': [{ outline: [validators.isNumber, validators.isArbitraryVariableLength, validators.isArbitraryLength] }],
    },
  },
  extend: {
    classGroups: {
      'font-size': [{ text: ['md-body', 'md-meta', 'md-code', 'md-stat', 'chat-tool'] }],
      'outline-style': ['outline'],
    },
  },
});

/**
 * Merges conditional class names and resolves conflicting Tailwind utilities so the
 * last-specified utility wins. Use it for every className built from props or state.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ---------------------------

// ---------------------------

//----------------- CLIPBOARD ------------

/**
 * Copies text with `document.execCommand`, the only path that works in browsers or
 * contexts where the async Clipboard API is unavailable. Private to `copyTextToClipboard`.
 *
 * The scratch textarea is made, focused and selected in `win`'s own document: `execCommand('copy')`
 * acts on the document that holds the selection, and a textarea appended to a document the reader
 * is not looking at copies nothing.
 */
function fallbackCopyToClipboard(text: string, win: Window): boolean {
  const doc = win.document;
  // A closed window keeps its `document` object but has no body to append to.
  if (!text || !doc?.body) {
    return false;
  }

  const textarea = doc.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';

  doc.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let copied = false;
  try {
    copied = doc.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    doc.body.removeChild(textarea);
  }

  return copied;
}

/**
 * Copies text to the clipboard, falling back to a hidden textarea when the Clipboard API
 * is blocked. Resolves to whether the copy succeeded so callers can show copied feedback.
 *
 * `win` is the window the press happened in. The clipboard answers to the FOCUSED document, which
 * for a control drawn in the chat's picture-in-picture window is that window's, not the opener's:
 * the chat's callers pass `useHostWindow()`, and every other caller keeps the default.
 */
export async function copyTextToClipboard(text: string, win: Window = window): Promise<boolean> {
  if (!text) {
    return false;
  }

  let copied = false;

  try {
    const clipboard = win.navigator?.clipboard;
    if (clipboard?.writeText) {
      // A CLOSED window answers `undefined` instead of a promise: the call returns, nothing is copied,
      // and awaiting it would report a copy that never happened (measured 2026-09-29).
      const written: Promise<void> | undefined = clipboard.writeText(text);
      if (written) {
        await written;
        copied = true;
      }
    }
  } catch {
    copied = false;
  }

  if (!copied) {
    copied = fallbackCopyToClipboard(text, win);
  }

  return copied;
}

// ---------------------------

//----------------- NOTIFICATION SOUND ------------

/** localStorage key holding the user's completion-sound preference. Private to the sound helpers. */
const NOTIFICATION_SOUND_ENABLED_STORAGE_KEY = 'notificationSoundEnabled';

/** The browser's AudioContext constructor, including the webkit-prefixed fallback; undefined outside a browser. */
const AudioContextConstructor =
  typeof window !== 'undefined'
    ? window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;

/** Lazily created and reused, because browsers cap how many AudioContexts a page may open. */
let audioContext: AudioContext | null = null;

/** Reports whether the user has left completion sounds on; defaults to on when unset. */
export const isNotificationSoundEnabled = (): boolean => {
  if (typeof localStorage === 'undefined') {
    return true;
  }

  return localStorage.getItem(NOTIFICATION_SOUND_ENABLED_STORAGE_KEY) !== 'false';
};

/** Persists the user's completion-sound preference; call it from settings toggles. */
export const setNotificationSoundEnabled = (enabled: boolean): void => {
  if (typeof localStorage === 'undefined') {
    return;
  }

  localStorage.setItem(NOTIFICATION_SOUND_ENABLED_STORAGE_KEY, String(enabled));
};

/** Returns the shared AudioContext, creating it on first use. Private to the sound helpers. */
const getAudioContext = (): AudioContext | null => {
  if (!AudioContextConstructor) {
    return null;
  }

  if (!audioContext) {
    audioContext = new AudioContextConstructor();
  }

  return audioContext;
};

/**
 * Plays a notification sound from the app's set (`shared/sounds`): by default `asking`, a question or a permission prompt waiting in
 * a chat; `planAsks` for a plan on the roadmap stopped on an ask; `finished` for a turn that ended. Honours the user's preference
 * unless `force` is set (settings previews pass `force` so the user can hear the sound while it is off).
 */
export const playNotificationSound = async ({ force = false, sound = 'asking' }: { force?: boolean; sound?: SoundName } = {}): Promise<void> => {
  if (!force && !isNotificationSoundEnabled()) {
    return;
  }

  const context = getAudioContext();
  if (!context) {
    return;
  }

  try {
    if (context.state === 'suspended') {
      await context.resume();
    }

    await playSound(context, sound);
  } catch (error) {
    // Browsers may block audio until the page receives a user gesture.
    console.warn('Unable to play notification sound:', error);
  }
};

/** Plays the sound for a finished assistant turn (`finished`); named for the chat call site it serves. */
export const playChatCompletionSound = ({ force = false } = {}): Promise<void> => playNotificationSound({ force, sound: 'finished' });

// ---------------------------

//----------------- DOCUMENT TITLE ------------

/** Browser tab title shown when no project or session is selected. Private to the title helpers. */
const DEFAULT_PAGE_TITLE = 'LypheCLI';

/**
 * Resolves the human-readable label for a session, accounting for Cursor sessions that
 * carry a `name` instead of the summary the other providers return.
 */
export const getSessionTitle = (session: ProjectSession): string => {
  if (session.__provider === 'cursor') {
    return (session.name as string) || 'Untitled Session';
  }

  return (session.summary as string) || 'New Session';
};

/**
 * Builds the browser tab title for the current selection: the session title when one is
 * open, otherwise the project name, otherwise the app name.
 */
export const getPageTitle = (
  selectedProject: Project | null,
  selectedSession: ProjectSession | null,
): string => {
  if (selectedSession) {
    return getSessionTitle(selectedSession);
  }

  const displayName = selectedProject?.displayName?.trim();
  return displayName ? `${displayName} - ${DEFAULT_PAGE_TITLE}` : DEFAULT_PAGE_TITLE;
};

// ---------------------------

//----------------- BROWSER DOWNLOADS ------------

/**
 * Hands a blob to the browser as a file to save. Use it wherever the app has already fetched
 * bytes through an authenticated route and wants them on the reader's disk — the file tree's
 * download action and the file manager's both do.
 *
 * The anchor has to be in the document for the click to count, and the object URL is revoked
 * right after: leaving it would hold the whole file in memory for the life of the tab. The name
 * goes to the anchor's `download` attribute as-is, so non-ASCII names survive.
 */
export function downloadBlobAsFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Not in this task: Firefox and Safari read the object URL after `click()` returns, and a
  // revoke that has already happened cancels the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---------------------------

//----------------- FORMATTING ------------

/** How many days back still reads as a phrase rather than a date. Private to `formatRelativeTime`. */
const RELATIVE_TIME_DAY_LIMIT = 30;

/**
 * Turns an ISO timestamp into the phrase a person reads: `4m ago`, `yesterday`, `2 days ago`,
 * and a plain locale date once it is older than a month. Use it for any "changed" or "last
 * activity" column.
 *
 * A missing or unparseable timestamp is `—`, never a fabricated time and never "now": the
 * file manager's listing shows this straight through, and a row whose `lstat` failed must not
 * claim to have been touched this second.
 */
export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }

  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) {
    return '—';
  }

  const seconds = Math.max(0, Math.floor((Date.now() - then.getTime()) / 1000));
  if (seconds < 60) {
    return 'just now';
  }

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(hours / 24);
  if (days === 1) {
    return 'yesterday';
  }
  if (days < RELATIVE_TIME_DAY_LIMIT) {
    return `${days} days ago`;
  }

  return then.toLocaleDateString();
}

/**
 * An ISO stamp (the roadmap's UTC one, or a local one with its offset) as the reader's own short
 * date — `Oct 3`, with the year once it is not this year's — or `null` for no stamp, or one that is
 * not a time. The roadmap's one spelling of a day, so a step phrase (`useStepPhrase`), the milestone
 * banner (`CelebrationLayer`), a feature's dates (`FeatureFacts`) and a reached milestone's panel
 * (`panel/MilestonePanel`) all name it alike, in the browser's own locale.
 *
 * A bare calendar date (`2026-09-11`, the affected-areas module's date of loss) is that day wherever the
 * reader is: `Date.parse` reads it as UTC midnight, which west of Greenwich is the evening before.
 */
export function formatShortDate(stamp: string | null | undefined): string | null {
  if (!stamp) return null;
  const calendarDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stamp);
  const milliseconds = calendarDay
    ? new Date(Number(calendarDay[1]), Number(calendarDay[2]) - 1, Number(calendarDay[3])).getTime()
    : Date.parse(stamp);
  if (Number.isNaN(milliseconds)) return null;
  const day = new Date(milliseconds);
  const thisYear = day.getFullYear() === new Date().getFullYear();
  return day.toLocaleDateString(undefined, thisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The size ladder, largest unit last. Private to `formatBytes`. */
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/**
 * Turns a byte count into the figure a person reads: `31.4 KB`, `248 KB`, `1.8 MB`. Use it
 * anywhere a file's size is shown.
 *
 * `null` is `—` and `0` is `0 B`, and the difference is the point: one means the app never
 * learned the size, the other means the file is genuinely empty. One decimal below 100 and
 * none above it, because `248.0 KB` says nothing `248 KB` does not.
 */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return '—';
  }

  const safe = Math.max(0, bytes);
  if (safe < 1024) {
    return `${Math.round(safe)} B`;
  }

  let value = safe;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const rounded = value >= 100 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, '');
  return `${rounded} ${BYTE_UNITS[unit]}`;
}

// ---------------------------

//----------------- THE ROADMAP PICTURE ------------

/**
 * Each picture's feature index, built on its first ask and shared by every reader after. A WeakMap, so
 * a picture the live bus has replaced takes its index with it. Private to `roadmapFeatureIndex`.
 */
const ROADMAP_FEATURE_INDEXES = new WeakMap<RoadmapPicture, Map<string, { title: string; word: RoadmapFeatureWord }>>();

/**
 * Every feature of a roadmap picture by name — on a roadmap or unplaced — with what a reader of another
 * feature's name needs: its title and its word. Used by `useStepPhrase` (the feature a `waiting` step
 * names) and `FeatureFacts` (each wait of `FeatureDialog`'s feature). A name the index lacks — a feature
 * under an epic no milestone holds is in neither `roadmaps` nor `unplaced` — is said as "another
 * feature", never as its slug.
 */
export function roadmapFeatureIndex(picture: RoadmapPicture): Map<string, { title: string; word: RoadmapFeatureWord }> {
  const known = ROADMAP_FEATURE_INDEXES.get(picture);
  if (known) return known;
  const index = new Map<string, { title: string; word: RoadmapFeatureWord }>();
  for (const roadmap of picture.roadmaps) {
    for (const milestone of roadmap.milestones) {
      for (const epic of milestone.epics) {
        for (const item of epic.features) index.set(item.name, { title: item.title, word: item.word });
      }
    }
  }
  for (const item of picture.unplaced.features) index.set(item.name, { title: item.title, word: item.word });
  ROADMAP_FEATURE_INDEXES.set(picture, index);
  return index;
}

// ---------------------------

//----------------- THE ROADMAP LANE'S TEXT FENCES ------------

/**
 * Every character Python's `str.splitlines()` breaks a line on, which is how the store counts "one line"
 * (`LINE_BREAK` in `roadmap-write.service.ts`). An `<input>` strips only LF and CR from what is pasted
 * into it, so the others reach a draft and the lane would refuse them. Private to `roadmapTextBreak`.
 */
const ROADMAP_LINE_BREAK = /[\n\r\v\f\u001c-\u001e\u0085\u2028\u2029]/;

/**
 * Which of the lane's fences a roadmap write's free text breaks, or null when it breaks none: `text` for
 * more than `max` code points (as the store counts them, not UTF-16 units) or a NUL, `line` for a
 * line break in a field that is one line. The answer is the field's own invalid state, so a text the
 * lane would refuse is never sent. Pass the TRIMMED text. Used by the roadmap dialogs: `ItemDialog`
 * (title, goal, project name) and `BlockDialog` (the reason).
 */
export function roadmapTextBreak(text: string, max: number, oneLine: boolean): 'line' | 'text' | null {
  const broken = [...text].length > max || text.includes('\0') || (oneLine && ROADMAP_LINE_BREAK.test(text));
  if (!broken) return null;
  return oneLine ? 'line' : 'text';
}

// ---------------------------

//----------------- THE DISPATCHER'S MODEL WORD ------------

/**
 * The model word a record RUNS ON: the stored word, or — for a record that names none (`null` / absent) — the
 * HOUSE switch's word (`deepseek` while the DeepSeek switch reads on, else `claude`), because that is how the
 * dispatcher itself reads it (`model.effective`). `house` is the switch's position as `useDeepSeekFlashSwitch`
 * last read it, `null` while that read has not landed — which reads as Claude, the off side. Used by the model
 * control's "follow the top" option to name the word it follows.
 */
export function effectiveModelWord(stored: DispatcherModelWord | null | undefined, house: boolean | null): DispatcherModelWord {
  return stored ?? (house === true ? 'deepseek' : 'claude');
}

// ---------------------------

//----------------- THE DISPATCHER'S SENTENCE ------------

/**
 * The first non-blank line of a dispatcher answer's `stdout`, `stderr` or `error`, trimmed — or `''`
 * for anything that is not text. Blank lines are stepped over rather than returned: a refusal that
 * began with a newline would otherwise raise an empty toast. Used by `useDispatcherVerbs` and
 * `useRoadmapWrites`, the two hooks that show the dispatcher's own sentence in a toast.
 */
export function firstLine(text: unknown): string {
  if (typeof text !== 'string') return '';
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return '';
}

// ---------------------------

//----------------- FILE PATHS ------------

/**
 * A path made absolute against a folder: an absolute path stays as it is, a relative one joins the
 * folder (its leading `./` and the folder's trailing slashes dropped), and with no folder there is
 * nothing to join to, so the path stays as it came. The Files view picks the root that holds an
 * ABSOLUTE path, so what is headed for it names its root first. Used by the project-workspace
 * module's open request (a path relative to the open project) and by the git panel (a changed-file
 * row, relative to its repository).
 */
export function absolutePathIn(folder: string | null | undefined, path: string): string {
  if (!folder || path.startsWith('/')) return path;
  return `${folder.replace(/\/+$/, '')}/${path.replace(/^\.\//, '')}`;
}

// ---------------------------

//----------------- KEYBOARD SHORTCUTS ------------

/**
 * Whether the page runs on an Apple platform, where the command key (⌘) is the shortcut modifier
 * and Ctrl is not. The one platform check the house makes for shortcuts; read it through
 * `modifierKeyLabel` and `formatShortcut` rather than testing `navigator.platform` again. False
 * where there is no `navigator` at all.
 */
export function isApplePlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

/** The modifier a shortcut is printed with on this platform: `⌘` on Apple hardware, `Ctrl` elsewhere. */
export function modifierKeyLabel(): '⌘' | 'Ctrl' {
  return isApplePlatform() ? '⌘' : 'Ctrl';
}

/**
 * A shortcut as a person reads it here: `⌘K` on a Mac, `Ctrl+K` elsewhere. Pass the key as it
 * should print (`'K'`, `'.'`); the modifier is this platform's.
 */
export function formatShortcut(key: string): string {
  return isApplePlatform() ? `⌘${key}` : `Ctrl+${key}`;
}

// ---------------------------

//----------------- DOM TESTS AND OBSERVERS THAT SURVIVE A WINDOW MOVE ------------

/**
 * Whether an event target is a DOM node, by asking the node instead of its constructor.
 *
 * Why not `target instanceof Node`: an element created while the chat lives in a picture-in-picture
 * window belongs to THAT window's realm, whose `Node` is not this page's — the test answers false for
 * a real node, and the handler behind it quietly does nothing. `nodeType` is a plain number every
 * node carries whichever window made it. Used by the kit's Tooltip.
 */
export function isNodeLike(target: EventTarget | null | undefined): target is Node {
  return target != null && typeof (target as Node).nodeType === 'number';
}

/**
 * Whether an event target is a DOM element, by its `nodeType` (1) rather than `instanceof Element`
 * — see `isNodeLike` for why a constructor test lies about an element drawn in another window.
 * Used by the kit's Lightbox to find the control a press began on.
 */
export function isElementLike(target: EventTarget | null | undefined): target is Element {
  return target != null && (target as Node).nodeType === 1;
}

/**
 * A ResizeObserver built by `hostWindow`'s own constructor, or null where that window has none.
 *
 * Why not `new ResizeObserver(...)`: an observer delivers on the frame lifecycle of the window whose
 * constructor built it, not of the window its target is drawn in. Measured in Chromium (2026-09-29):
 * six resizes of an element in a picture-in-picture window reached an observer built by the PiP's
 * constructor six times, and one built by the opener's constructor NOT ONCE until the opener happened
 * to draw frames of its own — and a hidden opener draws none, which is exactly when the reader is
 * looking at the floating window. Build it from `useHostWindow()` and put that window in the effect's
 * dependencies, so a move builds a new one. Used by the kit's Tabs and `useZoomPan`.
 */
export function resizeObserverIn(hostWindow: Window, callback: ResizeObserverCallback): ResizeObserver | null {
  const HostResizeObserver = (hostWindow as Window & typeof globalThis).ResizeObserver;
  return typeof HostResizeObserver === 'function' ? new HostResizeObserver(callback) : null;
}

// ---------------------------

//----------------- ZOOM GESTURE READING ------------

/** Exponential zoom rate per wheel-delta pixel: a 100px mouse-wheel notch is about 25%. */
const WHEEL_ZOOM_RATE = 0.0022;

/** A trackpad pinch arrives as `ctrl`+wheel with small deltas, so it needs a steeper rate. */
const PINCH_WHEEL_ZOOM_RATE = 0.01;

/**
 * The most a single `ctrl`+wheel event may zoom by, in delta pixels. A pinch sends many events of a
 * few pixels each, but a mouse-wheel notch with Ctrl held is one event of 100 or more — at the
 * pinch rate that is 2.7× per notch, two notches from the ceiling. Capped, it lands beside a plain notch.
 */
const PINCH_WHEEL_MAX_DELTA_PX = 25;

/** Firefox reports wheel deltas in lines; this converts them to the pixels the rates above expect. */
const LINE_DELTA_PX = 16;

/**
 * The factor one wheel event multiplies a zoom by: above 1 for a wheel rolled up (or a pinch spread),
 * below 1 for the other way. A plain wheel is `exp(−deltaY × 0.0022)`; a `ctrl`+wheel, which is what a
 * trackpad pinch arrives as, is read at the steeper pinch rate with its delta capped, so a mouse-wheel
 * notch held with Ctrl lands beside a plain one. Used by the kit's Lightbox (`useZoomPan`) and the
 * roadmap module's tree zoom (`useTreeZoom`), so both zoom by the same wheel.
 */
export function wheelZoomRatio(event: WheelEvent): number {
  const deltaPx = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_DELTA_PX : 1);
  const zoomPx = event.ctrlKey ? Math.min(PINCH_WHEEL_MAX_DELTA_PX, Math.max(-PINCH_WHEEL_MAX_DELTA_PX, deltaPx)) : deltaPx;
  return Math.exp(-zoomPx * (event.ctrlKey ? PINCH_WHEEL_ZOOM_RATE : WHEEL_ZOOM_RATE));
}

// ---------------------------
//----------------- SLASH COMMANDS ------------

/**
 * Whether the Claude engine itself runs a slash command: a skill, or an entry of the engine's own
 * command list. Such an entry is inserted into the composer when picked and goes to the wire as typed
 * text — it is never sent to `/api/commands/execute`, which only knows CloudCLI-native and custom
 * commands. Used by the chat module's `useSlashCommands` (menu pick) and `useChatComposerState`
 * (submit guard), so a command is picked and submitted by the same rule.
 */
export function isEngineHandledCommand(command: SlashCommand): boolean {
  return command.type === 'skill' || command.type === 'engine' || command.metadata?.type === 'skill';
}

// ---------------------------

//----------------- A CHAT ATTACHMENT THAT IS A PICTURE ------------

/**
 * Whether a stored chat attachment is a picture: its MIME type says `image/…`, or its path (its name when it has no
 * path) ends in a picture's extension (gif, jpg, jpeg, png, svg, webp), whatever MIME type it carries otherwise. Used by
 * the chat module's `useChatComposerState`, which sends the pictures and the other files of one message apart, and by the
 * companion module's `CompanionAttachments`, which draws the files he attached to a typed line as the chat's pictures, then its
 * other files.
 */
export function isImageAttachment(attachment: ChatAttachment): boolean {
  if (attachment.mimeType?.startsWith('image/')) return true;
  return /\.(gif|jpe?g|png|svg|webp)$/i.test(attachment.path || attachment.name || '');
}

// ---------------------------

//----------------- A LANE READ THAT BROUGHT NO ANSWER ------------
// Pure: the hooks hand these what `fetch` gave or threw, and draw the trouble each returns.

/**
 * The trouble a non-2xx answer of a shadow-connector lane stands for (the Tours lane's and the Bulletins lane's: one
 * forwarder). The lane's own faults carry their status (`api.affectedAreas`'s note): 502 is an answer that was not JSON,
 * 503 is either the missing secret or a shadow-connector that did not answer, told apart by the lane's sentence (it
 * names the secret; the other never does). A 404 is the tour, pano, bulletin or page gone; anything else (a 422, a 500)
 * is a refusal the screen can only call a failed read.
 *
 * Used by `useLaneRead`, by the affected-areas module's `usePano` and `useTourReader`, and by its `answerOfWrite`.
 */
export async function troubleOfResponse(response: Response): Promise<AffectedAreasTrouble> {
  if (response.status === 404) return 'gone';
  if (response.status === 502) return 'unreadable';
  if (response.status === 503) {
    const body: unknown = await response.json().catch(() => null);
    const sentence = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : null;
    return typeof sentence === 'string' && sentence.includes('secret') ? 'no_secret' : 'unreachable';
  }
  return 'failed';
}

/**
 * The trouble a thrown `fetch` or `.json()` stands for: a body that would not parse is an answer CloudCLI cannot
 * read; everything else (no connection, the client's own deadline) is no answer in time. Used where
 * `troubleOfResponse` is.
 */
export function troubleOfFailure(failure: unknown): AffectedAreasTrouble {
  return failure instanceof SyntaxError ? 'unreadable' : 'unreachable';
}

// ---------------------------

//----------------- A RANDOM ID THAT WORKS ON PLAIN HTTP ------------

/**
 * A fresh random id: 32 lowercase hex characters (128 bits) from `crypto.getRandomValues`.
 *
 * Not `crypto.randomUUID`: the app is reached over plain HTTP on a tailnet address, which is not a secure
 * context, and `randomUUID` does not exist there. Used wherever the page names something itself — this page's
 * companion client id, a queued chat message, and the idempotency key of a note's first save.
 */
export function randomHexId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// ---------------------------

//----------------- THE COMPANION'S NAME FOR THIS PAGE ------------

/** The sessionStorage key one tab keeps its companion client id under. */
const COMPANION_CLIENT_STORAGE_KEY = 'companion-client-id';

/** The id held in memory when sessionStorage is unavailable (a locked-down browser), so a page still keeps one name for its life. */
let companionClientIdInMemory: string | null = null;

/**
 * The name Kaylee knows THIS page by: minted on first use and kept in the tab's sessionStorage, so a reload keeps it and a
 * second tab gets its own. It rides every companion call as `x-companion-client`, and the page that last typed to her or
 * opened her panel holds the floor — the one page a `companion_open` frame is addressed to.
 *
 * Minted by `randomHexId`. Used by `api.companion` (the header) and the companion module's provider (to tell which page a
 * frame is for).
 */
export function companionClientId(): string {
  try {
    const stored = window.sessionStorage.getItem(COMPANION_CLIENT_STORAGE_KEY);
    if (stored) return stored;
  } catch {
    // sessionStorage refused the read; the in-memory id below stands in for the page's life.
  }
  if (companionClientIdInMemory === null) {
    companionClientIdInMemory = randomHexId();
    try {
      window.sessionStorage.setItem(COMPANION_CLIENT_STORAGE_KEY, companionClientIdInMemory);
    } catch {
      // Kept in memory only: a reload will be a new page to her, which is the honest answer when the tab cannot remember.
    }
  }
  return companionClientIdInMemory;
}

// ---------------------------

//----------------- A RECORDED CLIP'S FILE NAME ------------

/**
 * The name a recorded clip is uploaded under, by its MIME type: `recording.m4a` for mp4 audio, `recording.ogg` for ogg,
 * `recording.wav` for wav (the clip her ears cut after hearing her name), `recording.webm` otherwise (what the mic's recorder
 * makes on Chromium and Firefox). The server types the clip by this extension, so every upload of the mic names it the same
 * way. Used by `useVoiceInput` (the chat's mic) and `api.companion.press` (the talk button's clip and a name press's).
 */
export function recordingFileName(mimeType: string): string {
  const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm';
  return `recording.${extension}`;
}

// ---------------------------

//----------------- A DOCK'S MEASURED RECT ------------

/**
 * The rect a floating button may dock to, or null — the two rules a measured rect has to pass before it is believed.
 *
 * A NON-ZERO RECT IS NOT ENOUGH. The sidebar's mobile drawer is hidden with `invisible opacity-0`, and
 * `visibility: hidden` KEEPS the layout box: `getBoundingClientRect()` answers the dock's full size from a point a
 * drawer's width off the left edge, roughly 85vw away. A record reading `docked: true` against that rect paints the
 * button off-screen — and the button is the reader's only way out of a pane. So the rect must also INTERSECT THE
 * VIEWPORT. Null in, null out, and null is a real answer rather than an error: it means the button has nowhere to dock
 * and the kit floats it at its clamped resting corner instead of at a remembered ghost.
 *
 * Used by the app-switcher module's provider (`registerDock`) and the companion module's (`registerDock`): each dock
 * hands over what `getBoundingClientRect()` said about its box in the sidebar's views rail.
 */
export function dockableRect(rect: DOMRect | null): DOMRect | null {
  if (rect === null || rect.width === 0 || rect.height === 0) return null;
  const intersectsViewport =
    rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
  return intersectsViewport ? rect : null;
}

/**
 * Whether two rects are the same place. A dock re-measures on every resize, so an unchanged measurement has to leave the
 * state object it found: a fresh `DOMRect` with the same numbers would re-render the provider, and a re-render that moved
 * the button would ask for another measurement. Used by the same two providers, beside `dockableRect`.
 */
export function sameRect(a: DOMRect | null, b: DOMRect | null): boolean {
  if (a === null || b === null) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

// ---------------------------

//----------------- A FRAME THE BROWSER WILL NOT DRAW ------------

/**
 * Whether a browser blocks `address` as mixed content when a page opened at `pageProtocol` frames it: a plain-`http:` address
 * inside an `https:` page. The browser blocks it silently, so the frame is a blank rectangle with nothing for the page to
 * read, and the only honest answer is to know it BEFORE the frame is rendered and say so instead.
 *
 * The scheme is read by PARSING the address, never by matching a prefix (case and leading whitespace defeat a prefix test).
 * An address that does not parse answers false: it is a malformed address rather than a blocked one, and the frame's own
 * load shows that. A LOOPBACK host answers false too: a browser treats `localhost`, `*.localhost`, `127.0.0.0/8` and `::1`
 * as potentially trustworthy, so it draws that frame from an https page and a card would be wrong about it. Pass
 * `window.location.protocol` as `pageProtocol`; it is an argument so the rule can be run under `tsx`.
 *
 * Used by the widgets module's `EmbedUrlFrame` (the transcript's embed card and the Embed gutter widget) and the
 * app-switcher module's `AppPane`: each swaps its iframe for a card with a link out when this is true.
 */
export function isBlockedAsMixedContent(address: string, pageProtocol: string): boolean {
  if (pageProtocol !== 'https:') return false;
  try {
    const { protocol, hostname } = new URL(address);
    if (protocol !== 'http:') return false;
    const isLoopback = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
    return !isLoopback;
  } catch {
    return false;
  }
}

// ---------------------------

//----------------- A UNIFIED DIFF'S LINES ------------

/**
 * Which kind of diff line this is: `meta`, `hunk`, `add`, `remove` or `context`. `+++`/`---` are tested first, or a header
 * reads as a change. Read by `DiffLines` (the kit's drawing of a diff) and by the chat's `DiffBlock`, whose header counts the
 * added and removed lines.
 */
export function splitDiffLine(line: string): 'add' | 'remove' | 'hunk' | 'meta' | 'context' {
  if (line.startsWith('+++') || line.startsWith('---')) return 'meta';
  if (line.startsWith('diff ') || line.startsWith('index ')) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'remove';
  return 'context';
}

// ---------------------------

//----------------- A LONE CORE'S GAUGES, BY THE BODY'S SIZE ------------

/**
 * How much heavier and further out a lone core's two gauges are drawn for a body of `bodyRadius` px: 1 round the small core beside
 * the line (a body of about 20 px), rising to 2 round the large core a desk keeps apart from it, so the rings are as easy to read
 * there as the body is. Read by the instrument (`companion/utils/astrolabeInstrument`), for the rings' weight, and through
 * `coreGaugeRadius` for where they run.
 */
export function coreGaugeScale(bodyRadius: number): number {
  return Math.min(2, Math.max(1, bodyRadius / 20));
}

/**
 * The radius the lone core's gauge `index` orbits at (0 the context, 1 the account's week), in px, for a body of `bodyRadius` px:
 * `CORE_GAUGE_GAPS` outside the body, and up to half as far again for a larger body, so each ring keeps a band of its own to press. Read by the instrument, which draws the ring there,
 * and by the chat's core (`chat/composer/ChatCore`), which puts the account's press at the outer one.
 */
export function coreGaugeRadius(bodyRadius: number, index: 0 | 1): number {
  return bodyRadius + CORE_GAUGE_GAPS[index] * (1 + 0.5 * (coreGaugeScale(bodyRadius) - 1));
}

/**
 * The colour a lone core's context ring takes for how full its context is (`filled`, 0 to 1): quiet, then the warn ink from 80% (nearly
 * full), then red from 95% (the next turn may not fit, or the companion is about to start fresh). One rule for every core that wears a
 * context, read by the chat's core (`chat/composer/ChatCore`) and the companion's (`companion/CompanionCore`).
 */
export function coreContextTone(filled: number): 'quiet' | 'warn' | 'danger' {
  return filled >= 0.95 ? 'danger' : filled >= 0.8 ? 'warn' : 'quiet';
}

// ---------------------------

//----------------- THE FRAME OF A PAGE ------------

/**
 * Where the page's frame starts in a window `width` px wide (`SCREEN_FRAME`, at most `SCREEN_FRAME_PX` wide in the middle of the window):
 * 0 until the window is wider than the frame, then half of what the frame leaves. A piece placed in the page's own pixels is moved this
 * far to keep its place in the frame: the sessions home's roadmap circle. Read by project-workspace's `WorkspaceHome`, which draws the
 * circle there, and the station's `StationShell`, whose roadmap stack arrives from that circle.
 */
export function frameStartIn(width: number): number {
  return Math.max(0, Math.round((width - SCREEN_FRAME_PX) / 2));
}

// ---------------------------

//----------------- OUTSIDE PRESS: WHAT A POP-OUT'S CLOSE ON A PRESS OUTSIDE IT SPARES ------------

/**
 * The mark of a region whose press leaves up a pop-out opened from outside it: the floating chat's panel and button (so the
 * reader types while reading a card), and a row or a core that turns an `Opening` to another thing without folding it first.
 * Put on an element as `data-ast-keeps-opening=""`, or with a name when one region is drawn in several pieces (the floating chat's
 * panel and button share `FLOATING_CHAT_REGION`): every element carrying the same name is one region. Every outside-press close
 * asks `shouldOutsidePressClose`.
 */
const KEEPS_OPENING_SELECTOR = '[data-ast-keeps-opening]';

/** Presses React delivered through a keeps-opening region's tree, keyed by the native event, with the region they belong to. */
const pressesClaimedByRegion = new WeakMap<Event, Element>();

/** The node a press landed on, read without `instanceof`, which fails for a node of another window (the picture-in-picture chat). */
function pressedNode(event: Event): Node | null {
  const target = event.target as Node | null;
  return target !== null && typeof target.nodeType === 'number' ? target : null;
}

/** The nearest keeps-opening region holding a node, or null when it stands in none. */
function keepsOpeningRegionOf(node: Node): Element | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return element?.closest(KEEPS_OPENING_SELECTOR) ?? null;
}

/**
 * Claims a press for the keeps-opening region `anchor` stands in, when it stands in one. Called from a React capture handler
 * high in a tree that portals layers out of its region (the floating chat's menus land on `body`): React delivers a press on
 * such a layer through the tree, so the claim makes it a press in the region although the DOM puts it elsewhere. Call it for
 * `pointerdown` and `mousedown` both, since the closes listen to either.
 */
export function claimPressForKeepsOpeningRegion(event: Event, anchor: Element): void {
  if (pressesClaimedByRegion.has(event)) return;
  const region = keepsOpeningRegionOf(anchor);
  if (region !== null) pressesClaimedByRegion.set(event, region);
}

/**
 * Whether a press should close a pop-out whose own parts (its opener, its panel, anything it drew) are `ownParts`. Every
 * outside-press close in the kit and the modules asks it. A press on one of its parts never closes it. A press in a
 * keeps-opening region closes it only when the region holds one of its parts: a pop-out opened from inside the floating chat
 * still closes on a press elsewhere in the chat, and one opened outside the chat stays up while the reader types in it.
 */
export function shouldOutsidePressClose(event: Event, ownParts: ReadonlyArray<Node | null | undefined>): boolean {
  const target = pressedNode(event);
  if (target === null) return true;
  const parts = ownParts.filter((part): part is Node => part !== null && part !== undefined);
  if (parts.some((part) => part.contains(target))) return false;
  const region = pressesClaimedByRegion.get(event) ?? keepsOpeningRegionOf(target);
  if (region === null) return true;
  return keepsOpeningRegionMembers(region).some((member) => parts.some((part) => member.contains(part)));
}

/** Every element of the region an element marks: all that share its non-empty mark name, else the element alone. */
function keepsOpeningRegionMembers(region: Element): Element[] {
  const name = region.getAttribute('data-ast-keeps-opening');
  if (!name) return [region];
  return Array.from(region.ownerDocument.querySelectorAll(`[data-ast-keeps-opening="${CSS.escape(name)}"]`));
}

// ---------------------------

//----------------- A CANVAS LOOP AT REST ------------

/** How long a paced canvas loop keeps drawing every display frame after its painter was last told anything, in ms: a turn, a flick, a stand or a fold has settled inside it. */
const PAINT_AWAKE_MS = 2500;

/** A canvas loop's pace (`paceCanvasPainter`): `next` asks for the loop's next frame, `cancel` stops it for good. */
export type CanvasPace = { next: () => void; cancel: () => void };

/**
 * Paces a canvas painter's frame loop so the page can rest. Every method of `painter` but `frame` and the read-only `queries` (asked
 * every frame, they tell it nothing) is wrapped in place to wake the pace: a press, a drag, a wheel, a key, new data, a resize, the
 * theme. Awake, `next` asks for the next display frame. Told nothing for `PAINT_AWAKE_MS`, it asks a timer for one
 * `CANVAS_REST_FRAME_MS` on, so a loop at rest requests no frame in between: a loop that asks for every frame, even one it then
 * leaves undrawn, makes the browser run its whole frame for the page at every vsync (measured 2026-11-26 on a phone profile: such
 * loops held the home 73% busy unthrottled, against 17% without them). A wake while the timer waits asks for a frame at once.
 * Used by the roadmap module's `RoadmapStack` and the kit's `Hoop`, whose painters animate without stopping (a crawl, a breath, a bead).
 */
export function paceCanvasPainter<P extends { frame: (now: number) => unknown }>(painter: P, queries: readonly (keyof P & string)[], loop: FrameRequestCallback): CanvasPace {
  let wokeAt = performance.now();
  let frame = 0;
  let timer: number | null = null;
  const methods = painter as unknown as Record<string, unknown>;
  for (const name of Object.keys(methods)) {
    const method = methods[name];
    if (name === 'frame' || (queries as readonly string[]).includes(name) || typeof method !== 'function') continue;
    methods[name] = (...args: unknown[]) => {
      wokeAt = performance.now();
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
        frame = requestAnimationFrame(loop);
      }
      return (method as (...given: unknown[]) => unknown)(...args);
    };
  }
  return {
    next() {
      if (performance.now() - wokeAt < PAINT_AWAKE_MS) {
        frame = requestAnimationFrame(loop);
        return;
      }
      timer = window.setTimeout(() => {
        timer = null;
        frame = requestAnimationFrame(loop);
      }, CANVAS_REST_FRAME_MS);
    },
    cancel() {
      cancelAnimationFrame(frame);
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
    },
  };
}

//----------------- THE GROUPED PLACES ------------

/**
 * The face of a grouped place kept on this device, its first where none is (or the kept one is no longer a face of it). Read by
 * project-workspace's `PlacesProvider`: where the group's mark on the navigation goes.
 */
export function rememberedGroupFace(group: PlaceGroupId): string {
  const faces = PLACE_GROUPS[group].faces;
  try {
    const kept = window.localStorage.getItem(PLACE_GROUP_KEY + group);
    return faces.find((face) => face.id === kept)?.id ?? faces[0].id;
  } catch {
    // A window with no storage opens on the group's first face.
    return faces[0].id;
  }
}
