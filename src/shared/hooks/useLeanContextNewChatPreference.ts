import { useCallback, useSyncExternalStore } from 'react';

import {
  readUserPreference,
  subscribeToUserPreferences,
  writeUserPreference,
} from '@/shared/userSettings';

export type LeanContextNewChatPreference = {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
};

/**
 * The Lean context choice a chat not yet started takes (user preference `leanContextNewChat`). The new-session
 * screen's switch and the composer's chip both read and write it until the chat exists, so the two show one value,
 * and the new chat's first send carries it as `leanContext`. Read through the preference store's one subscription,
 * so it follows a hydrate and another tab's write.
 */
export function useLeanContextNewChatPreference(): LeanContextNewChatPreference {
  const enabled = useSyncExternalStore(
    subscribeToUserPreferences,
    () => readUserPreference('leanContextNewChat', false),
  );
  const setEnabled = useCallback((next: boolean) => writeUserPreference('leanContextNewChat', next), []);

  return { enabled, setEnabled };
}
