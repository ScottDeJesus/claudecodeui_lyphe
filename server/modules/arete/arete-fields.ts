/**
 * The field readers of an Arete line's picture (`arete-state.service.ts`, `arete-line-fields.ts`): each takes a value and the
 * path it sits at, and answers it typed or throws a PictureFieldError naming that path. The reader that calls them says which
 * document the path is of.
 */

export type Fields = Record<string, unknown>;

/** A field of the document is not what the contract says; the message names its path and what it should have been. */
export class PictureFieldError extends Error {}

function refuse(path: string, expected: string): never {
  throw new PictureFieldError(`${path} is not ${expected}`);
}

export function record(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) refuse(path, 'an object');
  return value as Fields;
}

export function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) refuse(path, 'a list');
  return value;
}

export function text(value: unknown, path: string): string {
  if (typeof value !== 'string') refuse(path, 'text');
  return value;
}

export function textList(value: unknown, path: string): string[] {
  return list(value, path).map((entry, at) => text(entry, `${path}[${at}]`));
}

export function textOrNull(value: unknown, path: string): string | null {
  return value === null ? null : text(value, path);
}

export function nothing(value: unknown, path: string): null {
  if (value !== null) refuse(path, 'null');
  return null;
}

export function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') refuse(path, 'true or false');
  return value;
}

export function count(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) refuse(path, 'a whole count');
  return value;
}

export function oneOf<T extends string>(value: unknown, words: readonly T[], path: string): T {
  const word = words.find((candidate) => candidate === value);
  if (word === undefined) refuse(path, `one of ${words.join(', ')}`);
  return word;
}

export function orNull<T>(value: unknown, path: string, read: (value: unknown, path: string) => T): T | null {
  return value === null ? null : read(value, path);
}
