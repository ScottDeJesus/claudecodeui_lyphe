import express from 'express';

import type { AgentLaunchDefaultsChange, AgentLaunchResult, AgentLaunchRowChange } from '@/shared/types.js';

import type { AgentLaunchService } from './agent-launch.service.js';

/**
 * A row's name as the CLI takes one: a soul's slug, `sorter` or `tweak`, the shape `~/.claude/agents/<name>.md`
 * and the table's `[soul.<slug>]` share, a hunt row, `hunt.<kind>`, an R&D row, `rnd.<kind>`, or an Arete row, `arete.<kind>`. It is NOT a whitelist of the souls that exist — a new soul
 * must not need an edit here — and the CLI answers a name it does not know in its own sentence.
 */
const ROW_NAME = /^(?:(?:hunt|rnd|arete)\.)?[a-z][a-z0-9_]{0,63}$/;

/**
 * What a model word, an effort word or a model key may look like. This is a TOKEN fence and not the
 * vocabulary — which words the table accepts is Python's to say, and it says so in a sentence the
 * window shows. The fence exists because these strings become argv, and a word that begins with `-`
 * would be read by the CLI's parser as one of its own flags instead of as this flag's value.
 */
const WORD = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/**
 * How many models one `effort` map may name. Every entry becomes argv, and the table's vocabulary has
 * a handful of models, so this is a generous transport bound, not the vocabulary: without one, a body
 * of tens of thousands of shape-valid keys would overrun the OS's argv limit and be answered as a CLI
 * that could not be asked, blaming the CLI for the caller's body.
 */
const EFFORT_MAP_MAX_ENTRIES = 16;

/**
 * How long a profile's name may be on the wire. A transport bound, not the naming rule: the CLI keeps its own, shorter
 * limit and its own sentences, and a name the route lets through that the CLI dislikes is refused there, in the CLI's words.
 */
const PROFILE_NAME_MAX_CHARS = 200;

/** A failed call's status by reason. A refusal is the operator's own mistake, so it is a 4xx and never a server fault. */
const STATUS_FOR_FAULT: Record<Extract<AgentLaunchResult<never>, { ok: false }>['reason'], number> = {
  refused: 400,       // the CLI said no, in a sentence: an unknown name or word, a write over a malformed table
  unreachable: 503,   // the CLI is not on this host, was cut, or crashed before it answered
  unreadable: 502,    // the CLI answered, and not with the object its contract promises
};

/** What a body's parse came to: the typed change the service takes, or the route's own sentence for the 400. */
type Parsed<T> = { change: T } | { error: string };

/** A plain JSON object, as opposed to an array, a scalar or nothing at all. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The first key of `body` outside `allowed`, or null. A misspelt key is refused rather than dropped without a word. */
function unknownKey(body: Record<string, unknown>, allowed: readonly string[]): string | null {
  return Object.keys(body).find((key) => !allowed.includes(key)) ?? null;
}

/**
 * Whether `text` holds a C0 or C1 control character (U+0000-U+001F, U+007F-U+009F) or a lone UTF-16 surrogate. A NUL cannot ride argv,
 * the rest cannot be part of a one-line name, and a lone surrogate would reach the CLI as U+FFFD: a name other than the one sent.
 */
function hasUnsendableCharacter(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) || (code >= 0xd800 && code <= 0xdfff)) return true;
  }
  return false;
}

/**
 * A profile route's body — `{ name: string }`, and for a save `{ name: string, replace?: boolean }`. Only the transport is held
 * here (a string of 1 to PROFILE_NAME_MAX_CHARS characters, no control character, no lone surrogate); what makes a name good is the CLI's to say.
 */
