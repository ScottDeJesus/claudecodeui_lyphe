// ---------------------------
//----------------- AGENT LAUNCH CONTRACTS (CLIENT MIRROR) ------------
// Settings → Agents → Edit Agent Chains' view of the launch table: every shape it reads off `GET /api/agent-launch` and
// every change it sends back. The census mirrors what `~/.claude/scripts/launch-table show` prints,
// KEY FOR KEY and in that CLI's own snake_case — the relay (`server/modules/agent-launch/`) carries the
// CLI's one JSON object untouched, so a rename here is a field the panel quietly stops reading.
//
// A SIBLING of `src/shared/types.ts`, as `kanban-types.ts` is: that file is past 2000 lines and the
// house ceiling for a module is 300. Nothing here is computed on the client — a row's model, effort,
// lanes and `shim.current` are the Python seams' answers, drawn as they come.

//----------------- THE CENSUS ------------

/**
 * The vocabulary the table accepts, and the ONLY source of every choice list the panel draws.
 * The panel never spells `opus` or `xhigh` itself: a word the Python side adds arrives here first.
 * `sorter_models` and `tweak_models` are the model words the `sorter` and the `tweak` rows accept, each its own list.
 * `hunt_souls` is every soul that may wear a bug hunt (every generated shim but the planners); a table older than the hunt
 * rows does not carry it.
 * `diagnoser_models` is the model words the `diagnoser` row accepts; a table older than that row does not carry it.
 */
export type AgentLaunchChoices = {
  models: string[];
  efforts: string[];
  dactyl_models: string[];
  summarizer_models: string[];
  sorter_models: string[];
  tweak_models: string[];
  hunt_souls?: string[];
  diagnoser_models?: string[];
  /** The models the single session's row accepts. Optional: a CLI older than the row prints none. */
  single_models?: string[];
};

/**
 * The table's `[default]`, `[deepseek]`, `[dactyl]` and `[summarizer]` blocks — what a launch runs at when its row pins nothing.
 *
 * `effort` is keyed by every model in `choices.models`; a `null` value means no `--effort` flag is
 * passed for that model, so the CLI's own `effortLevel` (`census.cli_effort`) applies.
 * `deepseek_effort` is ONE house-wide word: on the DeepSeek side it wins over a soul's own effort.
 * `dactyl_model` (one of `choices.dactyl_models`) and `dactyl_effort` (one of `choices.efforts`) are the
 * two words every dactyl launches at; both are always set, because neither can be cleared.
 * `summarizer_model` (one of `choices.summarizer_models`) and `summarizer_effort` (one of `choices.efforts`) are the
 * two words that write a chat's compaction while Custom compaction is on; both are always set, for the same reason.
 * `summarizer_lines_effort` (one of `choices.efforts`) is the effort Tool calls in brief writes its lines at, always set.
 */
export type AgentLaunchDefaults = {
  model: string;
  effort: Record<string, string | null>;
  deepseek_effort: string;
  dactyl_model: string;
  dactyl_effort: string;
  summarizer_model: string;
  summarizer_effort: string;
  summarizer_lines_effort: string;
};

/**
 * One side of a lane: the model and effort a launch runs at when `when` holds.
 *
 * `when` is `always` for a lane with a single answer — a planner's own row in the launch table among
 * them — and `claude` / `deepseek` where the DeepSeek switch picks the side. `effort` is null when no
 * flag is passed.
 */
export type AgentLaunchSide = {
  when: string;
  model: string;
  effort: string | null;
};

/**
 * One door a row launches through, with the model and effort of every side of that door.
 *
 * `reach` says when a change to the row lands: `new-session` for the `agent` lane (an Agent call reads
 * its definition once per session), `next-launch` for every other lane. `note` is the Python side's
 * own sentence about the lane, or null when it has nothing to add.
 */
export type AgentLaunchLane = {
  lane: 'agent' | 'dispatcher' | 'chain' | 'sorter' | 'hunt' | 'rnd' | 'arete' | 'diagnosis';
  reach: 'new-session' | 'next-launch';
  note: string | null;
  sides: AgentLaunchSide[];
};

/**
 * What a soul's generated shim (`~/.claude/agents/<name>.md`) says for itself, against the row's values.
 * `effort` is null when the shim carries no `effort:` line; `current` is true when both words equal
 * the row's — false means the shims have not been regenerated since the table last changed.
 */
export type AgentLaunchShim = {
  model: string;
  effort: string | null;
  current: boolean;
};

