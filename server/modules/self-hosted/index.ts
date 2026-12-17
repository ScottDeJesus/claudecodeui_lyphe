// The self-hosted models a Claude chat can run on. Consumers: the providers module's Claude runtime and model options, and compaction (a Qwen chat compacts on Qwen).
// The Lean launch's service (`lean-context.ts`): the Claude runtime's launch and pre-flight, and the store cleanup the server entrypoint starts.
export {
  assertQwenColabAnswers,
  isQwenColabChat,
  isQwenColabLaunch,
  QWEN_COLAB_LABEL,
  QWEN_COLAB_MODEL_VALUE,
  QWEN_COLAB_DEFAULT_EFFORT,
  QWEN_COLAB_EFFORT_LEVELS,
  QwenColabOfflineError,
  qwenColabBaseUrl,
  qwenColabEffortOf,
  qwenColabLaunchEffort,
  qwenColabLaunchEnv,
  qwenColabModel,
  qwenColabSummarizeEnv,
  readQwenColabServedWindow,
} from './qwen-colab-endpoint.js';
export {
  assertLeanAnswers,
  isLeanLaunch,
  LEAN_MCP_SERVER_NAME,
  LEAN_TOOL_NAMES,
  LeanContextOfflineError,
  leanMcpServer,
} from './lean-context.js';
export { startLeanStoreCleanup } from './lean-store-cleanup.js';
export { applyQwenLeanLaunch, narrowQwenCodeModeLaunch } from './qwen-lean-launch.js';
