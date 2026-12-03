import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DecoyEntry,
  Difficulty,
  QuestionBankEntry,
  QuestionBankService,
} from './types';
import {
  hasFieldErrors,
  normalizeNumericValue,
  parseStrictInteger,
  validateQuestionEntry,
} from './validation';

interface QuestionRow {
  id: number;
  body: string;
  difficulty: Difficulty;
}

interface AnswerKeyRow {
  question_id: number;
  answer: string;
}

function formatSupabaseError(
  error: { code?: string; message: string },
  context?: { id?: number; all?: boolean },
): string {
  if (error.code === '23505' && context?.id !== undefined) {
    return `Question #${context.id} already exists.`;
  }
  if (error.code === '23503' && context?.all) {
    return 'Cannot delete all questions because generated grids or claims still reference them.';
  }
  if (error.code === '23503' && context?.id !== undefined) {
    return `Cannot delete Question #${context.id} because it is already referenced by generated grids or claims.`;
  }
  if (error.code === '42501') {
    return 'Permission denied. Sign in as an admin to modify the Question Bank.';
  }
  return error.message;
}

/**
 * Supabase implementation of the Round 1 Question Bank service.
 * Targets r1_questions and r1_answer_key per supabase/HANDOFF.md.
 */
export function createSupabaseQuestionBankService(
  supabase: SupabaseClient,
): QuestionBankService {
  async function listDecoys(): Promise<DecoyEntry[]> {
    const { data, error } = await supabase
      .from('r1_decoys')
      .select('id, value');

    if (error) {
      throw new Error(formatSupabaseError(error));
    }
    return (data ?? []) as DecoyEntry[];
  }

  async function listQuestions(): Promise<QuestionBankEntry[]> {
    const [questionsRes, answersRes] = await Promise.all([
      supabase
        .from('r1_questions')
        .select('id, body, difficulty')
        .order('id', { ascending: true }),
      supabase.from('r1_answer_key').select('question_id, answer'),
    ]);

    if (questionsRes.error) {
      throw new Error(formatSupabaseError(questionsRes.error));
    }
    if (answersRes.error) {
      throw new Error(formatSupabaseError(answersRes.error));
    }

    const answerMap = new Map<number, string>();
    for (const row of (answersRes.data ?? []) as AnswerKeyRow[]) {
      answerMap.set(row.question_id, row.answer);
    }

    return ((questionsRes.data ?? []) as QuestionRow[]).map((q) => ({
      id: q.id,
      body: q.body,
      difficulty: q.difficulty,
      answer: answerMap.get(q.id) ?? '',
    }));
  }

  async function createQuestion(
    entry: QuestionBankEntry,
  ): Promise<QuestionBankEntry> {
    const canonicalAnswer = parseStrictInteger(entry.answer);
    const cleanEntry: QuestionBankEntry = {
      id: entry.id,
      body: entry.body.trim(),
      difficulty: entry.difficulty,
      answer: canonicalAnswer ?? entry.answer.trim(),
    };

    const [existing, decoys] = await Promise.all([listQuestions(), listDecoys()]);
    const fieldErrors = validateQuestionEntry(
      cleanEntry,
      existing,
      'create',
      decoys,
    );
    if (hasFieldErrors(fieldErrors)) {
      const firstError =
        Object.values(fieldErrors).find(Boolean) ?? 'Invalid question entry.';
      throw new Error(firstError);
    }

    const { error: qErr } = await supabase.from('r1_questions').insert({
      id: cleanEntry.id,
      body: cleanEntry.body,
      difficulty: cleanEntry.difficulty,
    });

    if (qErr) {
      throw new Error(formatSupabaseError(qErr, { id: cleanEntry.id }));
    }

    const { error: aErr } = await supabase.from('r1_answer_key').insert({
      question_id: cleanEntry.id,
      answer: cleanEntry.answer,
    });

    if (aErr) {
      await supabase.from('r1_questions').delete().eq('id', cleanEntry.id);
      throw new Error(formatSupabaseError(aErr, { id: cleanEntry.id }));
    }

    return cleanEntry;
  }

  async function updateQuestion(
    entry: QuestionBankEntry,
  ): Promise<QuestionBankEntry> {
    const canonicalAnswer = parseStrictInteger(entry.answer);
    const cleanEntry: QuestionBankEntry = {
      id: entry.id,
      body: entry.body.trim(),
      difficulty: entry.difficulty,
      answer: canonicalAnswer ?? entry.answer.trim(),
    };

    const [existing, decoys] = await Promise.all([listQuestions(), listDecoys()]);
    const fieldErrors = validateQuestionEntry(
      cleanEntry,
      existing,
      'edit',
      decoys,
    );
    if (hasFieldErrors(fieldErrors)) {
      const firstError =
        Object.values(fieldErrors).find(Boolean) ?? 'Invalid question entry.';
      throw new Error(firstError);
    }

    const { data: updatedRows, error: qErr } = await supabase
      .from('r1_questions')
      .update({
        body: cleanEntry.body,
        difficulty: cleanEntry.difficulty,
      })
      .eq('id', cleanEntry.id)
      .select('id');

    if (qErr) {
      throw new Error(formatSupabaseError(qErr, { id: cleanEntry.id }));
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error(`Question #${cleanEntry.id} was not found.`);
    }

    const { error: aErr } = await supabase.from('r1_answer_key').upsert(
      {
        question_id: cleanEntry.id,
        answer: cleanEntry.answer,
      },
      { onConflict: 'question_id' },
    );

    if (aErr) {
      throw new Error(formatSupabaseError(aErr, { id: cleanEntry.id }));
    }

    return cleanEntry;
  }

  async function bulkUpsertQuestions(
    entries: QuestionBankEntry[],
  ): Promise<QuestionBankEntry[]> {
    if (entries.length === 0) return [];

    const [existing, decoys] = await Promise.all([listQuestions(), listDecoys()]);
    const batchIds = new Set(entries.map((e) => e.id));
    const decoySet = new Set(decoys.map((d) => normalizeNumericValue(d.value)));
    const seenAnswers = new Map<string, number>();

    for (const q of existing) {
      if (!batchIds.has(q.id)) {
        const norm = normalizeNumericValue(q.answer);
        if (norm) seenAnswers.set(norm, q.id);
      }
    }

    const cleaned: QuestionBankEntry[] = [];
    for (const entry of entries) {
      if (!Number.isInteger(entry.id) || entry.id <= 0) {
        throw new Error(`Invalid question number: ${entry.id}.`);
      }
      const body = entry.body.trim();
      if (!body) {
        throw new Error(`Question #${entry.id} text cannot be empty.`);
      }
      const canonicalAnswer = parseStrictInteger(entry.answer);
      if (canonicalAnswer === null) {
        throw new Error(
          `Question #${entry.id} answer "${entry.answer}" must be an integer.`,
        );
      }
      if (decoySet.has(canonicalAnswer)) {
        throw new Error(
          `Question #${entry.id} answer (${canonicalAnswer}) matches an existing decoy.`,
        );
      }
      const conflictId = seenAnswers.get(canonicalAnswer);
      if (conflictId !== undefined && conflictId !== entry.id) {
        throw new Error(
          `Question #${entry.id} duplicates Question #${conflictId}'s answer (${canonicalAnswer}).`,
        );
      }
      seenAnswers.set(canonicalAnswer, entry.id);

      cleaned.push({
        id: entry.id,
        body,
        difficulty: entry.difficulty,
        answer: canonicalAnswer,
      });
    }

    const { error: qErr } = await supabase.from('r1_questions').upsert(
      cleaned.map(({ id, body, difficulty }) => ({ id, body, difficulty })),
      { onConflict: 'id' },
    );

    if (qErr) {
      throw new Error(formatSupabaseError(qErr));
    }

    const { error: aErr } = await supabase.from('r1_answer_key').upsert(
      cleaned.map(({ id, answer }) => ({ question_id: id, answer })),
      { onConflict: 'question_id' },
    );

    if (aErr) {
      throw new Error(formatSupabaseError(aErr));
    }

    return cleaned;
  }

  async function deleteQuestion(id: number): Promise<void> {
    const { error } = await supabase.from('r1_questions').delete().eq('id', id);

    if (error) {
      throw new Error(formatSupabaseError(error, { id }));
    }
  }

  async function deleteAllQuestions(): Promise<void> {
    const { error } = await supabase
      .from('r1_questions')
      .delete()
      .not('id', 'is', null);

    if (error) {
      throw new Error(formatSupabaseError(error, { all: true }));
    }
  }

  return {
    listQuestions,
    createQuestion,
    updateQuestion,
    bulkUpsertQuestions,
    deleteQuestion,
    deleteAllQuestions,
  };
}
