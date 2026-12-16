import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownIcon } from 'lucide-react';
import { matchPath, useLocation } from 'react-router-dom';

import { useTasksSettings } from '@/modules/task-master';
import { coreDoingOf } from '@/modules/chat/utils/coreDoing';
import { useChatCorePlace } from '@/shared/context/ChatCorePlaceContext';
import { useWebSocket } from '@/shared/context/WebSocketContext';
import PermissionContext from '@/modules/chat/context/PermissionContext';
import type { TokenUsageSurface } from '@/modules/chat/composer/TokenUsageSummary';
import type { ChatExportSurface } from '@/modules/chat/transcript/ChatExportMenu';
import { api } from '@/shared/api';
import { LLM_PROVIDER_LABELS } from '@/shared/constants';
import type {
  ChatMessage,
  Project,
  ProjectChoice,
  ProjectSession,
  SessionEstablishedContext,
  SessionNavigationOptions,
  StreamFlushTimer,
} from '@/shared/types';
import { useChatProviderState } from '@/modules/chat/hooks/useChatProviderState';
import { useToolPermissionState } from '@/modules/chat/hooks/useToolPermissionState';
import { useScheduledMessages } from '@/modules/chat/composer/useScheduledMessages';
import { useChatSessionState } from '@/modules/chat/hooks/useChatSessionState';
import { useChatRealtimeHandlers } from '@/modules/chat/hooks/useChatRealtimeHandlers';
import { useChatComposerState } from '@/modules/chat/hooks/useChatComposerState';
import { useIsLookingAtSession, useSessionPresence } from '@/modules/chat/hooks/useSessionPresence';
import { useSessionStore } from '@/modules/chat/hooks/useSessionStore';
import { useCliSessionId } from '@/modules/chat/hooks/useCliSessionId';
import { useModelLabelResolver } from '@/modules/chat/hooks/useModelLabelResolver';
import { useSessionToolsets } from '@/modules/chat/hooks/useSessionToolsets';
import { clearStreamFlush } from '@/modules/chat/utils/streamFlushTimer';
import {
  useProcessingSessions,
  useSessionProtectionActions,
} from '@/shared/context/SessionProtectionContext';
import { useCliVersion } from '@/shared/hooks/useCliVersion';
import { useChatLeanContext } from '@/modules/chat/hooks/useChatLeanContext';
import { Banner, Button } from '@/shared/ui';
import ChatMessagesPane from '@/modules/chat/transcript/ChatMessagesPane';
import PinnedSubagents from '@/modules/chat/transcript/PinnedSubagents';
import ChatComposer from '@/modules/chat/composer/ChatComposer';
import CommandResultModal from '@/modules/chat/modals/CommandResultModal';

type ChatInterfaceProps = {
  isActive: boolean;
  selectedProject: Project | null;
  selectedSession: ProjectSession | null;
  ws: WebSocket | null;
  sendMessage: (message: unknown) => void;
  onFileOpen?: (filePath: string, diffInfo?: any) => void;
  onNavigateToSession?: (targetSessionId: string, options?: SessionNavigationOptions) => void;
  onSessionEstablished?: (sessionId: string, context: SessionEstablishedContext) => void;
  onShowSettings?: () => void;
  showRawParameters?: boolean;
  showThinking?: boolean;
  /** Draws tool calls and other work between replies; off shows a typing indicator instead. */
  showWork?: boolean;
  /** Draws the summary written after a compaction; off leaves only the "Compacted" line. */
  showCompactSummary?: boolean;
  /** The projects a new chat can start in, and how to switch to one — the new-chat screen's picker. */
  projectChoices?: ProjectChoice[];
  onSelectProject?: (projectId: string) => void;
  sendByCtrlEnter?: boolean;
  externalMessageUpdate?: number;
  newSessionTrigger?: number;
  onTaskClick?: (...args: unknown[]) => void;
  onShowAllTasks?: (() => void) | null;
  /** Receives the token count + its breakdown opener so a surface outside the chat (the mobile
      workspace header) can draw them; `null` again when this chat unmounts. */
  onTokenUsageSurface?: (surface: TokenUsageSurface | null) => void;
  /** The same arrangement for the export button, which rides the mobile header beside the count. */
  onChatExportSurface?: (surface: ChatExportSurface | null) => void;
};