function parseProfileRequest(body: unknown, takesReplace: boolean): Parsed<{ name: string; replace: boolean }> {
  if (!isRecord(body)) return { error: 'the body must be a JSON object' };
  const fields = takesReplace ? ['name', 'replace'] : ['name'];
  const stray = unknownKey(body, fields);
  if (stray !== null) {
    return { error: `\`${stray.slice(0, 64)}\` is not a field of this request; it takes ${fields.join(' and ')}` };
  }
  const { name, replace } = body;
  if (typeof name !== 'string' || name.length < 1 || name.length > PROFILE_NAME_MAX_CHARS || hasUnsendableCharacter(name)) {
    return { error: `\`name\` must be text of 1 to ${PROFILE_NAME_MAX_CHARS} characters with no control character or lone surrogate` };
  }
  if (replace !== undefined && typeof replace !== 'boolean') return { error: '`replace` must be true or false' };
  return { change: { name, replace: replace === true } };
}

/** A row's body — `{ model?: string | null, effort?: string | null, soul?: string }` — with at least one field. */
function parseRowChange(body: unknown): Parsed<AgentLaunchRowChange> {
  if (!isRecord(body)) return { error: 'the body must be a JSON object' };
  const stray = unknownKey(body, ['model', 'effort', 'soul']);
  if (stray !== null) return { error: `\`${stray.slice(0, 64)}\` is not a field of a row; a row takes model, effort and soul` };
  const change: AgentLaunchRowChange = {};
  for (const field of ['model', 'effort'] as const) {
    const value = body[field];
    if (value === undefined) continue;
    // `null` is "clear this pin": the row falls back to the table's defaults.
    if (value !== null && (typeof value !== 'string' || !WORD.test(value))) {
      return { error: `\`${field}\` must be a word, or null to clear the pin` };
    }
    change[field] = value;
  }
  const soul = body.soul;
  if (soul !== undefined) {
    if (typeof soul !== 'string' || !WORD.test(soul)) {
      return { error: "`soul` must be a soul's name; a hunt's soul cannot be cleared" };
    }
    change.soul = soul;
  }
  if (Object.keys(change).length === 0) return { error: 'name at least one of model, effort and soul' };
  return { change };
}

/**
 * The defaults' body — `{ model?: string, effort?: { [model]: string | null }, deepseek_effort?: string,
 * dactyl_model?: string, dactyl_effort?: string, summarizer_model?: string, summarizer_effort?: string,
 * summarizer_lines_effort?: string }` — with at
 * least one field. The dactyl's two and the summarizer's three are words and cannot be cleared, so there is no `null`
 * for them here; the CLI says which words it accepts.
 */
function parseDefaultsChange(body: unknown): Parsed<AgentLaunchDefaultsChange> {
  if (!isRecord(body)) return { error: 'the body must be a JSON object' };
  const stray = unknownKey(body, [
    'model', 'effort', 'deepseek_effort', 'dactyl_model', 'dactyl_effort', 'summarizer_model', 'summarizer_effort', 'summarizer_lines_effort',
  ]);
  if (stray !== null) {
    return {
      error: `\`${stray.slice(0, 64)}\` is not a field of the defaults; they take model, effort, deepseek_effort, dactyl_model, dactyl_effort, summarizer_model, summarizer_effort and summarizer_lines_effort`,
    };
  }
  const change: AgentLaunchDefaultsChange = {};
  for (const field of ['model', 'deepseek_effort', 'dactyl_model', 'dactyl_effort', 'summarizer_model', 'summarizer_effort', 'summarizer_lines_effort'] as const) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !WORD.test(value)) return { error: `\`${field}\` must be a word` };
    change[field] = value;
  }
  if (body.effort !== undefined) {
    if (!isRecord(body.effort)) return { error: '`effort` must map a model to an effort word, or to null for no effort flag' };
    const entries = Object.entries(body.effort);
    if (entries.length > EFFORT_MAP_MAX_ENTRIES) {
      return { error: `\`effort\` names ${entries.length} models; a map takes at most ${EFFORT_MAP_MAX_ENTRIES}` };
    }
    const efforts: Record<string, string | null> = {};
    for (const [model, effort] of entries) {
      if (!WORD.test(model) || (effort !== null && (typeof effort !== 'string' || !WORD.test(effort)))) {
        return { error: '`effort` must map a model to an effort word, or to null for no effort flag' };
      }
      efforts[model] = effort;
    }
    // An empty map changes nothing, so it is no field of the body.
    if (Object.keys(efforts).length > 0) change.effort = efforts;
  }
  if (Object.keys(change).length === 0) {
    return { error: 'name at least one of model, effort, deepseek_effort, dactyl_model, dactyl_effort, summarizer_model and summarizer_effort' };
  }
  return { change };
}

