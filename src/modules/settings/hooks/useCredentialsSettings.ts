import { useCallback, useEffect, useState } from 'react';

import { api, attemptWrite, errorMessage } from '@/shared/api';
import type { ApiKeyItem, CreatedApiKey, GithubCredentialItem } from '@/shared/types';
import { copyTextToClipboard } from '@/shared/utils';

type UseCredentialsSettingsArgs = {
  confirmDeleteApiKeyText: string;
  confirmDeleteGithubCredentialText: string;
};

/** What a press asked for. The section says it back in the person's words ("This key was not deleted."). */
export type CredentialAct = 'create' | 'turnOn' | 'turnOff' | 'delete';

/**
 * A write that did not land. `rowId` is the row whose press it was, `null` for the new-item form. `sentence` is the server's own
 * sentence for it, `null` when it sent none: no answer at all, or a refusal with no words.
 */
export type CredentialProblem = { rowId: string | null; act: CredentialAct; sentence: string | null };

/** Why a list could not be read: the server's own sentence, `null` when it sent none. An unread list is unknown, never empty. */
export type CredentialListUnreadable = { sentence: string | null };

/** One list as last asked: its items, or why it could not be read. */
type ListReading<T> = { items: T[]; unreadable: CredentialListUnreadable | null };

/** A create route's 2xx answer: `success` when it created, the new key when it is an API key, `error` when it did not. */
type CreateAnswer = { success?: boolean; error?: unknown; apiKey?: CreatedApiKey };

/**
 * One list's answer, judged. An error envelope (`{ error }` on a 401 or a 500) parses as JSON too, so a body is a list only when the
 * status is 2xx and `key` holds an array. Anything else is "could not be read", with the server's sentence when it wrote one.
 */