/**
 * Used by the project-workspace module (via the chat barrel) to render a
 * project session's chat tab; it owns the session, provider, realtime and
 * composer state that ChatMessagesPane and ChatComposer render.
 */
function ChatInterface({
  isActive,
  selectedProject,
  selectedSession,
  ws,
  sendMessage,
  onFileOpen,
  onNavigateToSession,
  onSessionEstablished,
  onShowSettings,
  showRawParameters,
  showThinking,
  showWork = false,
  showCompactSummary = true,
  projectChoices,
  onSelectProject,
  sendByCtrlEnter,
  externalMessageUpdate,
  newSessionTrigger,
  onShowAllTasks,
  onTokenUsageSurface,
  onChatExportSurface,
}: ChatInterfaceProps) {
  const { tasksEnabled, isTaskMasterInstalled } = useTasksSettings();
  const { subscribe, isConnected } = useWebSocket();
  // The transcript assembles what an export needs; two surfaces draw the button from it. On a phone
  // that is the workspace header (published upward, as before); on a desktop it is the composer,
  // beside the model and the edit mode, which is why it is also kept here.
  const [exportSurface, setExportSurface] = useState<ChatExportSurface | null>(null);
  const handleExportSurface = useCallback((surface: ChatExportSurface | null) => {
    setExportSurface(surface);
    onChatExportSurface?.(surface);
  }, [onChatExportSurface]);
  useSessionPresence({ sessionId: isActive ? selectedSession?.id ?? null : null, sendMessage, isConnected });
  const isLooking = useIsLookingAtSession(isActive);
  const { t } = useTranslation('chat');
  // The chat the address names; the composer refuses to send until the session it is bound to is this one.
  const { pathname } = useLocation();
  const routeSessionId = matchPath('/session/:sessionId', pathname)?.params.sessionId ?? null;
  // Whether the page keeps the chat's core a place of its own (a desk's side column): the talk and the line then take back the strip.
  const coreApart = useChatCorePlace() !== null;
  const processingSessions = useProcessingSessions();
  const {
    markSessionProcessing: onSessionProcessing,
    markSessionIdle: onSessionIdle,
  } = useSessionProtectionActions();

  const sessionStore = useSessionStore();
  const streamTimerRef = useRef<StreamFlushTimer | null>(null);
  const accumulatedStreamRef = useRef('');
  // When each session's `chat.subscribe` was last sent; idle acks older than
  // a later local request are discarded as stale.
  const statusCheckSentAtRef = useRef(new Map<string, number>());
  // Highest live `seq` observed per session. Written by the realtime handler
  // on every sequenced frame, read whenever a `chat.subscribe` is sent so the
  // server replays only the events this client actually missed.
  const lastSeqRef = useRef(new Map<string, number>());

  const resetStreamingState = useCallback(() => {
    clearStreamFlush(streamTimerRef);
    accumulatedStreamRef.current = '';
  }, []);

  const {
    provider,
    setProvider,
    providerModels,
    setStoredProviderModel,
    currentProviderEffort,
    sessionLeanContext,
    currentProviderEffortOptions,
    currentProviderModel,
    currentProviderModelOptions,
    currentProviderModelLabelsById,
    permissionMode,
    pendingPermissionRequests,
    setPendingPermissionRequests,
    availablePermissionModes,
    selectPermissionMode,
    cyclePermissionMode,
    providerModelCatalog,
    providerModelsLoading,
    providerModelActions,
    selectProviderModel,
    selectProviderEffort,
    resolvePermissionModeForProvider,
    supportsMessageEditing,
    supportsSessionForking,
    supportsSteering,
  } = useChatProviderState({
    selectedSession,
    selectedProject,
  });

  const {
    chatMessages,
    agentMessages,
    soulLaunchIds,
    addMessage,
    armReplyAnchor,
    isProcessing,
    canAbortSession,
    currentSessionId,
    setCurrentSessionId,
    isLoadingSessionMessages,
    isLoadingMoreMessages,
    hasMoreMessages,
    totalMessages,
    isUserScrolledUp,
    setIsUserScrolledUp,
    tokenBudget,
    setTokenBudget,
    visibleMessageCount,
    visibleMessages,
    loadEarlierMessages,
    fillViewportWithHistory,
    isOpeningSession,
    loadAllMessages,
    loadFullTranscript,
    allMessagesLoaded,
    isLoadingAllMessages,
    loadAllJustFinished,
    showLoadAllOverlay,
    createDiff,
    scrollContainerRef,
    scrollToBottom,
    scrollToBottomAndReset,
    handleScroll,
    requestLatestMessages,
  } = useChatSessionState({
    isActive,
    isLooking,
    isConnected,
    selectedProject,
    selectedSession,
    ws,
    sendMessage,
    externalMessageUpdate,
    newSessionTrigger,
    processingSessions,
    onSessionIdle,
    resetStreamingState,
    statusCheckSentAtRef,
    lastSeqRef,
    sessionStore,
  });

  // The id the launcher stamps on every launch this chat makes — a chain's later stages included,
  // which print no receipt into any transcript. The strip anchors the lane's launches
  // by it (`readStampedLaunchIds`), so a new stage shows the moment the lane carries it.
  const cliSessionId = useCliSessionId(selectedSession?.id ?? null);

  // What a pinned agent or soul runs on, in the words the transcript's headers use. Held here, beside
  // the catalog, and handed to the strip.
  const resolveModelLabel = useModelLabelResolver(provider, providerModelCatalog);

  // The chat's Lean context choice: its row's flag, a flip the next send carries, or the new-chat preference before the
  // chat exists. A chat minted here keeps the choice its first send carried (adoptNewChatLeanContext, below).
  const { leanContext, toggleLeanContext, leanContextAvailable, adoptNewChatLeanContext } = useChatLeanContext(
    provider,
    currentProviderModel,
    currentSessionId ?? null,
    sessionLeanContext,
  );

  // Brand-new conversation: the composer allocated a stable session id via
  // the session gateway before the first send. Record it locally and put it
  // in the URL — this id never changes again, so there is no later handoff.
  const handleSessionEstablished = useCallback<NonNullable<ChatInterfaceProps['onSessionEstablished']>>((sessionId, context) => {
    adoptNewChatLeanContext(sessionId);
    setCurrentSessionId(sessionId);
    onSessionEstablished?.(sessionId, context);
    onNavigateToSession?.(sessionId);
  }, [adoptNewChatLeanContext, setCurrentSessionId, onSessionEstablished, onNavigateToSession]);

  const {
    input,
    setInput,
    textareaRef,
    inputHighlightRef,
    isTextareaExpanded,
    filteredCommands,
    frequentCommands,
    commandQuery,
    showCommandMenu,
    selectedCommandIndex,
    resetCommandMenuState,
    handleCommandSelect,
    handleToggleCommandMenu,
    showFileDropdown,
    filteredFiles,
    selectedFileIndex,
    renderInputWithMentions,
    selectFile,
    attachedFiles,
    setAttachedFiles,
    refused,
    getRootProps,
    getInputProps,
    isDragActive,
    openAttachmentPicker,
    handleSubmit,
    handleSendMenuChoice,
    queuedDraft,
    editQueuedDraft,
    deleteQueuedDraft,
    pendingSteers,
    handleSteerOutcome,
    handleVoiceTranscript,
    handleInputChange,
    handleKeyDown,
    handlePaste,
    handleTextareaClick,
    handleTextareaInput,
    syncInputOverlayScroll,
    handleClearInput,
    handleAbortSession,
    handlePermissionDecision,
    handleGrantToolPermission,
    handleInputFocusChange,
    commandModalPayload,
    closeCommandModal,
    showCostModal,
    compactConversation,
    editingAnchorId,
    beginEditMessage,
    cancelEditMessage,
    handleRestartOnInstalledCli,
    restartPending,
    restartingSessionId,
    restartedSessionId,
    refuseWhileRouteUnresolved,
  } = useChatComposerState({
    routeSessionId,
    selectedProject,
    selectedSession,
    currentSessionId,
    provider,
    permissionMode,
    cyclePermissionMode,
    currentProviderModel,
    currentProviderEffort,
    leanContext,
    isLoading: isProcessing,
    processingSessions,
    canAbortSession,
    tokenBudget,
    sendMessage,
    sendByCtrlEnter,
    supportsSteering,
    onSessionProcessing,
    onSessionEstablished: handleSessionEstablished,
    onFileOpen,
    onShowSettings,
    scrollToBottom,
    addMessage,
    armReplyAnchor,
    setIsUserScrolledUp,
    setPendingPermissionRequests,
    resolvePermissionModeForProvider,
  });

  // The mobile workspace header draws the token count while the composer hides its own copy
  // below `md`; it lives outside this module, so the count and its opener are handed up here
  // and withdrawn on unmount so a closed chat never leaves a stale number in the header.
  useEffect(() => {
    onTokenUsageSurface?.({ usage: tokenBudget, onShow: showCostModal });
  }, [onTokenUsageSurface, tokenBudget, showCostModal]);
  useEffect(() => () => onTokenUsageSurface?.(null), [onTokenUsageSurface]);

  // On WebSocket reconnect, request a bounded persisted-tail sync (deferred
  // while Chat is hidden), then re-subscribe — the
  // `chat_subscribed` ack restores or clears the activity indicator, replays
  // missed live events, and re-attaches a still-running stream to this socket.
  const handleWebSocketReconnect = useCallback(async () => {
    if (!selectedProject || !selectedSession) return;
    await requestLatestMessages(selectedSession.id, isActive);
    statusCheckSentAtRef.current.set(selectedSession.id, Date.now());
    sendMessage({
      type: 'chat.subscribe',
      sessions: [{
        sessionId: selectedSession.id,
        lastSeq: lastSeqRef.current.get(selectedSession.id) ?? 0,
      }],
    });
  }, [isActive, requestLatestMessages, selectedProject, selectedSession, sendMessage]);

  useChatRealtimeHandlers({
    isActive,
    subscribe,
    provider,
    selectedSession,
    currentSessionId,
    setTokenBudget,
    pendingPermissionRequests,
    setPendingPermissionRequests,
    streamTimerRef,
    accumulatedStreamRef,
    scrollContainerRef,
    lastSeqRef,
    statusCheckSentAtRef,
    onSessionProcessing,
    onSessionIdle,
    onWebSocketReconnect: handleWebSocketReconnect,
    requestLatestMessages,
    sessionStore,
    onSteerOutcome: handleSteerOutcome,
  });

  useEffect(() => {
    return () => {
      resetStreamingState();
    };
  }, [resetStreamingState]);

  /**
   * Branches the conversation into a new session that ends at this message,
   * then opens it. The session being viewed is left exactly as it was.
   */
  const handleForkFromMessage = useCallback(async (message: ChatMessage) => {
    const anchorId = message.transcriptAnchorId;
    const sourceSessionId = selectedSession?.id;
    if (!anchorId || !sourceSessionId) return;

    try {
      const response = await api.forkSession(sourceSessionId, { upToAnchorId: anchorId });
      const payload = await response.json();
      const forkedSessionId = payload?.data?.sessionId;
      if (!response.ok || typeof forkedSessionId !== 'string') {
        throw new Error(payload?.message || `HTTP ${response.status}`);
      }
      onNavigateToSession?.(forkedSessionId);
    } catch (error) {
      console.error('Error forking session:', error);
    }
  }, [onNavigateToSession, selectedSession?.id]);

  const { scheduledMessages, schedule: scheduleMessage, cancel: cancelScheduledMessage } =
    useScheduledMessages(currentSessionId || selectedSession?.id || null, subscribe);

  /**
   * Hands the composer's current text to the server to send later, and clears
   * the box as a send would — the message has left the composer either way.
   */
  const handleScheduleMessage = useCallback(async (scheduledFor: Date) => {
    const content = input.trim();
    if (!content) return;
    if (refuseWhileRouteUnresolved()) return;

    const scheduled = await scheduleMessage({
      content,
      scheduledFor,
      options: { model: currentProviderModel, effort: currentProviderEffort, permissionMode },
    });
    if (scheduled) {
      setInput('');
    }
  }, [currentProviderEffort, currentProviderModel, input, permissionMode, refuseWhileRouteUnresolved, scheduleMessage, setInput]);

  const permissionContextValue = useMemo(() => ({
    sessionId: currentSessionId ?? null,
    pendingPermissionRequests,
    handlePermissionDecision,
  }), [currentSessionId, pendingPermissionRequests, handlePermissionDecision]);

  // A composer pick becomes the default for new chats and, when a session is
  // open, is recorded against that session so reopening it restores this model.
  const handleSelectComposerModel = useCallback(async (model: string) => {
    try {
      await selectProviderModel(provider, model, currentSessionId || selectedSession?.id || null);
    } catch (error) {
      console.error('Error changing the active session model:', error);
    }
  }, [currentSessionId, provider, selectProviderModel, selectedSession?.id]);

  const handleSelectComposerEffort = useCallback(async (effort: string) => {
    try {
      await selectProviderEffort(provider, effort, currentSessionId || selectedSession?.id || null);
    } catch (error) {
      console.error('Error changing the active session reasoning effort:', error);
    }
  }, [currentSessionId, provider, selectProviderEffort, selectedSession?.id]);

  // What the chat is doing while its turn runs, read off the end of what is on screen: the form its core takes.
  const coreDoing = useMemo(() => coreDoingOf(visibleMessages), [visibleMessages]);

  const readToolPermissionState = useToolPermissionState(pendingPermissionRequests, currentSessionId);

  // Which conversation this screen is showing, spelled the way the composer's own send spells it
  // (`selectedSession?.id || currentSessionId`), so the banner can never describe a different one.
  const openSessionId = selectedSession?.id || currentSessionId || null;
  // The open chat's tool sets, for the model menu; inert unless this is a Claude chat. Keyed by the opened
  // session's OWN provider: `provider` is brought in line with it by an effect a render later, so on the
  // first render of a chat of another provider it still names the previous chat's.
  const toolsets = useSessionToolsets(openSessionId, selectedSession?.__provider ?? provider);
  const { installed: installedCliVersion, staleSessionIds, staleVersionOf } = useCliVersion();
  const openSessionCliVersion = openSessionId && staleSessionIds.has(openSessionId)
    ? staleVersionOf(openSessionId)
    : null;
  // "Stay on <v>" hides the banner for THIS run only, so what is stored is the run it was pressed
  // for — session and version. A new run, or a different version, is a different fact and asks
  // again; nothing is persisted, so a reload asks again too.
  const [stayedOn, setStayedOn] = useState<string | null>(null);
  const cliBannerSignature = openSessionId && openSessionCliVersion ? `${openSessionId}:${openSessionCliVersion}` : null;
  // A restart that has already sent its resume takes the banner down with it. The report is up to
  // a minute behind, so leaving the banner up would keep offering to stop the turn the press just
  // started — one more click, and the resume is aborted and re-sent.
  const showCliVersionBanner = cliBannerSignature !== null
    && cliBannerSignature !== stayedOn
    && restartedSessionId !== openSessionId;

  const selectedProviderLabel =
    provider === 'cursor'
      ? t('messageTypes.cursor')
      : provider === 'codex'
        ? t('messageTypes.codex')
        : provider === 'opencode'
            ? t('messageTypes.opencode', { defaultValue: 'OpenCode' })
          : t('messageTypes.claude');

  if (!selectedProject) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center text-muted-foreground">
          <p className="text-sm">
            {t('projectSelection.startChatWithProvider', {
              provider: selectedProviderLabel,
              defaultValue: 'Select a project to start chatting with {{provider}}',
            })}
          </p>
        </div>
      </div>
    );
  }


  return (
    <PermissionContext.Provider value={permissionContextValue}>
      {/* `chat-column`: the query container the talk and the line both measure against (`composer/chatLine.css`), so the strip the
          chat's core stands in is given, or not, to both at once. `data-chat-core-apart`: the core stands elsewhere, so no strip. */}
      <div className="chat-column flex h-full min-h-0 flex-col" data-chat-core-apart={coreApart ? '' : undefined}>
        {/* The one place the CLI-version fact carries an ACTION. It stands above the transcript
            because it describes the turn being read, and it leaves on its own when that run ends
            — the stale set empties and this goes with it, dismissed or not. */}
        {showCliVersionBanner && (
          <div className="flex-none px-3 pt-3" data-cli-version-banner>
            <Banner
              tone="warn"
              action={(
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    disabled={restartPending}
                    // One restart runs at a time. When the one in flight belongs to a DIFFERENT
                    // conversation this button is refused, so it says why rather than looking live.
                    title={restartPending && restartingSessionId !== openSessionId
                      ? 'Another conversation is being restarted. Wait for it to finish.'
                      : undefined}
                    onClick={handleRestartOnInstalledCli}
                  >
                    Restart and resume
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setStayedOn(cliBannerSignature)}>
                    Stay on {openSessionCliVersion}
                  </Button>
                </div>
              )}
            >
              <span className="text-sm leading-relaxed">
                This conversation is running Claude CLI {openSessionCliVersion}. Version {installedCliVersion} is
                installed on your machine — an idle conversation restarts on its own and picks it up, and one that is
                answering keeps the version its turn started on. Restarting stops this turn and resumes the same
                conversation on {installedCliVersion} — every message is kept.
              </span>
            </Banner>
          </div>
        )}
        <ChatMessagesPane
          scrollContainerRef={scrollContainerRef}
          // Not redundant with the `scroll` listener. A first page is 20 rows,
          // tool results fold into their calls, and the "load earlier" link is
          // hidden while more pages exist — so a short transcript is often not
          // scrollable at all and never emits `scroll`. Wheel and touch are
          // then the only way to reach the top pager or the "load all" overlay.
          onWheel={handleScroll}
          onTouchMove={handleScroll}
          isLoadingSessionMessages={isLoadingSessionMessages}
          isProcessing={isProcessing}
          // The transcript asks the same permission layer the banner draws from:
          // a row blocked on one of those prompts must not read as done, and one
          // the person allowed by hand must not read as automatic.
          readToolPermissionState={readToolPermissionState}
          chatMessages={chatMessages}
          selectedSession={selectedSession}
          currentSessionId={currentSessionId}
          provider={provider}
          setProvider={setProvider}
          textareaRef={textareaRef}
          providerModels={providerModels}
          setProviderModel={setStoredProviderModel}
          providerModelCatalog={providerModelCatalog}
          providerModelActions={providerModelActions}
          providerModelsLoading={providerModelsLoading}
          projectChoices={projectChoices}
          onSelectProject={onSelectProject}
          tasksEnabled={tasksEnabled}
          isTaskMasterInstalled={isTaskMasterInstalled}
          onShowAllTasks={onShowAllTasks}
          setInput={setInput}
          isLoadingMoreMessages={isLoadingMoreMessages}
          hasMoreMessages={hasMoreMessages}
          totalMessages={totalMessages}
          sessionMessagesCount={chatMessages.length}
          visibleMessageCount={visibleMessageCount}
          visibleMessages={visibleMessages}
          loadEarlierMessages={loadEarlierMessages}
          onUnderfilled={fillViewportWithHistory}
          isOpeningSession={isOpeningSession}
          loadAllMessages={loadAllMessages}
          allMessagesLoaded={allMessagesLoaded}
          isLoadingAllMessages={isLoadingAllMessages}
          loadAllJustFinished={loadAllJustFinished}
          showLoadAllOverlay={showLoadAllOverlay}
          createDiff={createDiff}
          onFileOpen={onFileOpen}
          onShowSettings={onShowSettings}
          onGrantToolPermission={handleGrantToolPermission}
          showRawParameters={showRawParameters}
          showThinking={showThinking}
          showWork={showWork}
          showCompactSummary={showCompactSummary}
          selectedProject={selectedProject}
          // Editing replaces the turn and everything after it, so it is only
          // offered when the session is idle — a half-truncated transcript with
          // a live stream writing into it is not recoverable.
          onEditMessage={supportsMessageEditing && !isProcessing ? beginEditMessage : undefined}
          onForkFromMessage={supportsSessionForking ? handleForkFromMessage : undefined}
          onLoadFullTranscript={loadFullTranscript}
          onExportSurface={handleExportSurface}
        />

        <div className="relative shrink-0">
          {isUserScrolledUp && chatMessages.length > 0 && (
            <div className="pointer-events-none absolute -top-11 left-0 right-0 z-20 flex justify-center">
              <button
                type="button"
                onClick={scrollToBottomAndReset}
                aria-label={t('input.scrollToBottom', { defaultValue: 'Scroll to bottom' })}
                className="pointer-events-auto relative flex h-8 w-8 finger:before:absolute finger:before:-inset-2 finger:before:content-[''] items-center justify-center rounded-full border border-border/50 bg-card text-muted-foreground shadow-xs transition-all duration-200 hover:bg-accent hover:text-foreground"
                title={t('input.scrollToBottom', { defaultValue: 'Scroll to bottom' })}
              >
                <ArrowDownIcon className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          <ChatComposer
            sessionId={openSessionId}
            turnsScrollerRef={scrollContainerRef}
            messageCount={chatMessages.length}
            exportSurface={exportSurface}
          pinnedAgents={(ringRadius) => <PinnedSubagents messages={agentMessages} soulLaunchIds={soulLaunchIds} sessionId={selectedSession?.id ?? null} cliSessionId={cliSessionId} resolveModelLabel={resolveModelLabel} ringRadius={ringRadius} />}
          pendingPermissionRequests={pendingPermissionRequests}
          handlePermissionDecision={handlePermissionDecision}
          handleGrantToolPermission={handleGrantToolPermission}
          isLoading={isProcessing}
          doing={coreDoing}
          onAbortSession={handleAbortSession}
          permissionMode={permissionMode}
          availablePermissionModes={availablePermissionModes}
          onSelectPermissionMode={selectPermissionMode}
          effort={currentProviderEffort}
          availableEffortOptions={currentProviderEffortOptions}
          onSelectEffort={handleSelectComposerEffort}
          model={currentProviderModel}
          availableModelOptions={currentProviderModelOptions}
          availableModelLabelsById={currentProviderModelLabelsById}
          onSelectModel={handleSelectComposerModel}
          modelsLoading={providerModelsLoading}
          toolsets={toolsets}
          tokenBudget={tokenBudget}
          onShowTokenUsage={showCostModal}
          isEditingSentMessage={Boolean(editingAnchorId)}
          onCancelEditMessage={cancelEditMessage}
          scheduledMessages={scheduledMessages}
          onScheduleMessage={handleScheduleMessage}
          onCancelScheduledMessage={cancelScheduledMessage}
          onToggleCommandMenu={handleToggleCommandMenu}
          leanContext={leanContext}
          onToggleLeanContext={toggleLeanContext}
          leanContextAvailable={leanContextAvailable}
          hasInput={Boolean(input.trim())}
          onClearInput={handleClearInput}
          onSubmit={handleSubmit}
          isDragActive={isDragActive}
          queuedDraft={queuedDraft}
          onEditQueuedDraft={editQueuedDraft}
          onDeleteQueuedDraft={deleteQueuedDraft}
          supportsSteering={supportsSteering}
          onSendMenuChoice={handleSendMenuChoice}
          pendingSteers={pendingSteers}
          providerLabel={LLM_PROVIDER_LABELS[provider]}
          attachedFiles={attachedFiles}
          onRemoveAttachment={(index) =>
            setAttachedFiles((previous) =>
              previous.filter((_, currentIndex) => currentIndex !== index),
            )
          }
          refused={refused}
          showFileDropdown={showFileDropdown}
          filteredFiles={filteredFiles}
          selectedFileIndex={selectedFileIndex}
          onSelectFile={selectFile}
          filteredCommands={filteredCommands}
          selectedCommandIndex={selectedCommandIndex}
          onCommandSelect={handleCommandSelect}
          onCloseCommandMenu={resetCommandMenuState}
          isCommandMenuOpen={showCommandMenu}
          frequentCommands={commandQuery ? [] : frequentCommands}
          getRootProps={getRootProps as (...args: unknown[]) => Record<string, unknown>}
          getInputProps={getInputProps as (...args: unknown[]) => Record<string, unknown>}
          openAttachmentPicker={openAttachmentPicker}
          inputHighlightRef={inputHighlightRef}
          renderInputWithMentions={renderInputWithMentions}
          textareaRef={textareaRef}
          input={input}
          onVoiceTranscript={handleVoiceTranscript}
          onInputChange={handleInputChange}
          onTextareaClick={handleTextareaClick}
          onTextareaKeyDown={handleKeyDown}
          onTextareaPaste={handlePaste}
          onTextareaScrollSync={syncInputOverlayScroll}
          onTextareaInput={handleTextareaInput}
          onInputFocusChange={handleInputFocusChange}
          placeholder={t('input.placeholder', { provider: selectedProviderLabel })}
          isTextareaExpanded={isTextareaExpanded}
        />
        </div>
      </div>

      <CommandResultModal
        payload={commandModalPayload}
        onClose={closeCommandModal}
        providerModelCatalog={providerModelCatalog}
        providerModelActions={providerModelActions}
        activeProvider={provider}
        activeProviderModel={currentProviderModel}
        currentSessionId={currentSessionId || selectedSession?.id || null}
        onClearTokenUsage={() => setTokenBudget(null)}
        onCompactConversation={compactConversation}
        onSelectProviderModel={selectProviderModel}
      />
    </PermissionContext.Provider>
  );
}

export default React.memo(ChatInterface);
