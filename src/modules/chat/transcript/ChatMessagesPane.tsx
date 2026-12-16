import '@/modules/chat/transcript/reading.css';

import { useTranslation } from 'react-i18next';
import { memo, useCallback, useEffect, useMemo } from 'react';
import type { CSSProperties, Dispatch, ReactElement, RefObject, SetStateAction } from 'react';

import { FINGER_CATCH } from '@/shared/ui/fingerCatch';
import { WorkFold } from '@/modules/chat/transcript/WorkFold';
import type { ChatMessage,
  Project,
  ProjectChoice,
  ProjectSession,
  LLMProvider,
  ProviderModelActions,
  ProviderModelsDefinition } from '@/shared/types';
import type { ReadToolPermissionState } from '@/modules/chat/hooks/useToolPermissionState';
import { getIntrinsicMessageKey } from '@/modules/chat/utils/messageKeys';
import { collectRunTerminalReplies, groupConsecutiveTools, isToolGroupItem } from '@/modules/chat/utils/toolGrouping';
import { isHiddenWork } from '@/modules/chat/utils/workVisibility';
import { parseToolPayload } from '@/modules/chat/utils/messageTransforms';
import { SessionPanelMark, panelShownIdOf } from '@/modules/session-panel';
import { useChatFontSize } from '@/shared/hooks/useChatFontSize';
import { useLazyRowObserver } from '@/modules/chat/hooks/useLazyRowObserver';
import { useModelLabelResolver } from '@/modules/chat/hooks/useModelLabelResolver';
import LazyMessageRow from '@/modules/chat/transcript/LazyMessageRow';
import MessageComponent from '@/modules/chat/transcript/MessageComponent';
import ProviderSelectionEmptyState from '@/modules/chat/transcript/ProviderSelectionEmptyState';
import ToolGroupContainer from '@/modules/chat/transcript/ToolGroupContainer';
import TypingIndicator from '@/modules/chat/transcript/TypingIndicator';
import LoadAllMessagesOverlay from '@/modules/chat/transcript/LoadAllMessagesOverlay';
import { type ChatExportSurface } from '@/modules/chat/transcript/ChatExportMenu';
import { TranscriptPicturesContext, useTranscriptPictures } from '@/modules/chat/transcript/transcriptPictures';

/**
 * How many of the newest rows mount with real content on the first commit,
 * before the lazy-row observer has had a chance to report what is actually
 * near the viewport. Covers a bit more than one screen of typical rows.
 */
const INITIAL_MOUNTED_TAIL_ROWS = 30;

type ChatMessagesPaneProps = {
  scrollContainerRef: RefObject<HTMLDivElement>;
  onWheel: () => void;
  onTouchMove: () => void;
  isLoadingSessionMessages: boolean;
  /** True while the viewed session has an active provider run in flight. */
  isProcessing?: boolean;
  /** True while ChatComposer's floating activity/stop tab is rendered above the input. */
  chatMessages: ChatMessage[];
  selectedSession: ProjectSession | null;
  currentSessionId: string | null;
  provider: LLMProvider;
  setProvider: (provider: LLMProvider) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  providerModels: Record<LLMProvider, string>;
  setProviderModel: (provider: LLMProvider, model: string) => void;
  providerModelCatalog: Partial<Record<LLMProvider, ProviderModelsDefinition>>;
  providerModelActions: ProviderModelActions;
  providerModelsLoading: boolean;
  /** The projects a new chat can start in, and how to switch to one. */
  projectChoices?: ProjectChoice[];
  onSelectProject?: (projectId: string) => void;
  tasksEnabled: boolean;
  isTaskMasterInstalled: boolean | null;
  onShowAllTasks?: (() => void) | null;
  setInput: Dispatch<SetStateAction<string>>;
  isLoadingMoreMessages: boolean;
  hasMoreMessages: boolean;
  totalMessages: number;
  sessionMessagesCount: number;
  visibleMessageCount: number;
  visibleMessages: ChatMessage[];
  loadEarlierMessages: () => void;
  /** Asked after every commit: loads older history while the rows drawn here do not fill the screen. */
  onUnderfilled?: () => void;
  /** A chat was just selected and is still loading or settling: hide it behind the loading wheel. */
  isOpeningSession?: boolean;
  loadAllMessages: () => void;
  allMessagesLoaded: boolean;
  isLoadingAllMessages: boolean;
  loadAllJustFinished: boolean;
  showLoadAllOverlay: boolean;
  createDiff: any;
  onFileOpen?: (filePath: string, diffInfo?: unknown) => void;
  onShowSettings?: () => void;
  onGrantToolPermission: (suggestion: { entry: string; toolName: string }) => { success: boolean };
  showRawParameters?: boolean;
  showThinking?: boolean;
  /**
   * Draws the work between replies (tool calls, results, task notices). Off hides it and
   * shows a typing indicator at the foot of the turn while the session is processing.
   */
  showWork?: boolean;
  /** Draws the summary written after a compaction; off leaves only the "Compacted" line. */
  showCompactSummary?: boolean;
  selectedProject: Project;
  /** Loads an already-sent message back into the composer; absent when the provider cannot re-run from a point. */
  onEditMessage?: (message: ChatMessage) => void;
  /** Branches the conversation into a new session ending at a message. */
  onForkFromMessage?: (message: ChatMessage) => void;
  /** Fetches the whole transcript for an export, which otherwise only sees the loaded page. */
  onLoadFullTranscript?: () => Promise<ChatMessage[]>;
  /** Asks whether a tool call is blocked on a person, or was allowed by one. */
  readToolPermissionState?: ReadToolPermissionState;
  /**
   * Receives what the export button needs so a surface outside this module (the mobile
   * workspace header) can draw it; `null` when there is nothing to export or this pane goes.
   */
  onExportSurface?: (surface: ChatExportSurface | null) => void;
};

