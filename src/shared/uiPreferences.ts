import { readUserPreference } from '@/shared/userSettings';

/**
 * The boolean UI preferences and their reducer, kept separate from the provider
 * so the state transitions are unit-testable without rendering anything.
 *
 * The values are stored in `auth.db` through the preference store, so a toggle
 * made on one device is in effect on the next.
 */

/** Toggles the user controls from Quick Settings and the Settings dialog. */
export type UiPreferences = {
  showRawParameters: boolean;
  /**
   * Draws the work between replies — tool calls, commands, edits, task notices. Default OFF:
   * the reader sees the conversation, and a typing indicator stands in while work runs.
   * A row that needs the person (a question, a plan, a permission prompt) shows regardless.
   */
  showWork: boolean;
  /**
   * Draws the summary Claude writes after a compaction. Off leaves only the `/compact` command and
   * its "Compacted" line in the transcript; the summary stays in the session either way.
   */
  showCompactSummary: boolean;
  showThinking: boolean;
  sendByCtrlEnter: boolean;
  sidebarVisible: boolean;
  /**
   * Lets several project groups in the sidebar stay open at once and remembers which, in this browser,
   * across reloads. Default OFF: one group open at a time, as the sidebar has always behaved.
   */
  keepProjectsExpanded: boolean;
  voiceEnabled: boolean;
  /**
   * Keeps the Shell view off the views rail. Default ON, because the terminal is
   * the one tab most people never open — and hiding it only stops it being shown: a running
   * shell session is untouched, exactly as it is whenever another tab is active.
   */
  hideShellTab: boolean;
  /**
   * Keep the Files, Git and Browser views off the NAVIGATION — the desktop rail and the phone drawer — and
   * nowhere else. Default OFF, so nobody's navigation changes until they ask. Unlike `hideShellTab`, hiding is
   * only about the links: the view still opens from the command palette and from the app's own doors (a file
   * link in the chat, a commit row in the palette), and its pane renders as ever.
   */
  hideFilesTab: boolean;
  hideGitTab: boolean;
  hideBrowserTab: boolean;
  /**
   * Draws a chat's next steps beside it at a desk (the side column, under its core). Default ON, as they have always stood
   * there; the checklist button in the chat's head turns it. A phone opens them as a window instead and keeps no such state.
   */
  showChatFollowups: boolean;
  /**
   * Draws the navigation as a rail down the left edge of every page at a desk (`PlacesRail`) in place of the wheel's menu in each head's
   * corner. Default ON. The dial at the rail's head turns it off, an act under the wheel turns it on, and Settings has its switch. On a
   * phone, which has no width to give a rail, the menu's press brings the rail out as a drawer over the page instead of the wheel.
   */
  placesRail: boolean;
  /**
   * Writes each place's name beside its mark on the rail at a desk, in a wider column. Default off: the marks alone, named on hover.
   * The press at the rail's foot turns it on and off. A phone's drawer always writes the names.
   */
  placesRailNames: boolean;
  /**
   * Puts Kaylee Station away: Kaylee's core is not drawn on the sessions home or at the rail's foot, the rail has no button for
   * Kaylee's panel, and the station is not among the places (the palette's and the trail's). Default off. Its switch is in Settings,
   * Appearance. Nothing is switched off behind it: the companion still runs, and the station's address still opens the station.
   */
  hideKayleeStation: boolean;
};

export type UiPreferenceKey = keyof UiPreferences;

export type UiPreferencesAction =
  | { type: 'set'; key: UiPreferenceKey; value: unknown }
  | { type: 'set_many'; value?: Partial<Record<UiPreferenceKey, unknown>> };

const DEFAULTS: UiPreferences = {
  showRawParameters: false,
  showWork: false,
  showCompactSummary: true,
  showThinking: true,
  sendByCtrlEnter: false,
  sidebarVisible: true,
  keepProjectsExpanded: false,
  voiceEnabled: false,
  hideShellTab: true,
  hideFilesTab: false,
  hideGitTab: false,
  hideBrowserTab: false,
  showChatFollowups: true,
  placesRail: true,
  placesRailNames: false,
  hideKayleeStation: false,
};

const PREFERENCE_KEYS = Object.keys(DEFAULTS) as UiPreferenceKey[];
/** Prevents an unknown key from being written into the blob. */
const VALID_KEYS = new Set<UiPreferenceKey>(PREFERENCE_KEYS);

/** Values were historically stored as both real booleans and the strings. */
const parseBoolean = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    if (value === 'true') return true;
    if (value === 'false') return false;
  }

  return fallback;
};

/**
 * Reads the stored preferences, filling in a default for anything the user has
 * never toggled. Synchronous, because the sidebar's visibility and the composer's
 * send-key are needed on the very first render.
 */
export const readStoredUiPreferences = (): UiPreferences => {
  const stored = readUserPreference<Record<string, unknown>>('uiPreferences', {});

  return PREFERENCE_KEYS.reduce((acc, key) => {
    acc[key] = parseBoolean(stored[key], DEFAULTS[key]);
    return acc;
  }, { ...DEFAULTS });
};

export function uiPreferencesReducer(
  state: UiPreferences,
  action: UiPreferencesAction,
): UiPreferences {
  switch (action.type) {
    case 'set': {
      const { key, value } = action;
      if (!VALID_KEYS.has(key)) {
        return state;
      }

      const nextValue = parseBoolean(value, state[key]);
      // Returning the same object keeps consumers from re-rendering on a no-op.
      return state[key] === nextValue ? state : { ...state, [key]: nextValue };
    }
    case 'set_many': {
      const updates = action.value || {};
      let changed = false;
      const nextState = { ...state };

      for (const key of PREFERENCE_KEYS) {
        if (!(key in updates)) continue;

        const nextValue = parseBoolean(updates[key], state[key]);
        if (nextState[key] !== nextValue) {
          nextState[key] = nextValue;
          changed = true;
        }
      }

      return changed ? nextState : state;
    }
    default:
      return state;
  }
}
