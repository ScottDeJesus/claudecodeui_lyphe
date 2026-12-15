// @ts-nocheck -- temporary while command handlers are extracted into the injected service.
import path from "path";

import express from "express";

import { parseFrontMatter } from "../../shared/frontmatter.js";

import { commandsFolderOf, resolveCommandFile, resolveOwnedProjectFolder } from "./command-path-guard.js";
import { listEngineCommands } from "./engine-commands.service.js";

type CommandsRouterDependencies = {
  fileSystem: typeof import('node:fs/promises');
  homeDirectory(): string;
  appRoot: string;
  models: typeof import('../providers/index.js').providerModelsService;
  /**
   * Reads a session's transcript for the totals a live turn cannot know (see `/cost`).
   * Optional: without it the panel simply loses one row, so a caller that only wants the
   * command list — the existing router test does — need not build a filesystem for it.
   */
  tokenUsage?: typeof import('../providers/index.js').providerTokenUsageService;
  /** The Claude Code engine's own command list: the palette's Claude Code group (`POST /list`). */
  engineCatalog: typeof import('../providers/index.js').readClaudeCommandCatalog;
  /** A project's folder from its projects-table id, or null: the only source of a project's commands folder. */
  resolveProjectPathById(projectId: string): string | null;
  runtime: {
    uptime(): number;
    memoryUsage(): NodeJS.MemoryUsage;
    version: string;
    platform: NodeJS.Platform;
    pid: number;
  };
};

/**
 * Fills a custom command's `$ARGUMENTS` with `argumentsText` and `$1`, `$2`, …
 * with the matching `args` token; a `$N` with no token is left as written.
 * One pass with a replacer function, so the user's text is inserted literally:
 * `$&`/`$$` in it are not replacement patterns, and a `$1` it contains is not
 * substituted again.
 */
function substituteCommandArguments(template: string, argumentsText: string, args: unknown[]): string {
  return template.replace(/\$ARGUMENTS|\$([1-9]\d*)\b/g, (placeholder, position?: string) => {
    if (position === undefined) {
      return argumentsText;
    }
    const value = args[Number(position) - 1];
    return value === undefined ? placeholder : String(value);
  });
}

/** Creates Commands routes around explicit filesystem, model-catalog, and runtime adapters. */
export function createCommandsRouter(dependencies: CommandsRouterDependencies): express.Router {
const fs = dependencies.fileSystem;
const os = { homedir: dependencies.homeDirectory };
const APP_ROOT = dependencies.appRoot;
const providerModelsService = dependencies.models;
const providerTokenUsageService = dependencies.tokenUsage;
const process = dependencies.runtime;
const router = express.Router();

const MODEL_PROVIDERS = ["claude", "cursor", "codex", "opencode"];

const MODEL_PROVIDER_LABELS = {
  claude: "Claude",
  cursor: "Cursor",
  codex: "Codex",
  opencode: "OpenCode",
};

const readModelProvider = (value) => {
  if (typeof value !== "string") {
    return "claude";
  }

  const normalized = value.trim().toLowerCase();
  return MODEL_PROVIDERS.includes(normalized) ? normalized : "claude";
};

/**
 * Resolves the model a command should report.
 *
 * `context.model` is what the composer would send right now, so it stands in
 * for a chat that has no session row yet; the service prefers the session's own
 * recorded model whenever there is one.
 */
const resolveCommandModel = async (modelsService, provider, context) => {
  const resolved = await modelsService.resolveSessionModel(provider, {
    sessionId: context?.sessionId,
    requestedModel: context?.model,
  });
  return resolved.model;
};

const executeModelsCommand = async (args, context, modelsService) => {
  const currentProvider = readModelProvider(context?.provider);
  const catalog = await modelsService.getProviderModels(currentProvider);
  const currentModel = await resolveCommandModel(modelsService, currentProvider, context);
  const availableModels = catalog.OPTIONS.map((option) => option.value);
  const availableOptions = catalog.OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
    description: option.description,
    recordId: option.recordId,
    isCustom: option.isCustom,
  }));

  return {
    type: "builtin",
    action: "models",
    data: {
      current: {
        provider: currentProvider,
        providerLabel: MODEL_PROVIDER_LABELS[currentProvider],
        model: currentModel,
      },
      available: {
        [currentProvider]: availableModels,
      },
      availableModels,
      availableOptions,
      defaultModel: catalog.DEFAULT,
      message: `Current model: ${currentModel}`,
    },
  };
};