async function readList<T>(request: () => Promise<Response>, key: string): Promise<ListReading<T>> {
  try {
    const response = await request();
    const body: unknown = await response.json().catch(() => null);
    const envelope = (body !== null && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const items = envelope[key];
    if (response.ok && envelope.success !== false && Array.isArray(items)) return { items: items as T[], unreadable: null };
    return { items: [], unreadable: { sentence: errorMessage(envelope.error) ?? errorMessage(envelope.details) } };
  } catch {
    // No answer at all: this app's own network, so there is no server sentence to carry.
    return { items: [], unreadable: { sentence: null } };
  }
}

/**
 * A create's 2xx answer, judged past its status: both create routes answer `{ success }`, and a body without it created nothing.
 * Resolves to the body, or to the sentence the body carried for not creating (`null` when it carried none).
 */
async function createdAnswer(response: Response): Promise<{ created: CreateAnswer } | { sentence: string | null }> {
  const body = await response.json().catch(() => null) as CreateAnswer | null;
  if (body !== null && typeof body === 'object' && body.success === true) return { created: body };
  return { sentence: errorMessage(body?.error) };
}

/** Both lists, read together and handed to `apply`; outside the hook so the mount effect sets no state itself. */
async function loadLists(apply: (keys: ListReading<ApiKeyItem>, tokens: ListReading<GithubCredentialItem>) => void): Promise<void> {
  const [keys, tokens] = await Promise.all([
    readList<ApiKeyItem>(() => api.settings.apiKeys(), 'apiKeys'),
    readList<GithubCredentialItem>(() => api.settings.credentials('github_token'), 'credentials'),
  ]);
  apply(keys, tokens);
}

/**
 * The one reader and writer of the API & Tokens tab: the account's CloudCLI API keys and its stored GitHub tokens. Used by
 * `CredentialsSettingsTab`, which composes it.
 *
 * NOTHING FAILS IN SILENCE. A list that could not be read is `unreadable`, with the server's sentence, and its section draws that in
 * place of its rows: never the empty state, which would say the account holds none. A create, toggle or delete that did not land is
 * its section's problem, drawn in the form or under the row the press was made on, until the next press in that section. Every write
 * goes through the shared `attemptWrite`, so a refusal, an unanswered request and a thrown fetch all end in words.
 *
 * THE LOADING LINE IS THE FIRST READ'S ONLY. A re-read after a write, and a retry, keep the tab drawn.
 */
export function useCredentialsSettings({
  confirmDeleteApiKeyText,
  confirmDeleteGithubCredentialText,
}: UseCredentialsSettingsArgs) {
  const [apiKeys, setApiKeys] = useState<ListReading<ApiKeyItem>>({ items: [], unreadable: null });
  const [githubCredentials, setGithubCredentials] = useState<ListReading<GithubCredentialItem>>({ items: [], unreadable: null });
  // True until the first read of both lists answers. After that the tab stays drawn through every re-read: the open form, the typing
  // in it and the scroll position are the person's, and a loading line in their place would throw them away.
  const [loading, setLoading] = useState(true);
  // True while a retry of an unreadable list is on the wire, so its button shows the press was taken.
  const [retrying, setRetrying] = useState(false);
  // Each section's last write that did not land, until the next press in that section.
  const [apiKeyProblem, setApiKeyProblem] = useState<CredentialProblem | null>(null);
  const [githubProblem, setGithubProblem] = useState<CredentialProblem | null>(null);

  const [showNewKeyForm, setShowNewKeyForm] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');

  const [showNewGithubForm, setShowNewGithubForm] = useState(false);
  const [newGithubName, setNewGithubName] = useState('');
  const [newGithubToken, setNewGithubToken] = useState('');
  const [newGithubDescription, setNewGithubDescription] = useState('');

  const [showToken, setShowToken] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<CreatedApiKey | null>(null);

  /** What an answer does to the tab: each list takes its reading, and the first answer takes the loading line down. */
  const applyLists = useCallback((keys: ListReading<ApiKeyItem>, tokens: ListReading<GithubCredentialItem>) => {
    setApiKeys(keys);
    setGithubCredentials(tokens);
    setLoading(false);
  }, []);

  const fetchData = useCallback(() => loadLists(applyLists), [applyLists]);

  /** Ask for both lists again: the way out of an unreadable one. */
  const retryLoad = useCallback(async () => {
    setRetrying(true);
    await fetchData();
    setRetrying(false);
  }, [fetchData]);

  /** A row's press, toggle or delete: the write, then the lists again when it landed, or the problem under that row when it did not. */
  const pressRow = useCallback(async (
    request: () => Promise<Response>,
    problem: Omit<CredentialProblem, 'sentence'>,
    setProblem: (next: CredentialProblem | null) => void,
  ) => {
    setProblem(null);
    const attempt = await attemptWrite(request);
    if (!attempt.landed) {
      setProblem({ ...problem, sentence: attempt.sentence });
      return;
    }
    await fetchData();
  }, [fetchData]);

  const createApiKey = useCallback(async () => {
    const name = newKeyName.trim();
    if (!name) return;

    setApiKeyProblem(null);
    const attempt = await attemptWrite(() => api.settings.createApiKey(name));
    const answer = attempt.landed ? await createdAnswer(attempt.response) : { sentence: attempt.sentence };
    if (!('created' in answer)) {
      // The form stays open with the name in it: the retry is the same press.
      setApiKeyProblem({ rowId: null, act: 'create', sentence: answer.sentence });
      return;
    }

    if (answer.created.apiKey) {
      setNewlyCreatedKey(answer.created.apiKey);
    }
    setNewKeyName('');
    setShowNewKeyForm(false);
    await fetchData();
  }, [fetchData, newKeyName]);

  const deleteApiKey = useCallback(async (keyId: string) => {
    if (!window.confirm(confirmDeleteApiKeyText)) return;

    await pressRow(() => api.settings.deleteApiKey(keyId), { rowId: keyId, act: 'delete' }, setApiKeyProblem);
  }, [confirmDeleteApiKeyText, pressRow]);

  const toggleApiKey = useCallback(async (keyId: string, isActive: boolean) => {
    await pressRow(
      () => api.settings.toggleApiKey(keyId, !isActive),
      { rowId: keyId, act: isActive ? 'turnOff' : 'turnOn' },
      setApiKeyProblem,
    );
  }, [pressRow]);

  const createGithubCredential = useCallback(async () => {
    if (!newGithubName.trim() || !newGithubToken.trim()) return;

    setGithubProblem(null);
    const attempt = await attemptWrite(() => api.settings.createCredential({
      credentialName: newGithubName.trim(),
      credentialType: 'github_token',
      credentialValue: newGithubToken,
      description: newGithubDescription.trim(),
    }));
    const answer = attempt.landed ? await createdAnswer(attempt.response) : { sentence: attempt.sentence };
    if (!('created' in answer)) {
      // The form stays open with what was typed: the retry is the same press.
      setGithubProblem({ rowId: null, act: 'create', sentence: answer.sentence });
      return;
    }

    setNewGithubName('');
    setNewGithubToken('');
    setNewGithubDescription('');
    setShowNewGithubForm(false);
    setShowToken((prev) => ({ ...prev, new: false }));
    await fetchData();
  }, [fetchData, newGithubDescription, newGithubName, newGithubToken]);

  const deleteGithubCredential = useCallback(async (credentialId: string) => {
    if (!window.confirm(confirmDeleteGithubCredentialText)) return;

    await pressRow(() => api.settings.deleteCredential(credentialId), { rowId: credentialId, act: 'delete' }, setGithubProblem);
  }, [confirmDeleteGithubCredentialText, pressRow]);

  const toggleGithubCredential = useCallback(async (credentialId: string, isActive: boolean) => {
    await pressRow(
      () => api.settings.toggleCredential(credentialId, !isActive),
      { rowId: credentialId, act: isActive ? 'turnOff' : 'turnOn' },
      setGithubProblem,
    );
  }, [pressRow]);

  const copyToClipboard = useCallback(async (text: string, id: string) => {
    try {
      await copyTextToClipboard(text);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);
    }
  }, []);

  const dismissNewlyCreatedKey = useCallback(() => {
    setNewlyCreatedKey(null);
  }, []);

  // Opening or closing a form takes down the refusal of that form's own press; a row's line stays under its row.
  const changeShowNewKeyForm = useCallback((value: boolean) => {
    setShowNewKeyForm(value);
    setApiKeyProblem((held) => (held !== null && held.rowId === null ? null : held));
  }, []);

  const changeShowNewGithubForm = useCallback((value: boolean) => {
    setShowNewGithubForm(value);
    setGithubProblem((held) => (held !== null && held.rowId === null ? null : held));
  }, []);

  const cancelNewApiKeyForm = useCallback(() => {
    changeShowNewKeyForm(false);
    setNewKeyName('');
  }, [changeShowNewKeyForm]);

  const cancelNewGithubForm = useCallback(() => {
    changeShowNewGithubForm(false);
    setNewGithubName('');
    setNewGithubToken('');
    setNewGithubDescription('');
    setShowToken((prev) => ({ ...prev, new: false }));
  }, [changeShowNewGithubForm]);

  const toggleNewGithubTokenVisibility = useCallback(() => {
    setShowToken((prev) => ({ ...prev, new: !prev.new }));
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  return {
    apiKeys: apiKeys.items,
    apiKeysUnreadable: apiKeys.unreadable,
    apiKeyProblem,
    githubCredentials: githubCredentials.items,
    githubCredentialsUnreadable: githubCredentials.unreadable,
    githubProblem,
    loading,
    retrying,
    retryLoad,
    showNewKeyForm,
    setShowNewKeyForm: changeShowNewKeyForm,
    newKeyName,
    setNewKeyName,
    showNewGithubForm,
    setShowNewGithubForm: changeShowNewGithubForm,
    newGithubName,
    setNewGithubName,
    newGithubToken,
    setNewGithubToken,
    newGithubDescription,
    setNewGithubDescription,
    showToken,
    copiedKey,
    newlyCreatedKey,
    createApiKey,
    deleteApiKey,
    toggleApiKey,
    createGithubCredential,
    deleteGithubCredential,
    toggleGithubCredential,
    copyToClipboard,
    dismissNewlyCreatedKey,
    cancelNewApiKeyForm,
    cancelNewGithubForm,
    toggleNewGithubTokenVisibility,
  };
}
