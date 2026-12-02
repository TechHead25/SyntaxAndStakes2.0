import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Difficulty,
  QuestionBankEntry,
  QuestionBankService,
} from "./types";
import { hasFieldErrors, validateQuestionEntry } from "./validation";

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
  context?: { id?: number }
): string {
  if (error.code === "23505" && context?.id !== undefined) {
    return `Question #${context.id} already exists.`;
  }
  if (error.code === "23503" && context?.id !== undefined) {
    return `Cannot delete Question #${context.id} because it is already referenced by generated grids or claims.`;
  }
  if (error.code === "42501") {
    return "Permission denied. Sign in as an admin to modify the Question Bank.";
  }
  return error.message;
}

/**
 * Supabase implementation of the Round 1 Question Bank service.
 * Targets r1_questions and r1_answer_key per supabase/HANDOFF.md.
 */
export function createSupabaseQuestionBankService(
  supabase: SupabaseClient
): QuestionBankService {
  async function listQuestions(): Promise<QuestionBankEntry[]> {
    const [questionsRes, answersRes] = await Promise.all([
      supabase
        .from("r1_questions")
        .select("id, body, difficulty")
        .order("id", { ascending: true }),
      supabase.from("r1_answer_key").select("question_id, answer"),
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
      answer: answerMap.get(q.id) ?? "",
    }));
  }

  async function createQuestion(
    entry: QuestionBankEntry
  ): Promise<QuestionBankEntry> {
    const cleanEntry: QuestionBankEntry = {
      id: entry.id,
      body: entry.body.trim(),
      difficulty: entry.difficulty,
      answer: entry.answer.trim(),
    };

    const existing = await listQuestions();
    const fieldErrors = validateQuestionEntry(cleanEntry, existing, "create");
    if (hasFieldErrors(fieldErrors)) {
      const firstError =
        Object.values(fieldErrors).find(Boolean) ?? "Invalid question entry.";
      throw new Error(firstError);
    }

    const { error: qErr } = await supabase.from("r1_questions").insert({
      id: cleanEntry.id,
      body: cleanEntry.body,
      difficulty: cleanEntry.difficulty,
    });

    if (qErr) {
      throw new Error(formatSupabaseError(qErr, { id: cleanEntry.id }));
    }

    const { error: aErr } = await supabase.from("r1_answer_key").insert({
      question_id: cleanEntry.id,
      answer: cleanEntry.answer,
    });

    if (aErr) {
      // Best-effort rollback so r1_questions does not retain an orphan row.
      await supabase.from("r1_questions").delete().eq("id", cleanEntry.id);
      throw new Error(formatSupabaseError(aErr, { id: cleanEntry.id }));
    }

    return cleanEntry;
  }

  async function updateQuestion(
    entry: QuestionBankEntry
  ): Promise<QuestionBankEntry> {
    const cleanEntry: QuestionBankEntry = {
      id: entry.id,
      body: entry.body.trim(),
      difficulty: entry.difficulty,
      answer: entry.answer.trim(),
    };

    const existing = await listQuestions();
    const fieldErrors = validateQuestionEntry(cleanEntry, existing, "edit");
    if (hasFieldErrors(fieldErrors)) {
      const firstError =
        Object.values(fieldErrors).find(Boolean) ?? "Invalid question entry.";
      throw new Error(firstError);
    }

    const { data: updatedRows, error: qErr } = await supabase
      .from("r1_questions")
      .update({
        body: cleanEntry.body,
        difficulty: cleanEntry.difficulty,
      })
      .eq("id", cleanEntry.id)
      .select("id");

    if (qErr) {
      throw new Error(formatSupabaseError(qErr, { id: cleanEntry.id }));
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error(`Question #${cleanEntry.id} was not found.`);
    }

    const { error: aErr } = await supabase
      .from("r1_answer_key")
      .upsert(
        {
          question_id: cleanEntry.id,
          answer: cleanEntry.answer,
        },
        { onConflict: "question_id" }
      );

    if (aErr) {
      throw new Error(formatSupabaseError(aErr, { id: cleanEntry.id }));
    }

    return cleanEntry;
  }

  async function bulkUpsertQuestions(
    entries: QuestionBankEntry[]
  ): Promise<QuestionBankEntry[]> {
    if (entries.length === 0) return [];

    const cleaned = entries.map((e) => ({
      id: e.id,
      body: e.body.trim(),
      difficulty: e.difficulty,
      answer: e.answer.trim(),
    }));

    const { error: qErr } = await supabase.from("r1_questions").upsert(
      cleaned.map(({ id, body, difficulty }) => ({ id, body, difficulty })),
      { onConflict: "id" }
    );

    if (qErr) {
      throw new Error(formatSupabaseError(qErr));
    }

    const { error: aErr } = await supabase.from("r1_answer_key").upsert(
      cleaned.map(({ id, answer }) => ({ question_id: id, answer })),
      { onConflict: "question_id" }
    );

    if (aErr) {
      throw new Error(formatSupabaseError(aErr));
    }

    return cleaned;
  }

  async function deleteQuestion(id: number): Promise<void> {
    const { error } = await supabase
      .from("r1_questions")
      .delete()
      .eq("id", id);

    if (error) {
      throw new Error(formatSupabaseError(error, { id }));
    }
  }

  return {
    listQuestions,
    createQuestion,
    updateQuestion,
    bulkUpsertQuestions,
    deleteQuestion,
  };
}
