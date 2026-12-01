//----------------- RULES CONTRACTS ------------
// The shapes the Rules screen's lane puts on a wire: the rules written in the three shelves, the doc store's rule rows and the hook
// manifest's registrations with the rules each hook enforces. A file of its own because `types.ts` is past the house ceiling. JSON is camelCase on every wire, and
// nothing here is server-only: the whole contract reaches the browser.

/** A rule row of the doc store, as `docstore list --kind rule` names it: its package `{ repo, path, name }` is spread flat. */
export type DocstoreRule = {
  token: string;
  title: string;
  repo: string;
  packagePath: string;
  packageName: string;
  governs: string[];
};

/** One rule row read whole (`docstore get`): its text, and when it was last written (`null` when the store has no time for it). */
export type DocstoreRuleBody = DocstoreRule & { body: string; updatedAt: string | null };

/**
 * One registration of HOOKS.toml. `hook` is the hook file relative to the manifest's folder, or the whole command when the command
 * names no file there; `summary` is the first line of that file's opening docstring, `null` when it is not a readable `.py`.
 */
export type HookRow = {
  command: string;
  hook: string;
  matcher: string | null;
  timeout: number | null;
  summary: string | null;
};

/** One `[[event]]` of the manifest with its rows, in the manifest's order. */
export type HookEvent = { name: string; rows: HookRow[] };

/**
 * A rule one hook enforces, as ~/.claude/hooks/HOOK_RULES.toml names it, resolved against the shelves and the store. A written rule
 * is named by its shelf and title, and ruleId is the id it carries now; a store rule is named by token, and title is its row's
 * title. A null there is a broken link: the name went stale (a heading renamed, a row retired), and the screen shows it as one.
 */
export type HookRuleLink =
  | { kind: 'written'; source: RuleSourceId; title: string; ruleId: string | null }
  | { kind: 'docstore'; token: string; title: string | null };

/** One entry of an operator-owned list a hook holds: the entry, and what is said in its place (null: leave it out). */
export type HookListEntry = { entry: string; instead: string | null };

/**
 * One hook file's links (the file as HookRow.hook names it): the rules it enforces and, when it holds one, its list, read-only.
 * listError is the sentence of a list the link file names but that could not be read (then list is null); the other links stand.
 */
export type HookLinks = { hook: string; rules: HookRuleLink[]; list: HookListEntry[] | null; listError: string | null };

export type RuleSourceId = 'claude' | 'rules' | 'requirements';

/** One removable entry of a shelf, as the grammar in `modules/rules/rule-units.ts` cuts it. */
export type WrittenRule = { id: string; title: string; text: string; lines: number };

export type WrittenRuleSource = { id: RuleSourceId; path: string; missing: boolean; rules: WrittenRule[] };
