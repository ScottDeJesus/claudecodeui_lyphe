// The shell shortcut strip's CTRL and ALT, held where both the strip and xterm's onData reach them.
//
// A phone keyboard has no Ctrl or Alt, so the strip offers them as one-shot latches: tap CTRL, then
// type `d`, and the shell receives Ctrl+D. The latch therefore cannot live in the strip's own state,
// because the typed `d` never passes through the strip; it arrives through xterm's onData. One latch
// per terminal is created by useShellRuntime, rendered by the strip, and consumed by onData.

export type ShellModifier = 'ctrl' | 'alt';

export type ShellModifierState = Readonly<Record<ShellModifier, boolean>>;

export type ShellModifierLatch = {
  /** The current state; the same object until it changes, as useSyncExternalStore requires. */
  read: () => ShellModifierState;
  toggle: (modifier: ShellModifier) => void;
  subscribe: (listener: () => void) => () => void;
  // Applies the lit modifiers to one typed key and releases them. Data longer than one character
  // (an escape sequence, a word committed by an IME, a paste) is not a key: it passes unchanged and
  // the modifiers stay lit for the key that follows.
  applyToKey: (data: string) => string;
};

const NO_MODIFIERS: ShellModifierState = { ctrl: false, alt: false };
const ESC = '\x1b';
const NUL = '\x00';
const DEL = '\x7f';
const CONTROL_MASK = 0x1f;
// '@' through '_' (A-Z among them) are the characters Ctrl maps onto C0 control codes 0-31.
const FIRST_CONTROL_BASE = 0x40;
const LAST_CONTROL_BASE = 0x5f;
// a-z fold like A-Z. Checked on the raw code, never after toUpperCase(), which maps ß, ſ, ı and ﬀ
// onto ASCII and would turn a German or Turkish letter into XOFF or Tab.
const LOWERCASE_A = 0x61;
const LOWERCASE_Z = 0x7a;

export function createShellModifierLatch(): ShellModifierLatch {
  let state = NO_MODIFIERS;
  const listeners = new Set<() => void>();

  const publish = (next: ShellModifierState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  return {
    read: () => state,
    toggle: (modifier) => publish({ ...state, [modifier]: !state[modifier] }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    applyToKey: (data) => {
      const isAnyLit = state.ctrl || state.alt;
      if (!isAnyLit || data.length !== 1) {
        return data;
      }

      const modified = applyModifiers(data, state);
      publish(NO_MODIFIERS);
      return modified;
    },
  };
}

/** What a terminal sends for `key` pressed with these modifiers: Ctrl folds to a control code, Alt prefixes ESC. */
export function applyModifiers(key: string, modifiers: ShellModifierState): string {
  const base = modifiers.ctrl ? toControlCharacter(key) : key;
  return modifiers.alt ? ESC + base : base;
}

function toControlCharacter(key: string): string {
  if (key === ' ') {
    return NUL;
  }
  if (key === '?') {
    return DEL;
  }

  const code = key.charCodeAt(0);
  const isControlBase = code >= FIRST_CONTROL_BASE && code <= LAST_CONTROL_BASE;
  const isLowercaseLetter = code >= LOWERCASE_A && code <= LOWERCASE_Z;
  if (!isControlBase && !isLowercaseLetter) {
    return key;
  }
  return String.fromCharCode(code & CONTROL_MASK);
}