/**
 * One row of the launch table: a soul, or one of the two rows a board card's walk launches at — the card sorter
 * (`kind: 'sorter'`) and the tweak builder (`kind: 'tweak'`), with no shim.
 *
 * `model` and `effort` are what the row RESOLVES to; `model_pinned` and `effort_pinned` say whether
 * the row's own table entry set them (a pin) or they came from `defaults`. Clearing a pin is sending
 * `null` in an `AgentLaunchRowChange`.
 *
 * THE SORTER'S AND THE TWEAK'S WORDS ARE NOT PINS: both rows always stand in the table, so neither word can be cleared
 * and `null` is refused. The sorter holds a model (one of `choices.sorter_models`) and an effort; the tweak holds a model
 * alone (one of `choices.tweak_models`), and its `effort` is read and never sent: the table's default for that model, or,
 * with `effort_pinned` true, Hephaestus's own effort pin, which the tweak launches at when its model is the one his row gives him.
 *
 * A HUNT ROW (`kind: 'hunt'`, named `hunt.<kind>`, no shim) is one of the five bug hunts. It holds `soul`, the soul that wears it
 * (one of `choices.hunt_souls`, always set), and an optional model: `model_pinned` false is a hunt riding the model the table gives
 * that soul, and `null` clears the pin. Its `effort` is read and never sent, by the tweak's own rule: the table's default for the
 * model, or, with `effort_pinned` true, its soul's own effort pin.
 *
 * AN R&D ROW (`kind: 'rnd'`, `rnd.scout` and `rnd.spike`, no shim) is the model and effort the scout and a spike launch at. Both
 * words are optional pins; the R&D place's settings sheet edits them (`src/modules/rnd/hooks/useRndLaunch.ts`), not this panel.
 *
 * A DIAGNOSER ROW (`kind: 'diagnoser'`, named `diagnoser`, no shim) is the model and effort Cerberus's diagnoser launches at.
 * Its words are not pins, as the sorter's are not: both always stand, and its model is one of `choices.diagnoser_models`.
 *
 * THE SINGLE ROW (`kind: 'single'`, named `single`, no shim) is the model and effort the one session of Usage-saving mode launches
 * at. Its words are not pins either: both always stand. `auto` is its alone: the automatic pick's rule.
 */
export type AgentLaunchRow = {
  name: string;
  kind: 'soul' | 'sorter' | 'tweak' | 'hunt' | 'rnd' | 'arete' | 'diagnoser' | 'single';
  /** A hunt row's wearer. Only a hunt row carries it. */
  soul?: string;
  description: string;
  model: string;
  model_pinned: boolean;
  effort: string | null;
  effort_pinned: boolean;
  lanes: AgentLaunchLane[];
  shim: AgentLaunchShim | null;
  /** The single row's alone: the automatic pick's rule, the launch table's `[single.auto]`. A design that names `at` files or more runs on `large`, a smaller one on `small`. */
  auto?: { at: number; large: string; small: string };
};

/**
 * What the shims' regeneration said after a write.
 *
 * `ran` is false when nothing needed regenerating or the table was a scratch
 * copy; `ok` is false when the generator failed — the write is kept either way. `said` is the
 * generator's last stdout line, or the tail of its error, at most 300 characters.
 */
export type AgentLaunchRegen = {
  ran: boolean;
  ok: boolean;
  said: string;
};

/**
 * One saved profile as the census lists it: a name as its owner typed it, when it was kept (UTC, to the second) and whether the
 * table now standing renders the same as the profile's text. More than one profile can be current.
 */
export type AgentLaunchProfile = {
  name: string;
  saved_at: string;
  current: boolean;
};

/**
 * The whole picture: the table's state, its defaults, one row per soul and one each for the card sorter and tweak builder, and — on the
 * census a write answers with — the regeneration.
 *
 * `state` is `file` for a table read off disk, `absent` when there is none, `malformed` when it could
 * not be read; the last two answer the SHIPPED values, and `problems` carries every sentence the
 * read had to say. `cli_effort` is the CLI's own `effortLevel`, or null.
 */
export type AgentLaunchCensus = {
  file: string;
  state: 'file' | 'absent' | 'malformed';
  problems: string[];
  choices: AgentLaunchChoices;
  defaults: AgentLaunchDefaults;
  cli_effort: string | null;
  rows: AgentLaunchRow[];
  regen: AgentLaunchRegen | null;
  /** Both optional: a CLI older than profiles prints neither. `profiles_problem` is the one sentence for a profiles file that could not be read, and then `profiles` is empty. */
  profiles?: AgentLaunchProfile[];
  profiles_problem?: string | null;
};

//----------------- WHAT THE WINDOW SENDS ------------

/**
 * A change to one row's own pins. A field left out is untouched; a word pins it; `null` clears the
 * pin, so the row falls back to the defaults (the panel's "Default" choice). `soul` is a hunt row's alone: the soul
 * that wears the hunt from its next sitting, which cannot be cleared.
 */
export type AgentLaunchRowChange = { model?: string | null; effort?: string | null; soul?: string };

/**
 * A change to the table's defaults. `effort` names one or more models: a word sets that model's
 * default effort, `null` removes it (no `--effort` flag, so the CLI's own applies). `dactyl_model` and
 * `dactyl_effort` set the dactyl's two words, and `summarizer_model` and `summarizer_effort` the summarizer's;
 * none of the four can be cleared.
 */
export type AgentLaunchDefaultsChange = {
  model?: string;
  effort?: Record<string, string | null>;
  deepseek_effort?: string;
  dactyl_model?: string;
  dactyl_effort?: string;
  summarizer_model?: string;
  summarizer_effort?: string;
  summarizer_lines_effort?: string;
};
