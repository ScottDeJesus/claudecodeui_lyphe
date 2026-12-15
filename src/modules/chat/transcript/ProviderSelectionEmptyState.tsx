import React, { useCallback, useMemo, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

import type {
  ProjectChoice,
  ProjectSession,
  LLMProvider,
  ProviderModelActions,
  ProviderModelOption,
  ProviderModelsDefinition,
} from "@/shared/types";
import { NextTaskBanner } from "@/modules/task-master";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  Card,
  Badge,
  Button,
  LLMProviderLogo,
  Select,
  Switch,
} from "@/shared/ui";
import { useHostWindow } from '@/shared/context/HostWindowContext';
import { useSimpleChatListPreferences } from "@/shared/hooks/useSimpleChatListPreferences";
import { useLeanContextNewChatPreference } from "@/shared/hooks/useLeanContextNewChatPreference";
import ModelLibraryPanel from "@/modules/chat/modals/ModelLibraryPanel";
import { useSignedOutProviders } from "@/modules/chat/hooks/useSignedOutProviders";
import { writeSelectedProvider } from '@/shared/selectedProvider';
import { formatShortcut } from '@/shared/utils';

const PROVIDER_META: { id: LLMProvider; name: string }[] = [
  { id: "claude", name: "Anthropic" },
  { id: "codex", name: "OpenAI" },
  { id: "cursor", name: "Cursor" },
  { id: "opencode", name: "OpenCode" },
];

// cmdk's default filter is fuzzy (loose character-subsequence scoring), which
// surfaces unrelated models — e.g. searching "chatgpt" also matched "Fable".
// Require every whitespace-separated search token to appear as a literal
// substring instead, so "claude 4.5" still matches "Anthropic Claude Haiku 4.5"
// but "chatgpt" only matches models that actually contain it.
function modelSearchFilter(value: string, search: string): number {
  const haystack = value.toLowerCase();
  const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.every((token) => haystack.includes(token)) ? 1 : 0;
}

const PROVIDER_IDS = PROVIDER_META.map((p) => p.id);

type ProviderSelectionEmptyStateProps = {
  selectedSession: ProjectSession | null;
  currentSessionId: string | null;
  provider: LLMProvider;
  setProvider: (next: LLMProvider) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  providerModels: Record<LLMProvider, string>;
  /** Records the pick as this provider's default and persists it. */
  setProviderModel: (provider: LLMProvider, model: string) => void;
  providerModelCatalog: Partial<Record<LLMProvider, ProviderModelsDefinition>>;
  providerModelActions: ProviderModelActions;
  providerModelsLoading: boolean;
  tasksEnabled: boolean;
  isTaskMasterInstalled: boolean | null;
  onShowAllTasks?: (() => void) | null;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  /** The project the workspace points at, which a new chat starts in. */
  selectedProjectId?: string | null;
  /** The projects a new chat can start in; absent or empty draws no project picker. */
  projectChoices?: ProjectChoice[];
  /** Points the workspace at another project. */
  onSelectProject?: (projectId: string) => void;
};

type ProviderGroup = {
  id: LLMProvider;
  name: string;
  models: ProviderModelOption[];
};

function getModelConfig(
  p: LLMProvider,
  catalog: Partial<Record<LLMProvider, ProviderModelsDefinition>>,
): ProviderModelsDefinition {
  const entry = catalog[p];
  return entry ?? { OPTIONS: [], DEFAULT: "" };
}

function getProviderDisplayName(p: LLMProvider) {
  if (p === "claude") return "Claude";
  if (p === "cursor") return "Cursor";
  if (p === "codex") return "Codex";
  if (p === "opencode") return "OpenCode";
  return "Claude";
}

/**
 * Rendered by chat's ChatMessagesPane when a session has no messages yet, so
 * the user can pick a provider, model and permission mode before their first turn.
 */
