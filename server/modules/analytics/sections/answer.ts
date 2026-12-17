/** One object of a house verb's answer, keyed as the verb printed it. */
export type Answer = Record<string, unknown>;

/** The key-by-key steps over one verb's answer; each throws one sentence naming the verb and the key. */
export type AnswerReader = {
  recordAt(answer: Answer, key: string): Answer;
  numberAt(answer: Answer, key: string): number;
  numberOrNullAt(answer: Answer, key: string): number | null;
  rowsAt<Row>(answer: Answer, key: string): Row[];
};

/** Used by the saving-mode and lean-context readers: a JSON object, not null and not a list. */
export function isRecord(value: unknown): value is Answer {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Used by the saving-mode and lean-context readers to narrow a house verb's answer at the edge. A key that is missing or of another
 * type throws `<command> answered without <key> of the type the screen reads`, which the area answers as a 502 with that sentence.
 */
export function answerReader(command: string): AnswerReader {
  const misshapen = (key: string): Error => new Error(`${command} answered without ${key} of the type the screen reads`);
  return {
    recordAt(answer, key) {
      const value = answer[key];
      if (!isRecord(value)) throw misshapen(key);
      return value;
    },
    numberAt(answer, key) {
      const value = answer[key];
      if (typeof value !== 'number') throw misshapen(key);
      return value;
    },
    numberOrNullAt(answer, key) {
      const value = answer[key];
      if (value === null) return null;
      if (typeof value !== 'number') throw misshapen(key);
      return value;
    },
    rowsAt<Row>(answer: Answer, key: string): Row[] {
      const value = answer[key];
      if (!Array.isArray(value) || !value.every(isRecord)) throw misshapen(key);
      // The verb is the one writer of a row's shape and the screen narrows what it draws: the reader's one unchecked step.
      return value as Row[];
    },
  };
}