/**
 * Recursively scan directory for command files (.md)
 * @param {string} dir - Directory to scan
 * @param {string} baseDir - Base directory for relative paths
 * @param {string} namespace - Namespace for commands (e.g., 'project', 'user')
 * @returns {Promise<Array>} Array of command objects
 */
async function scanCommandsDirectory(dir, baseDir, namespace) {
  const commands = [];

  try {
    // Check if directory exists
    await fs.access(dir);

    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        // Recursively scan subdirectories
        const subCommands = await scanCommandsDirectory(
          fullPath,
          baseDir,
          namespace,
        );
        commands.push(...subCommands);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        // Parse markdown file for metadata
        try {
          const content = await fs.readFile(fullPath, "utf8");
          const { data: frontmatter, content: commandContent } =
            parseFrontMatter(content);

          // Calculate relative path from baseDir for command name
          const relativePath = path.relative(baseDir, fullPath);
          // Remove .md extension and convert to command name
          const commandName =
            "/" + relativePath.replace(/\.md$/, "").replace(/\\/g, "/");

          // Extract description from frontmatter or first line of content
          let description = frontmatter.description || "";
          if (!description) {
            const firstLine = commandContent.trim().split("\n")[0];
            description = firstLine.replace(/^#+\s*/, "").trim();
          }

          commands.push({
            name: commandName,
            path: fullPath,
            relativePath,
            description,
            namespace,
            metadata: frontmatter,
          });
        } catch (err) {
          console.error(`Error parsing command file ${fullPath}:`, err.message);
        }
      }
    }
  } catch (err) {
    // Directory doesn't exist or can't be accessed - this is okay
    if (err.code !== "ENOENT" && err.code !== "EACCES") {
      console.error(`Error scanning directory ${dir}:`, err.message);
    }
  }

  return commands;
}

/**
 * Built-in commands that are always available
 */