export default function ProviderSelectionEmptyState({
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
  tasksEnabled,
  isTaskMasterInstalled,
  onShowAllTasks,
  setInput,
  selectedProjectId = null,
  projectChoices = [],
  onSelectProject,
}: ProviderSelectionEmptyStateProps) {
  const { t } = useTranslation("chat");
  // The focus that follows a pick is timed on the window the reader is in: a hidden opener throttles
  // its timers, and the box would take focus late.
  const hostWindow = useHostWindow();
  const [modelLibraryOpen, setModelLibraryOpen] = useState(false);
  const isNewChat = !selectedSession && !currentSessionId;
  // Providers the server reports signed out offer nothing to pick; the hook also owns the
  // picker's open state, which decides when that set may change.
  const { signedOut, pickerOpen: dialogOpen, setPickerOpen: setDialogOpen } = useSignedOutProviders(isNewChat, PROVIDER_IDS);

  // The project a new chat starts in, chosen here beside the model. With the simple list on it is
  // saved as that list's project for new chats too, so its New chat row and this picker agree; in
  // the project tree nothing reads that setting, so nothing is written to it.
  const { enabled: simpleListEnabled, setProjectId } = useSimpleChatListPreferences();
  // A project whose folder is gone is left out: a chat cannot start there. The hint is what sets a
  // project apart from another of the same name, drawn beside the name and never in it.
  const projectOptions = useMemo(
    () => projectChoices
      .filter((project) => !project.isFolderMissing)
      .map((project) => ({
        value: project.projectId,
        label: project.displayName,
        hint: project.nameHint ?? undefined,
      })),
    [projectChoices],
  );
  const handleProjectChange = useCallback((projectId: string) => {
    if (simpleListEnabled) setProjectId(projectId);
    onSelectProject?.(projectId);
  }, [onSelectProject, setProjectId, simpleListEnabled]);

  const visibleProviderGroups = useMemo<ProviderGroup[]>(() => {
    // The provider already chosen stays listed even when signed out, so the reader can see what
    // the card above names and move off it.
    return PROVIDER_META.filter((p) => p.id === provider || !signedOut.has(p.id)).map((p) => ({
      id: p.id,
      name: p.name,
      models: providerModelCatalog[p.id]?.OPTIONS ?? [],
    }));
  }, [providerModelCatalog, provider, signedOut]);

  const nextTaskPrompt = t("tasks.nextTaskPrompt", {
    defaultValue: "Start the next task",
  });

  const currentModel = providerModels[provider];
  // The local row (the server's QWEN_COLAB_MODEL_VALUE) is the one model Lean context serves.
  const leanShown = provider === "claude" && currentModel === "qwen-colab";
  const leanContextNewChat = useLeanContextNewChatPreference();

  const currentModelLabel = useMemo(() => {
    const config = getModelConfig(provider, providerModelCatalog);
    const found = config.OPTIONS.find(
      (o: { value: string; label: string }) => o.value === currentModel,
    );
    return found?.label || currentModel;
  }, [provider, currentModel, providerModelCatalog]);

  const handleModelSelect = useCallback(
    (providerId: LLMProvider, modelValue: string) => {
      setProvider(providerId);
      writeSelectedProvider(providerId);
      setProviderModel(providerId, modelValue);
      setDialogOpen(false);
      hostWindow.setTimeout(() => textareaRef.current?.focus(), 100);
    },
    [setProvider, setProviderModel, setDialogOpen, textareaRef, hostWindow],
  );

  const openModelLibrary = () => {
    setDialogOpen(false);
    setModelLibraryOpen(true);
  };

  const closeModelLibrary = () => {
    setModelLibraryOpen(false);
    // A return from the library, not a new opening: nothing to re-check.
    setDialogOpen(true, { recheck: false });
  };

  if (isNewChat) {
    return (
      <div className="flex h-full items-center justify-center px-4">
        <div className="w-full max-w-[34.25rem]">
          <div className="mb-8 text-center">
            <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              {t("providerSelection.title")}
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t("providerSelection.description")}
            </p>
          </div>

          {onSelectProject && projectOptions.length > 0 && (
            <div data-testid="new-chat-project" className="mx-auto mb-2 max-w-xs">
              <Select
                ariaLabel={t("providerSelection.project", { defaultValue: "Project folder" })}
                options={projectOptions}
                value={selectedProjectId ?? ""}
                onChange={handleProjectChange}
                placeholder={t("providerSelection.project", { defaultValue: "Project folder" })}
                size="sm"
              />
            </div>
          )}

          <Dialog open={dialogOpen} onOpenChange={(open) => setDialogOpen(open)}>
            <DialogTrigger asChild>
              <Card
                className="group mx-auto max-w-xs cursor-pointer border-border/60 transition-all duration-150 hover:border-border hover:shadow-md active:scale-[0.99]"
                role="button"
                tabIndex={0}
              >
                <div className="flex items-center gap-2 p-3">
                  <LLMProviderLogo
                    provider={provider}
                    className="h-5 w-5 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-foreground">
                        {getProviderDisplayName(provider)}
                      </span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="truncate text-xs text-foreground">
                        {currentModelLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t("providerSelection.clickToChange", {
                        defaultValue: "Click to change model",
                      })}
                    </p>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-y-0.5" />
                </div>
              </Card>
            </DialogTrigger>

            <DialogContent className="max-w-md overflow-hidden p-0">
              <DialogTitle>Model Selector</DialogTitle>
              <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("providerSelection.chooseModel", {
                      defaultValue: "Choose a model",
                    })}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {t("providerSelection.chooseModelDescription", {
                      defaultValue: "Built-in and custom models in one list",
                    })}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={openModelLibrary}
                  className="h-8 shrink-0 rounded-lg px-2.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("providerSelection.addModel", { defaultValue: "Add model" })}
                </Button>
              </div>
              <Command filter={modelSearchFilter}>
                <CommandInput
                  placeholder={t("providerSelection.searchModels", {
                    defaultValue: "Search models...",
                  })}
                />
                <CommandList className="max-h-[350px]">
                  <CommandEmpty>
                    {t("providerSelection.noModelsFound", {
                      defaultValue: "No models found.",
                    })}
                  </CommandEmpty>
                  {visibleProviderGroups.map((group, idx) => (
                    <CommandGroup
                      key={group.id}
                      className={
                        idx > 0
                          ? "border-t border-border/40 [&_[cmdk-group-heading]]:mt-1 [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider"
                          : "[&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider"
                      }
                      heading={
                        <span className="flex items-center gap-1.5">
                          <LLMProviderLogo provider={group.id} className="h-3.5 w-3.5 shrink-0" />
                          {group.name}
                        </span>
                      }
                    >
                      {group.models.length === 0 && providerModelsLoading ? (
                        <CommandItem disabled className="ml-4 border-l border-border/40 pl-4 text-muted-foreground">
                          {t("providerSelection.loadingModels", { defaultValue: "Loading models…" })}
                        </CommandItem>
                      ) : null}
                      {group.models.map((model) => {
                        const isSelected = provider === group.id && currentModel === model.value;
                        return (
                          <CommandItem
                            key={`${group.id}-${model.value}`}
                            value={`${group.name} ${model.label} ${model.description || ''}`}
                            onSelect={() => handleModelSelect(group.id, model.value)}
                            className="ml-4 border-l border-border/40 pl-4"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="truncate">{model.label}</span>
                                {model.isCustom && (
                                  <Badge className="h-4 shrink-0 px-1.5 text-[8px]">Custom</Badge>
                                )}
                              </div>
                              {model.label !== model.value && (
                                <div className="truncate font-mono text-[10px] text-muted-foreground">
                                  {model.value}
                                </div>
                              )}
                            </div>
                            {isSelected && (
                              <Check className="ml-auto h-4 w-4 shrink-0 text-primary" />
                            )}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  ))}
                </CommandList>
              </Command>
            </DialogContent>
          </Dialog>

          {/* Lean context is the local row's alone, so its switch stands only while that row is picked: one row under the card,
              as wide as the card, the word where the card's words start and the switch at the row's end. */}
          {leanShown && (
            <label
              className="mx-auto mt-3 flex max-w-xs cursor-pointer items-center justify-between gap-3 pl-10 pr-3"
              title={t("input.leanContextTooltip")}
            >
              <span className="min-w-0">
                <span className="block text-xs font-medium text-foreground">
                  <span className="sm:hidden">{t("input.leanContextShort")}</span>
                  <span className="hidden sm:inline">{t("input.leanContext")}</span>
                </span>
                {/* A finger has no hover: the card's own second-line size says what the switch does, where the title cannot. */}
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{t("input.leanContextHint")}</span>
              </span>
              <Switch
                checked={leanContextNewChat.enabled}
                onChange={leanContextNewChat.setEnabled}
                label={t("input.leanContext")}
              />
            </label>
          )}

          <Dialog
            open={modelLibraryOpen}
            onOpenChange={(open) => {
              if (open) {
                setModelLibraryOpen(true);
              } else {
                closeModelLibrary();
              }
            }}
          >
            <DialogContent className="flex h-[min(90dvh,46rem)] w-[calc(100vw-1rem)] max-w-4xl flex-col overflow-hidden rounded-3xl p-4 sm:p-5">
              <DialogTitle>
                {t("providerSelection.manageModels", {
                  defaultValue: "Manage models",
                })}
              </DialogTitle>
              <ModelLibraryPanel
                initialProvider={provider}
                providerModelCatalog={providerModelCatalog}
                actions={providerModelActions}
                onDone={closeModelLibrary}
              />
            </DialogContent>
          </Dialog>

          {/* Named the way the card above names it: the option's label, not the value it sends. */}
          <p className="mt-4 text-center text-sm text-muted-foreground/70">
            {
              {
                claude: t("providerSelection.readyPrompt.claude", {
                  model: currentModelLabel,
                }),
                cursor: t("providerSelection.readyPrompt.cursor", {
                  model: currentModelLabel,
                }),
                codex: t("providerSelection.readyPrompt.codex", {
                  model: currentModelLabel,
                }),
                opencode: t("providerSelection.readyPrompt.opencode", {
                  model: currentModelLabel,
                  defaultValue: "Ready with OpenCode {{model}}",
                }),
              }[provider]
            }
          </p>

          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground/60">
            <Trans
              ns="chat"
              i18nKey="providerSelection.pressToSearch"
              values={{ shortcut: formatShortcut("K") }}
              components={{
                kbd: (
                  <kbd className="inline-flex items-center gap-0.5 rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]" />
                ),
              }}
            />
          </p>

          {provider && tasksEnabled && isTaskMasterInstalled && (
            <div className="mt-5">
              <NextTaskBanner
                onStartTask={() => setInput(nextTaskPrompt)}
                onShowAllTasks={onShowAllTasks}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (selectedSession) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="max-w-[34.25rem] px-6 text-center">
          <p className="mb-1.5 text-lg font-semibold text-foreground">
            {t("session.continue.title")}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t("session.continue.description")}
          </p>

          {tasksEnabled && isTaskMasterInstalled && (
            <div className="mt-5">
              <NextTaskBanner
                onStartTask={() => setInput(nextTaskPrompt)}
                onShowAllTasks={onShowAllTasks}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
