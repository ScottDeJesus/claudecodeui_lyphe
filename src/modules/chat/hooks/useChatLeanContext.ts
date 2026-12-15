import { useCallback, useState } from 'react';

import { useLeanContextNewChatPreference } from '@/shared/hooks/useLeanContextNewChatPreference';
import type { LLMProvider } from '@/shared/types';

/** The local row's model value (the server's QWEN_COLAB_MODEL_VALUE): the one model Lean context serves. */
const LEAN_CONTEXT_MODEL = 'qwen-colab';

export type ChatLeanContext = {
  /** The chat's Lean flag, as the chip shows it and the next send carries it. */
  leanContext: boolean;
  /** Flips the flag in the composer's state; the next send carries it and the chat's row records it. */
  toggleLeanContext: () => void;
  /** Whether the chat runs on the local row: the chip is drawn there and nowhere else. */
  leanContextAvailable: boolean;
  /**
   * Called with the id the composer minted for a new chat: the chat goes on reading the choice its first send carried,
   * whether or not its row has recorded it by the time the chat's selection is read back.
   */
  adoptNewChatLeanContext: (sessionId: string) => void;
};

/**
 * The composer's Lean context choice for the chat on screen.
 *
 * An open chat reads the flag its row records (`sessionLeanContext`, read back with the chat's model and effort); a flip
 * of the chip is held here, per chat, and the next send carries it. Before the chat exists the choice is the remembered
 * new-chat preference, the one the new-session switch writes, so the chip and the switch show one value. A new chat off
 * the local row starts with Lean off, whatever the preference says.
 */
export function useChatLeanContext(
  provider: LLMProvider,
  model: string,
  sessionId: string | null,
  sessionLeanContext: boolean,
): ChatLeanContext {
  const { enabled: newChatEnabled, setEnabled: setNewChatEnabled } = useLeanContextNewChatPreference();
  const [flippedBySession, setFlippedBySession] = useState<Readonly<Record<string, boolean>>>({});

  const leanContextAvailable = provider === 'claude' && model === LEAN_CONTEXT_MODEL;
  const newChatLeanContext = leanContextAvailable && newChatEnabled;
  const leanContext = sessionId === null
    ? newChatLeanContext
    : flippedBySession[sessionId] ?? sessionLeanContext;

  const toggleLeanContext = useCallback(() => {
    if (sessionId === null) {
      setNewChatEnabled(!leanContext);
      return;
    }
    setFlippedBySession((held) => ({ ...held, [sessionId]: !leanContext }));
  }, [leanContext, sessionId, setNewChatEnabled]);

  const adoptNewChatLeanContext = useCallback((mintedSessionId: string) => {
    setFlippedBySession((held) => ({ ...held, [mintedSessionId]: newChatLeanContext }));
  }, [newChatLeanContext]);

  return { leanContext, toggleLeanContext, leanContextAvailable, adoptNewChatLeanContext };
}