const builtInCommands = [
  {
    name: "/help",
    description: "Show help documentation for Claude Code",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
  {
    name: "/models",
    description: "View available models for the current provider",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
  {
    name: "/cost",
    description: "Display token usage information",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
  {
    name: "/memory",
    description: "Open CLAUDE.md memory file for editing",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
  {
    name: "/config",
    description: "Open settings and configuration",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
  {
    name: "/status",
    description: "Show system status and version information",
    namespace: "builtin",
    metadata: { type: "builtin" },
  },
];

/**
 * Built-in command handlers
 * Each handler returns { type: 'builtin', action: string, data: any }
 */
const builtInHandlers = {
  "/help": async (args, context) => {
    const helpText = `# Claude Code Commands

## CloudCLI Commands

${builtInCommands
  .map(
    (cmd) => `### ${cmd.name}
${cmd.description}
`,
  )
  .join("\n")}

## Custom Commands

Custom commands can be created in:
- Project: \`.claude/commands/\` (project-specific)
- User: \`~/.claude/commands/\` (available in all projects)

### Command Syntax

- **Arguments**: Use \`$ARGUMENTS\` for all args or \`$1\`, \`$2\`, etc. for positional
- **File Includes**: Use \`@filename\` to include file contents
- **Bash Commands**: Use \`!command\` to execute bash commands

### Examples

\`\`\`markdown
/mycommand arg1 arg2
\`\`\`
`;

    return {
      type: "builtin",
      action: "help",
      data: {
        content: helpText,
        format: "markdown",
        commands: builtInCommands.map((command) => ({
          name: command.name,
          description: command.description,
          namespace: command.namespace,
        })),
      },
    };
  },

  "/models": (args, context) => executeModelsCommand(args, context, providerModelsService),

  "/cost": async (args, context) => {
    const tokenUsage = context?.tokenUsage || {};

    // What the live turn CANNOT tell us. Every usage block the provider streams describes one
    // request: its prompt (the context window, which is what the composer counter wants) and
    // the tokens that one message generated. Reporting that second number as the session's
    // output is what made this panel read 1,224 for a conversation that had generated 138,643
    // — so the total comes from the transcript, where every message can be counted once.
    let sessionOutputTokens;
    let stored;
    if (context?.sessionId && providerTokenUsageService) {
      try {
        stored = await providerTokenUsageService.getSessionTokenUsage(context.sessionId, {
          includeSessionTotal: true,
        });
        sessionOutputTokens = stored?.sessionOutputTokens;
      } catch (error) {
        // A session with no transcript on disk yet, or another provider's storage missing:
        // the live numbers are still worth showing, so this is a missing ROW, not an error.
        console.warn('[/cost] Session output total unavailable:', error?.message || error);
      }
    }
    const provider = readModelProvider(context?.provider);
    const model = await resolveCommandModel(providerModelsService, provider, context);

    const reportedUsed =
      Number(
        tokenUsage.used ?? tokenUsage.totalUsed ?? tokenUsage.total_tokens ?? 0,
      ) || 0;
    let total =
      Number(
        tokenUsage.total ??
          tokenUsage.contextWindow ??
          0,
      ) || 0;
    const normalizedInputValue =
      tokenUsage.inputTokens ??
      tokenUsage.input ??
      tokenUsage.cumulativeInputTokens ??
      tokenUsage.breakdown?.input ??
      tokenUsage.promptTokens;
    const directInputTokens =
      Number(
        normalizedInputValue ??
          tokenUsage.input_tokens ??
          0
      ) || 0;
    const cacheReadTokens =
      Number(
        tokenUsage.cacheReadTokens ??
          tokenUsage.cache_read_input_tokens ??
          tokenUsage.cacheReadInputTokens ??
          0,
      ) || 0;
    const cacheCreationTokens =
      Number(
        tokenUsage.cacheCreationTokens ??
          tokenUsage.cache_creation_input_tokens ??
          tokenUsage.cacheCreationInputTokens ??
          0,
      ) || 0;
    let inputTokens = normalizedInputValue == null
      ? directInputTokens + cacheReadTokens + cacheCreationTokens
      : directInputTokens;
    let outputTokens =
      Number(
        tokenUsage.outputTokens ??
          tokenUsage.output ??
          tokenUsage.output_tokens ??
          tokenUsage.cumulativeOutputTokens ??
          tokenUsage.breakdown?.output ??
          tokenUsage.completionTokens ??
          0,
      ) || 0;
    const computedUsed = inputTokens + outputTokens;

    // The transcript answers when the live counter cannot. That happens on a session opened but
    // not yet spoken to, and after this panel's own Clear — which zeroes the live counter, and
    // used to take the CONTEXT row down with it, reporting an empty window for a conversation
    // still holding twenty thousand tokens of it.
    const storedInputTokens = Number(stored?.inputTokens ?? 0) || 0;
    const useStoredContext = computedUsed === 0 && storedInputTokens > 0;
    if (useStoredContext) {
      inputTokens = storedInputTokens;
      outputTokens = Number(stored?.outputTokens ?? 0) || 0;
    }

    if (useStoredContext && !total) {
      total = Number(stored?.total ?? 0) || 0;
    }

    const resolvedUsed = useStoredContext ? inputTokens + outputTokens : computedUsed;
    const hasTokenBreakdown = resolvedUsed > 0;
    const used = Math.max(reportedUsed, resolvedUsed);

    return {
      type: "builtin",
      action: "cost",
      data: {
        tokenUsage: {
          used,
          total,
        },
        ...(hasTokenBreakdown
          ? {
              tokenBreakdown: {
                input: inputTokens,
                output: outputTokens,
              },
            }
          : {}),
        ...(typeof sessionOutputTokens === 'number' ? { sessionOutputTokens } : {}),
        provider,
        model,
      },
    };
  },

  "/status": async (args, context) => {
    // Read version from package.json
    const packageJsonPath = path.join(APP_ROOT, "package.json");
    let version = "unknown";
    let packageName = "claude-code-ui";

    try {
      const packageJson = JSON.parse(
        await fs.readFile(packageJsonPath, "utf8"),
      );
      version = packageJson.version;
      packageName = packageJson.name;
    } catch (err) {
      console.error("Error reading package.json:", err);
    }

    const uptime = process.uptime();
    const uptimeMinutes = Math.floor(uptime / 60);
    const uptimeHours = Math.floor(uptimeMinutes / 60);
    const uptimeFormatted =
      uptimeHours > 0
        ? `${uptimeHours}h ${uptimeMinutes % 60}m`
        : `${uptimeMinutes}m`;

    const statusProvider = readModelProvider(context?.provider);
    const model = await resolveCommandModel(providerModelsService, statusProvider, context);
    const memoryUsage = process.memoryUsage();

    return {
      type: "builtin",
      action: "status",
      data: {
        version,
        packageName,
        uptime: uptimeFormatted,
        uptimeSeconds: Math.floor(uptime),
        model,
        provider: statusProvider,
        nodeVersion: process.version,
        platform: process.platform,
        pid: process.pid,
        memoryUsage: {
          rssMb: Math.round(memoryUsage.rss / 1024 / 1024),
          heapUsedMb: Math.round(memoryUsage.heapUsed / 1024 / 1024),
          heapTotalMb: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        },
      },
    };
  },

  "/memory": async (args, context) => {
    const projectPath = context?.projectPath;

    if (!projectPath) {
      return {
        type: "builtin",
        action: "memory",
        data: {
          error: "No project selected",
          message: "Please select a project to access its CLAUDE.md file",
        },
      };
    }

    const claudeMdPath = path.join(projectPath, "CLAUDE.md");

    // Check if CLAUDE.md exists
    let exists = false;
    try {
      await fs.access(claudeMdPath);
      exists = true;
    } catch (err) {
      // File doesn't exist
    }

    return {
      type: "builtin",
      action: "memory",
      data: {
        path: claudeMdPath,
        exists,
        message: exists
          ? `Opening CLAUDE.md at ${claudeMdPath}`
          : `CLAUDE.md not found at ${claudeMdPath}. Create it to store project-specific instructions.`,
      },
    };
  },

  "/config": async (args, context) => {
    return {
      type: "builtin",
      action: "config",
      data: {
        message: "Opening settings...",
      },
    };
  },
};

/**
 * POST /api/commands/list
 * List all available commands: CloudCLI's own (`builtIn`), the Claude Code engine's (`engine`), and the
 * custom ones from the project and user directories (`custom`).
 */
router.post("/list", async (req, res) => {
  try {
    const { projectId, projectPath } = req.body;
    const allCommands = [...builtInCommands];

    // Project-level commands come only from a project the account owns, never from a folder the body names alone.
    const projectFolder = await resolveOwnedProjectFolder(
      fs,
      dependencies.resolveProjectPathById,
      projectId,
      projectPath,
    );
    if ((projectId || projectPath) && !projectFolder) {
      console.warn(
        `[commands] /list skipped project commands: projectId ${JSON.stringify(projectId ?? null)} with projectPath ${JSON.stringify(projectPath ?? null)} names no project this account owns`,
      );
    }
    if (projectFolder) {
      const projectCommandsDir = commandsFolderOf(projectFolder);
      const projectCommands = await scanCommandsDirectory(
        projectCommandsDir,
        projectCommandsDir,
        "project",
      );
      allCommands.push(...projectCommands);
    }

    // Scan user-level commands (~/.claude/commands/)
    const homeDir = os.homedir();
    const userCommandsDir = path.join(homeDir, ".claude", "commands");
    const userCommands = await scanCommandsDirectory(
      userCommandsDir,
      userCommandsDir,
      "user",
    );
    allCommands.push(...userCommands);

    // Separate built-in and custom commands
    const customCommands = allCommands.filter(
      (cmd) => cmd.namespace !== "builtin",
    );

    // Sort commands alphabetically by name
    customCommands.sort((a, b) => a.name.localeCompare(b.name));

    // The engine's own commands, minus any name CloudCLI answers itself. Never throws: a list that
    // cannot be read is an empty group, so the palette always opens.
    const engineCommands = await listEngineCommands(
      dependencies.engineCatalog,
      new Set(builtInCommands.map((command) => command.name)),
    );

    res.json({
      builtIn: builtInCommands,
      engine: engineCommands,
      custom: customCommands,
      count: allCommands.length + engineCommands.length,
    });
  } catch (error) {
    console.error("Error listing commands:", error);
    res.status(500).json({
      error: "Failed to list commands",
      message: error.message,
    });
  }
});

/**
 * POST /api/commands/execute
 * Execute a command with argument replacement
 * This endpoint prepares the command content but doesn't execute bash commands yet
 * (that will be handled in the command parser utility)
 * Body: `rawArgs` is the untouched text after the command name and fills `$ARGUMENTS`;
 * the optional `args` holds the whitespace-split tokens for `$1`, `$2`, … and is split
 * from `rawArgs` when a client sends none.
 */
router.post("/execute", async (req, res) => {
  try {
    const { commandName, commandPath, context = {} } = req.body;
    const rawArgs = typeof req.body.rawArgs === "string" ? req.body.rawArgs : "";
    const args = Array.isArray(req.body.args)
      ? req.body.args
      : rawArgs.trim() ? rawArgs.trim().split(/\s+/) : [];

    if (!commandName) {
      return res.status(400).json({
        error: "Command name is required",
      });
    }

    // Handle built-in commands
    const handler = builtInHandlers[commandName];
    if (handler) {
      try {
        const result = await handler(args, context);
        return res.json({
          ...result,
          command: commandName,
        });
      } catch (error) {
        console.error(
          `Error executing built-in command ${commandName}:`,
          error,
        );
        return res.status(500).json({
          error: "Command execution failed",
          message: error.message,
          command: commandName,
        });
      }
    }

    // Handle custom commands
    if (!commandPath) {
      return res.status(400).json({
        error: "Command path is required for custom commands",
      });
    }

    // A command is a .md file whose real path (symlinks followed) lies in ~/.claude/commands or in the
    // .claude/commands of the project context.projectId names; the body's projectPath alone grants nothing.
    const projectFolder = await resolveOwnedProjectFolder(
      fs,
      dependencies.resolveProjectPathById,
      context?.projectId,
      context?.projectPath,
    );
    const allowedFolders = [commandsFolderOf(os.homedir())];
    if (projectFolder) {
      allowedFolders.push(commandsFolderOf(projectFolder));
    }
    const commandFile = await resolveCommandFile(fs, commandPath, allowedFolders);
    if (commandFile.kind === "missing") {
      return res.status(404).json({
        error: "Command not found",
        message: `Command file not found: ${commandPath}`,
      });
    }
    if (commandFile.kind === "refused") {
      return res.status(403).json({
        error: "Access denied",
        message: "Command must be a .md file in your or this project's .claude/commands directory",
      });
    }
    const content = await fs.readFile(commandFile.realPath, "utf8");
    const { data: metadata, content: commandContent } =
      parseFrontMatter(content);
    // `$ARGUMENTS` gets the raw text typed after the command name, line breaks
    // and spacing kept, as in the Claude Code CLI.
    const processedContent = substituteCommandArguments(commandContent, rawArgs, args);

    res.json({
      type: "custom",
      command: commandName,
      content: processedContent,
      metadata,
      hasFileIncludes: processedContent.includes("@"),
      hasBashCommands: processedContent.includes("!"),
    });
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({
        error: "Command not found",
        message: `Command file not found: ${req.body.commandPath}`,
      });
    }

    console.error("Error executing command:", error);
    res.status(500).json({
      error: "Failed to execute command",
      message: error.message,
    });
  }
});

return router;
}
