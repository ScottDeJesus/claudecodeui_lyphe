import { kanbanCardsDb, kanbanIdsDb, kanbanQuestionsDb } from '@/modules/database/index.js';
import type { KanbanDecision, KanbanQuestion, KanbanWriteContext } from '@/shared/kanban-types.js';
import { AppError } from '@/shared/utils.js';

import { requireCardRow } from './kanban-cards.guards.js';
import { writeKanban } from './kanban-write.service.js';

/** A question that is not there is a 404, and this is the one place that sentence is written. */
function questionNotFound(questionId: string): AppError {
  return new AppError(`No kanban question with id "${questionId}".`, {
    code: 'KANBAN_QUESTION_NOT_FOUND',
    statusCode: 404,
  });
}

/** A question already answered or already advised takes no advice. Advice never rewrites an answer or earlier advice. */
function questionSettled(questionId: string): AppError {
  return new AppError(`Kanban question "${questionId}" is answered or already carries a recommendation.`, {
    code: 'KANBAN_QUESTION_SETTLED',
    statusCode: 409,
  });
}

/** A question with no words is not a question: the caller gets a 400, not an empty row in a drawer. */
function requireQuestionText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new AppError('A question needs its text.', {
      code: 'KANBAN_QUESTION_TEXT_REQUIRED',
      statusCode: 400,
    });
  }
  return trimmed;
}

/**
 * The choices a question offers, as a JSON array of strings.
 *
 * Blank members are dropped rather than kept: an option with no words is not a choice, and the
 * panel draws one row per member. Nothing is de-duplicated — two options that read the same are
 * the author's business, and silently merging them would answer a question differently from how
 * it was asked.
 */
function requireOptions(options: string[]): string[] {
  return options.filter((option) => typeof option === 'string' && option.trim().length > 0);
}

/** The choices a caller selected, kept exactly as strings — a selected member is never empty. */
function requireSelection(selected: string[]): string[] {
  return selected.filter((choice) => typeof choice === 'string' && choice.trim().length > 0);
}

/** One question, when the id is known to name one. */
function requireQuestion(questionId: string): KanbanQuestion {
  const question = kanbanQuestionsDb.getQuestion(questionId);
  if (!question) throw questionNotFound(questionId);
  return question;
}

/**
 * The questions a card asks, and the decisions it records, answered or noted.
 *
 * EVERY write here goes through `writeKanban` — no verb in this file opens a transaction, appends
 * an audit row or sends a frame — and every one threads `context?.actor` into the seam, so an
 * audit row's actor is the caller's own (the dispatcher and the intake door pass theirs; a route
 * passes none, and its row reads `'operator'`) without a signature moving. A verb that needs two
 * writes to be atomic does both inside ONE `mutate` callback.
 *
 * Consumers: `routes/detail.routes.ts`, `kanban-cards.service.ts`'s `getCard`, and the barrel,
 * which is how any in-process caller reaches the same verbs.
 */