/**
 * Keys for the rows inside a collapsed tool group. They only have to be unique
 * among that group's own rows (ToolGroupContainer disambiguates repeats), so
 * they do not depend on the pane's per-render key map — and being a module
 * function, the prop keeps its identity, which is what lets
 * memo(ToolGroupContainer) skip a group on a stream tick that did not touch it.
 */
const getGroupedMessageKey = (message: ChatMessage): string =>
  getIntrinsicMessageKey(message) ?? 'message-generated';

/**
 * Rendered by chat's ChatInterface as the scrolling transcript: the message
 * list and tool groups, the export menu, the provider empty state and the
 * load-all-history overlay.
 */
function ChatMessagesPane({
  scrollContainerRef,
  onWheel,
  onTouchMove,
  isLoadingSessionMessages,
  isProcessing = false,
  chatMessages,
  selectedSession,
  currentSessionId,
  provider,
  setProvider,
  textareaRef,
  providerModels,
  setProviderModel,
  providerModelCatalog,
  providerModelActions,
  providerModelsLoading,
  projectChoices,
  onSelectProject,
  tasksEnabled,
  isTaskMasterInstalled,
  onShowAllTasks,
  setInput,
  isLoadingMoreMessages,
  hasMoreMessages,
  totalMessages,
  sessionMessagesCount,
  visibleMessageCount,
  visibleMessages,
  loadEarlierMessages,
  onUnderfilled,
  isOpeningSession = false,
  loadAllMessages,
  allMessagesLoaded,
  isLoadingAllMessages,
  loadAllJustFinished,
  showLoadAllOverlay,
  createDiff,
  onEditMessage,
  onForkFromMessage,
  onLoadFullTranscript,
  onFileOpen,
  onShowSettings,
  onGrantToolPermission,
  showRawParameters,
  showThinking,
  showWork = false,
  showCompactSummary = true,
  selectedProject,
  readToolPermissionState,
  onExportSurface,
}: ChatMessagesPaneProps) {
  const { t } = useTranslation('chat');
  // The catalog this pane already holds, asked the one question the transcript
  // has: what does the person call this model id? Null for an id the catalog
  // does not carry, which is how the caption falls back to the provider's name
  // instead of printing an identifier.
  const resolveModelLabel = useModelLabelResolver(provider, providerModelCatalog);
  const lazyRows = useLazyRowObserver(scrollContainerRef);
  // The reader's own transcript size, published to every message body below as a variable.
  const { size: chatFontSize } = useChatFontSize();
  // "Show work" off drops the work before grouping, so a hidden run never leaves an
  // empty group row behind. Rows that need the person stay (see isHiddenWork). A compaction
  // summary is dropped the same way when its switch is off.
  const shownMessages = useMemo(
    () => visibleMessages.filter((message) => (
      (showCompactSummary || !message.isCompactSummary)
      && (showWork || !isHiddenWork(message, readToolPermissionState))
    )),
    [visibleMessages, showWork, showCompactSummary, readToolPermissionState],
  );
  const groupedVisibleMessages = useMemo(
    () => groupConsecutiveTools(shownMessages, Boolean(showThinking)),
    [shownMessages, showThinking],
  );
  // Where the session put a thing on its panel: the versions each turn showed, by the reader's message that opens the turn (null
  // for a turn with none before it in what is loaded). Read from the FULL message order, as the anchors below are: "Show work" off
  // drops the call's own row, and the mark is not work, it is where the thing on the panel came from.
  const panelMarks = useMemo(() => {
    const marks = new Map<ChatMessage | null, number[]>();
    let opener: ChatMessage | null = null;
    for (const message of chatMessages) {
      if (message.type === 'user') {
        opener = message;
      } else if (message.isToolUse && message.toolName === 'Bash') {
        const command = (parseToolPayload(message.toolInput) as { command?: unknown } | null)?.command;
        const printed = message.toolResult?.content;
        const id = typeof command === 'string' && typeof printed === 'string' ? panelShownIdOf(command, printed) : null;
        if (id !== null) marks.set(opener, [...(marks.get(opener) ?? []), id]);
      }
    }
    return marks;
  }, [chatMessages]);
  // Each row's turn anchor, which its file previews are scoped by (`shapes/previewScope.ts`): the last
  // tool call before it in its turn, else the turn's prompt. Read from the FULL message order, never
  // from the rows on screen — "Show work", the loaded window and a tool row leaving its waiting state
  // all change which row is displayed before a reply, and none of them changes the reply.
  const previewAnchors = useMemo(() => {
    const anchors = new Map<ChatMessage, string>();
    let prompt = '';
    let lastToolId = '';
    for (const message of chatMessages) {
      if (message.type === 'user') {
        prompt = String(message.content || '').trim();
        lastToolId = '';
      } else if (message.isToolUse && message.toolId) {
        lastToolId = message.toolId;
      }
      anchors.set(message, lastToolId || prompt);
    }
    return anchors;
  }, [chatMessages]);
  // The pictures this chat's own `Read` calls returned, by path: what an image the replies name outside the project is drawn from.
  const transcriptPictures = useTranscriptPictures(chatMessages, {
    projectRoot: selectedProject?.fullPath ?? null,
    complete: !hasMoreMessages || allMessagesLoaded,
  });
  // With the work hidden, this is what tells the reader the turn is still going.
  const showTypingIndicator = isProcessing && !showWork;

  // Re-measured after every commit of these rows: a page whose rows are mostly hidden
  // work can leave the screen nearly empty, with nothing to scroll up to load more.
  useEffect(() => {
    onUnderfilled?.();
  }, [onUnderfilled, groupedVisibleMessages, hasMoreMessages, isLoadingMoreMessages]);
  // The reply that closes each run carries the time it landed at its foot.
  const runTerminalReplies = useMemo(
    () => collectRunTerminalReplies(groupedVisibleMessages, isProcessing),
    [groupedVisibleMessages, isProcessing],
  );

  // Stable, deterministic keys for the messages rendered this pass.
  //
  // A server refresh can replace source records with equivalent new objects, so
  // object identity is not a durable React key across pagination or hydration.
  // Deriving keys from this render's ordered messages (intrinsic key,
  // disambiguated by occurrence index on collision) preserves existing DOM
  // nodes and component state when older history is prepended.
  const messageKeyMap = useMemo(() => {
    const keys = new WeakMap<ChatMessage, string>();
    const occurrences = new Map<string, number>();
    const assign = (message: ChatMessage) => {
      const intrinsicKey = getIntrinsicMessageKey(message) ?? 'message-generated';
      const seen = occurrences.get(intrinsicKey) ?? 0;
      occurrences.set(intrinsicKey, seen + 1);
      keys.set(message, seen === 0 ? intrinsicKey : `${intrinsicKey}__${seen}`);
    };
    for (const item of groupedVisibleMessages) {
      if (isToolGroupItem(item)) {
        item.messages.forEach(assign);
      } else {
        assign(item);
      }
    }
    return keys;
  }, [groupedVisibleMessages]);

  // Assembled here, where the messages are, and PUBLISHED for the two surfaces that draw it: the
  // composer from `md` up, and the workspace header below that. It used to float over the top-right
  // of the transcript, where it sat above the reading column and away from every other control.
  // `null` while there is nothing to export, which is what makes the button disappear at zero
  // messages.
  const exportSurface = useMemo<ChatExportSurface | null>(
    () => (chatMessages.length === 0 ? null : {
      messages: chatMessages,
      sessionTitle: selectedSession?.summary || selectedSession?.title,
      provider,
      selectedProject,
      createDiff,
      resolveModelLabel,
      onLoadFullTranscript,
    }),
    [chatMessages, selectedSession, provider, selectedProject, createDiff, resolveModelLabel, onLoadFullTranscript],
  );

  useEffect(() => {
    onExportSurface?.(exportSurface);
  }, [onExportSurface, exportSurface]);
  // Withdrawn on unmount, so a closed chat never leaves a button that would export its
  // transcript into whatever is open next.
  useEffect(() => () => onExportSurface?.(null), [onExportSurface]);

  const getMessageKey = useCallback(
    (message: ChatMessage) =>
      messageKeyMap.get(message) ?? getIntrinsicMessageKey(message) ?? 'message-generated',
    [messageKeyMap],
  );

  return (
    <TranscriptPicturesContext.Provider value={transcriptPictures}>
    {/* Positioned wrapper so the loading wheel sits over the transcript, not inside its
        scroller, and stays centred while the hidden rows settle to the bottom underneath. */}
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      ref={scrollContainerRef}
      onWheel={onWheel}
      onTouchMove={onTouchMove}
      className="chat-messages-pane relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden pt-3 sm:pt-4"
      // Published here, on the scroller, rather than on :root — the reader's size belongs to
      // the transcript, and every message body inside it reads the variable off this ancestor.
      style={{ '--chat-font-size': `${chatFontSize}px` } as CSSProperties}
    >
      {/* Laid out but invisible while the chat opens, so the settle loop measures real
          heights and pins the bottom before anything is seen; it then appears whole.
          The room under the last row (taller while the activity tab floats over it) is padding of
          THIS box, not of the scroller: the follow watches this box's size, and a change in the
          scroller's own padding would move the foot without resizing anything it could see. */}
      <div
        // `chat-talk`: in a column with room, the talk gives up a strip at its start for the chat's core and starts where the line
        // starts (`composer/chatLine.css`).
        className={`chat-talk mx-auto w-full max-w-[var(--chat-measure,54.25rem)] space-y-3 px-4 pb-3 sm:space-y-4 sm:pb-4 ${
          isOpeningSession ? 'pointer-events-none opacity-0' : 'opacity-100 transition-opacity duration-150'
        }`}
        aria-busy={isOpeningSession || undefined}
      >
      {(isLoadingSessionMessages || isProcessing) && chatMessages.length === 0 ? (
        <div className="mt-8 text-center text-muted-foreground">
          <div className="flex items-center justify-center space-x-2">
            <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-muted-foreground" />
            <p>{t('session.loading.sessionMessages')}</p>
          </div>
        </div>
      ) : chatMessages.length === 0 ? (
        <ProviderSelectionEmptyState
          selectedSession={selectedSession}
          currentSessionId={currentSessionId}
          provider={provider}
          setProvider={setProvider}
          textareaRef={textareaRef}
          providerModels={providerModels}
          setProviderModel={setProviderModel}
          providerModelCatalog={providerModelCatalog}
          providerModelActions={providerModelActions}
          providerModelsLoading={providerModelsLoading}
          selectedProjectId={selectedProject?.projectId ?? null}
          projectChoices={projectChoices}
          onSelectProject={onSelectProject}
          tasksEnabled={tasksEnabled}
          isTaskMasterInstalled={isTaskMasterInstalled}
          onShowAllTasks={onShowAllTasks}
          setInput={setInput}
        />
      ) : (
        <>
          {/* Loading indicator for older messages (hide when load-all is active) */}
          {isLoadingMoreMessages && !isLoadingAllMessages && !allMessagesLoaded && (
            <div className="py-3 text-center text-muted-foreground">
              <div className="flex items-center justify-center space-x-2">
                <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-muted-foreground" />
                <p className="text-sm">{t('session.loading.olderMessages')}</p>
              </div>
            </div>
          )}

          {/* Indicator showing there are more messages to load (hide when all loaded) */}
          {hasMoreMessages && !isLoadingMoreMessages && !allMessagesLoaded && (
            <div className="border-b border-border py-2 text-center text-sm text-muted-foreground">
              {totalMessages > 0 && (
                <span>
                  {t('session.messages.showingOf', { shown: sessionMessagesCount, total: totalMessages })}{' '}
                  <span className="text-xs">{t('session.messages.scrollToLoad')}</span>
                </span>
              )}
            </div>
          )}

          <LoadAllMessagesOverlay
            showLoadAllOverlay={showLoadAllOverlay}
            isLoadingAllMessages={isLoadingAllMessages}
            loadAllJustFinished={loadAllJustFinished}
            totalMessages={totalMessages}
            onLoadAllMessages={loadAllMessages}
          />

          {/* Legacy message count indicator (for non-paginated view) */}
          {!hasMoreMessages && chatMessages.length > visibleMessageCount && (
            <div className="border-b border-border py-2 text-center text-sm text-muted-foreground finger:leading-[2.75rem]">
              {t('session.messages.showingLast', { count: visibleMessageCount, total: chatMessages.length })} |
              <button className={`ml-1 text-accent-ink underline hover:no-underline finger:leading-5 ${FINGER_CATCH}`} onClick={loadEarlierMessages}>
                {t('session.messages.loadEarlier')}
              </button>
              {' | '}
              <button
                className={`text-accent-ink underline hover:no-underline finger:leading-5 ${FINGER_CATCH}`}
                onClick={loadAllMessages}
              >
                {t('session.messages.loadAll')}
              </button>
            </div>
          )}

          {(() => {
            let prevMessage: ChatMessage | null = null;
            const rowCount = groupedVisibleMessages.length;

            const rows = groupedVisibleMessages.map((item, index) => {
              // Rows near the tail mount their content on first commit so the
              // initial scroll-to-bottom measures real heights; older rows
              // start as placeholders and mount when scrolled toward.
              const initiallyNearViewport = index >= rowCount - INITIAL_MOUNTED_TAIL_ROWS;

              if (isToolGroupItem(item)) {
                const groupPrevMessage = prevMessage;
                prevMessage = item.messages[item.messages.length - 1] || prevMessage;

                return { isUser: false, work: item.messages, first: item.messages[0] as ChatMessage | undefined, node: (
                  <LazyMessageRow
                    key={`tool-group-${getMessageKey(item.messages[0])}`}
                    lazyRows={lazyRows}
                    timestamp={item.timestamp}
                    initiallyNearViewport={initiallyNearViewport}
                  >
                    <ToolGroupContainer
                      group={item}
                      prevMessage={groupPrevMessage}
                      createDiff={createDiff}
                      getMessageKey={getGroupedMessageKey}
                      onFileOpen={onFileOpen}
                      onShowSettings={onShowSettings}
                      onGrantToolPermission={onGrantToolPermission}
                      showRawParameters={showRawParameters}
                      showThinking={showThinking}
                      selectedProject={selectedProject}
                      provider={provider}
                      readToolPermissionState={readToolPermissionState}
                    />
                  </LazyMessageRow>
                ) };
              }

              const messagePrevMessage = prevMessage;
              prevMessage = item;

              // A row of the session's work, and the calls it holds: a tool call or its notice, as "Show work" names them, and a
              // thought (work with no call to count). A call that waits on the reader is not work to fold away: it stays in sight.
              const work = isHiddenWork(item, readToolPermissionState) ? (item.isToolUse ? [item] : []) : item.isThinking ? [] : null;

              return { isUser: item.type === 'user', work, first: item as ChatMessage | undefined, node: (
                <LazyMessageRow
                  key={getMessageKey(item)}
                  lazyRows={lazyRows}
                  timestamp={item.timestamp}
                  initiallyNearViewport={initiallyNearViewport}
                  pinned={Boolean(item.isToolUse && readToolPermissionState?.(item.toolName, item.toolInput) === 'waiting')}
                  yours={item.type === 'user'}
                >
                  <MessageComponent
                    message={item}
                    prevMessage={messagePrevMessage}
                    previewAnchor={previewAnchors.get(item) ?? ''}
                    isRunTerminal={runTerminalReplies.has(item)}
                    createDiff={createDiff}
                    onFileOpen={onFileOpen}
                    onShowSettings={onShowSettings}
                    onGrantToolPermission={onGrantToolPermission}
                    showRawParameters={showRawParameters}
                    showThinking={showThinking}
                    selectedProject={selectedProject}
                    provider={provider}
                    onEditMessage={onEditMessage}
                    onForkFromMessage={onForkFromMessage}
                    resolveModelLabel={resolveModelLabel}
                    readToolPermissionState={readToolPermissionState}
                  />
                </LazyMessageRow>
              ) };
            });

            // Everything between two of the operator's turns — replies, tool calls, commands,
            // notices — is one turn of Claude's, so it stands as one group (`data-chat-turn`), as
            // theirs sits in its bubble. The rows stay separate LazyMessageRows inside it, so lazy
            // mounting and timestamp anchors work exactly as before. It is not a card: a reply is
            // its model's mark and its words, on the page's own ground (`reading.css`).
            //
            // Inside a turn, each RUN OF WORK (the tool calls and thoughts between two things the session said) is gathered into
            // one `WorkFold`: the rows themselves while the turn runs, and one line that opens to them once it has ended. Only the
            // last turn can be running, and only while the session is.
            const turns: ReactElement[] = [];
            let turn: ReactElement[] = [];
            let run: { nodes: ReactElement[]; calls: ChatMessage[]; first: ChatMessage | undefined } | null = null;
            const closeRun = (finished: boolean) => {
              if (run === null) return;
              // A run that holds no call (a thought alone, or every call put away by "Show work") has nothing to count on a line:
              // its rows stand in the turn as they are.
              if (run.calls.length === 0) {
                turn.push(...run.nodes);
                run = null;
                return;
              }
              // A run that opens its turn wears the turn's mark: the row that would have worn it is inside the run.
              const model = run.first?.model ?? '';
              const opens = turn.length === 0 ? { model, name: (model && resolveModelLabel?.(model)) || model } : null;
              turn.push(
                <WorkFold key={`work-${run.nodes[0].key}`} calls={run.calls} createDiff={createDiff} finished={finished} opens={opens}>
                  {run.nodes}
                </WorkFold>
              );
              run = null;
            };
            // The reader's message that opened the turn being gathered, which the panel's marks are kept by.
            let opener: ChatMessage | null = null;
            const closeTurn = (finished: boolean) => {
              closeRun(finished);
              // The turn ends with a mark for each version it put on the panel; pressed, it goes to that version.
              for (const id of panelMarks.get(opener) ?? []) turn.push(<SessionPanelMark key={`panel-mark-${id}`} versionId={id} />);
              if (turn.length === 0) return;
              turns.push(
                <div key={`turn-${turn[0].key}`} data-chat-turn="" className="space-y-3 py-1 sm:space-y-4">
                  {turn}
                </div>
              );
              turn = [];
            };
            for (const row of rows) {
              if (row.isUser) {
                closeTurn(true);
                opener = row.first ?? null;
                turns.push(row.node);
              } else if (row.work !== null) {
                run ??= { nodes: [], calls: [], first: row.first };
                run.nodes.push(row.node);
                run.calls.push(...row.work);
              } else {
                // Something said: the work before it is a run that has ended, whatever the turn does next.
                closeRun(true);
                turn.push(row.node);
              }
            }
            // The indicator joins the open Claude turn, or opens one after the operator's bubble.
            if (showTypingIndicator) {
              closeRun(true);
              turn.push(<TypingIndicator key="typing-indicator" />);
            }
            closeTurn(!isProcessing);
            return turns;
          })()}
        </>
      )}
      </div>
    </div>
    {isOpeningSession && (
      // Fades in only after a short delay (CSS), so a quick switch never flashes it.
      <div
        data-chat-loading
        className="chat-loading-wheel pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="flex items-center gap-2 text-muted-foreground">
          <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-muted-foreground" />
          <p className="text-sm">{t('session.loading.sessionMessages')}</p>
        </div>
      </div>
    )}
    </div>
    </TranscriptPicturesContext.Provider>
  );
}

export default memo(ChatMessagesPane);
