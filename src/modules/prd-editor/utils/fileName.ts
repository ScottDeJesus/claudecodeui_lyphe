const INVALID_FILE_NAME_CHARACTERS = /[<>:"/\\|?*]/g;
const PRD_EXTENSION_PATTERN = /\.(txt|md)$/i;

/** The extension a new PRD, or a typed name with none, is given. */
export const DEFAULT_PRD_EXTENSION = '.txt';

export function sanitizeFileName(value: string): string {
  return value.replace(INVALID_FILE_NAME_CHARACTERS, '');
}

export function stripPrdExtension(value: string): string {
  return value.replace(PRD_EXTENSION_PATTERN, '');
}

/** The PRD extension a name ends with, exactly as written (".md", ".TXT"), or null when it carries none. */
export function prdExtensionOf(value: string): string | null {
  return PRD_EXTENSION_PATTERN.exec(value)?.[0] ?? null;
}

/**
 * A name typed with its own .txt/.md is kept as typed; one without is given `extension`, which is the opened
 * file's extension so an opened spec.md saved under its own name stays spec.md, not a new spec.txt beside it.
 */
export function ensurePrdExtension(value: string, extension: string = DEFAULT_PRD_EXTENSION): string {
  return PRD_EXTENSION_PATTERN.test(value) ? value : `${value}${extension}`;
}

export function createDefaultPrdName(date: Date): string {
  const isoDate = date.toISOString().split('T')[0];
  return `prd-${isoDate}`;
}