export const kanbanQuestionsService = {
  /**
   * Asks one question on a card, and puts a To Do card into the `questions` status with it.
   *
   * The question and the status change are ONE `mutate` callback — one transaction, one event, one
   * frame — because they are one fact: a card that has just asked something is waiting on an
   * answer, and a card that asked without moving would sit in To Do looking ready. The move keeps
   * the card's `sort_order`: a question is not a place in the lane, and restacking the card here
   * would move it every time somebody asked it something.
   */
  addQuestion(
    cardId: string,
    input: {
      text: string;
      options?: string[];
      multi?: boolean;
      otherOn?: boolean;
      /** The answer the asker recommends: one of `options`, or the answer in words when there are none. */
      recommended?: string | undefined;
      /** Plain words: what the problem is, and what choosing the recommendation does. */
      why?: string | undefined;
    },
    context?: KanbanWriteContext
  ): KanbanQuestion {
    const text = requireQuestionText(input.text);
    const options = requireOptions(input.options ?? []);
    // Read before the write: it is the 404 for a card that is not there, and the board the audit
    // row has to name. Read again inside the transaction below, which is where it decides anything.
    const card = requireCardRow(cardId);

    return writeKanban(
      {
        kind: 'question.added',
        cardId,
        boardId: card.board_id,
        actor: context?.actor,
        payload: { text },
      },
      () => {
        const current = requireCardRow(cardId);

        const question = kanbanQuestionsDb.insertQuestion({
          id: kanbanIdsDb.mintId('q'),
          cardId,
          text,
          multi: input.multi ?? false,
          options,
          otherOn: input.otherOn ?? false,
          recommended: input.recommended?.trim() ?? '',
          why: input.why?.trim() ?? '',
        });

        if (current.status === 'todo') {
          kanbanCardsDb.setStatusAndOrder({
            id: cardId,
            status: 'questions',
            sortOrder: current.sort_order,
          });
        }

        return question;
      }
    );
  },

  /**
   * Puts the asker's advice on a question that was asked without it. This is how questions asked before advice was
   * required get one.
   *
   * The dispatcher has already checked the advice against the rule a new ask's advice passes. This verb owns only
   * the question's state: an answered or already-advised question is a 409, and the UPDATE's WHERE checks that
   * again inside the transaction. One row, one `question.recommended` event, one frame, so an open drawer redraws
   * the question the same way it redraws an answer.
   */
  recommendQuestion(
    questionId: string,
    input: { recommended: string; why: string },
    context?: KanbanWriteContext
  ): KanbanQuestion {
    const question = requireQuestion(questionId);
    const recommended = input.recommended.trim();
    const why = input.why.trim();
    if (recommended.length === 0 || why.length === 0) {
      throw new AppError('A recommendation needs its answer and its why.', {
        code: 'KANBAN_QUESTION_ADVICE_REQUIRED',
        statusCode: 400,
      });
    }
    if (question.answered || question.recommended) throw questionSettled(questionId);
    const card = requireCardRow(question.cardId);

    return writeKanban(
      {
        kind: 'question.recommended',
        cardId: question.cardId,
        boardId: card.board_id,
        actor: context?.actor,
        payload: { questionId, recommended },
      },
      () => {
        if (!kanbanQuestionsDb.recommendQuestion({ id: questionId, recommended, why })) {
          throw questionSettled(questionId);
        }
        return requireQuestion(questionId);
      }
    );
  },

  /**
   * Answers one question, and writes the decision the answer became.
   *
   * Both writes are in ONE `mutate` callback: an answered question and its decision are one fact,
   * and a decision that outlived a rolled-back answer would be a card whose history says it chose
   * something it never answered. The decision keeps the question's own words, so the history still
   * reads correctly after the question is edited or the card is re-imported.
   */
  answerQuestion(
    questionId: string,
    input: { selected: string[]; other?: string },
    context?: KanbanWriteContext
  ): KanbanQuestion {
    const question = requireQuestion(questionId);
    const selected = requireSelection(input.selected);
    const other = input.other ?? '';
    const card = requireCardRow(question.cardId);

    return writeKanban(
      {
        kind: 'question.answered',
        cardId: question.cardId,
        boardId: card.board_id,
        actor: context?.actor,
        payload: { questionId, selected },
      },
      () => {
        // The update is the existence check: false means the question was not there after all.
        if (!kanbanQuestionsDb.answerQuestion({ id: questionId, selected, other })) {
          throw questionNotFound(questionId);
        }

        kanbanQuestionsDb.insertDecision({
          id: kanbanIdsDb.mintId('d'),
          cardId: question.cardId,
          questionId,
          question: question.text,
          choice: selected,
          tags: [],
        });

        return requireQuestion(questionId);
      }
    );
  },

  /**
   * Notes one decision that no question asked for: a choice taken for the operator and said, so his
   * record of a card reads the same whether he answered or the choice was made for him.
   *
   * One row, one `decision.noted` event, one frame. There is no question id, because there was no
   * question; the row keeps the words the caller gave for both the question and the choice.
   */
  noteDecision(
    cardId: string,
    input: { question: string; choice: string },
    context?: KanbanWriteContext
  ): KanbanDecision {
    const question = input.question.trim();
    const choice = input.choice.trim();
    if (question.length === 0 || choice.length === 0) {
      throw new AppError('A noted decision needs its question and its choice.', {
        code: 'KANBAN_DECISION_TEXT_REQUIRED',
        statusCode: 400,
      });
    }
    // Read before the write, for the same reason as addQuestion: the 404, and the board the audit row names.
    const card = requireCardRow(cardId);

    return writeKanban(
      {
        kind: 'decision.noted',
        cardId,
        boardId: card.board_id,
        actor: context?.actor,
        payload: (decision) => ({ decision_id: decision.id }),
      },
      () =>
        kanbanQuestionsDb.insertDecision({
          id: kanbanIdsDb.mintId('d'),
          cardId,
          questionId: null,
          question,
          choice: [choice],
          tags: [],
        })
    );
  },
};

/** What `routes/detail.routes.ts` and `kanban.module.ts` take hold of. */
export type KanbanQuestionsService = typeof kanbanQuestionsService;