/**
 * One answer, written: the census itself, or the CLI's own sentence under the status its reason earns.
 * The sentence travels UNTOUCHED — it is the answer, and the window shows it as it stands.
 */
function emit(response: express.Response, answer: AgentLaunchResult<Record<string, unknown>>): void {
  if (answer.ok) {
    response.json(answer.value);
    return;
  }
  response.status(STATUS_FOR_FAULT[answer.reason]).json({ error: answer.message });
}

/**
 * The launch table's routes. Auth is the mount's `authenticateToken`, in `server/index.ts`.
 *
 * These handlers check the SHAPE of what arrives and translate it, and do nothing else: no file is
 * opened here, no vocabulary is held here, and no word reaches the CLI without first being held to a
 * token shape. The service owns the one transport, and it is a process — the CLI itself. A PUT answers
 * with the census the CLI printed after its write, read back off the table, never with the input.
 */
export function createAgentLaunchRouter(
  dependencies: Pick<AgentLaunchService, 'census' | 'setRow' | 'setDefaults' | 'saveProfile' | 'loadProfile' | 'deleteProfile'>,
): express.Router {
  const router = express.Router();

  /** One relayed question. A handler that answers itself — a malformed name or body — does so before calling this. */
  const relay = (operation: () => Promise<AgentLaunchResult<Record<string, unknown>>>): express.RequestHandler =>
    async (_request, response, next) => {
      try {
        emit(response, await operation());
      } catch (error) {
        // The service resolves every fault it can name, so reaching here means something this lane
        // has no word for. It belongs to the app's error handler, not to a body of our own.
        next(error);
      }
    };

  /** The whole census the window reads: the defaults, one row per soul, the card sorter and the tweak builder, each row's lanes and the five bug hunts. */
  router.get('/', relay(() => dependencies.census()));

  /** Pin or clear one row's model and effort, or set a hunt row's soul. */
  router.put('/rows/:name', (request, response, next) => {
    // `params` is the repeated-parameter dictionary, so a value here is a string OR an array of
    // them; this route names one row, and anything that is not one string names no row.
    const name = request.params.name;
    if (typeof name !== 'string' || !ROW_NAME.test(name)) {
      response.status(400).json({ error: 'a row name is lowercase letters, digits and underscores, beginning with a letter, optionally after `hunt.`, `rnd.` or `arete.`' });
      return;
    }
    const parsed = parseRowChange(request.body);
    if ('error' in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }
    void relay(() => dependencies.setRow(name, parsed.change))(request, response, next);
  });

  /** Change the table's defaults: the default model, each model's default effort, the DeepSeek effort, the dactyl's and the summarizer's model and effort. */
  router.put('/defaults', (request, response, next) => {
    const parsed = parseDefaultsChange(request.body);
    if ('error' in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }
    void relay(() => dependencies.setDefaults(parsed.change))(request, response, next);
  });

  // A profile's name rides in the body and never in the path: it is free text, and a path would carry it into the URL.

  /** Keep the table as it stands under a name; `replace: true` takes a name already kept. */
  router.put('/profiles', (request, response, next) => {
    const parsed = parseProfileRequest(request.body, true);
    if ('error' in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }
    void relay(() => dependencies.saveProfile(parsed.change.name, parsed.change.replace))(request, response, next);
  });

  /** Write a kept profile over the launch table. */
  router.post('/profiles/load', (request, response, next) => {
    const parsed = parseProfileRequest(request.body, false);
    if ('error' in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }
    void relay(() => dependencies.loadProfile(parsed.change.name))(request, response, next);
  });

  /** Forget a kept profile. */
  router.post('/profiles/delete', (request, response, next) => {
    const parsed = parseProfileRequest(request.body, false);
    if ('error' in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }
    void relay(() => dependencies.deleteProfile(parsed.change.name))(request, response, next);
  });

  return router;
}
