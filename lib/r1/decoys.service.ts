import type { SupabaseClient } from '@supabase/supabase-js';
import type { DecoyEntry, DecoyService, QuestionBankEntry } from './types';
import {
  normalizeNumericValue,
  parseStrictInteger,
  validateDecoyValue,
} from './validation';

interface AnswerKeyRow {
  question_id: number;
  answer: string;
}

function formatSupabaseError(error: { code?: string; message: string }): string {
  if (error.code === '42501') {
    return 'Permission denied. Sign in as an admin to modify decoys.';
  }
  return error.message;
}

/**
 * Supabase implementation of Round 1 Decoy Management.
 * Targets public.r1_decoys (id, value) and checks public.r1_answer_key for collisions.
 */
export function createSupabaseDecoyService(
  supabase: SupabaseClient,
): DecoyService {
  async function listDecoys(): Promise<DecoyEntry[]> {
    const { data, error } = await supabase
      .from('r1_decoys')
      .select('id, value')
      .order('id', { ascending: true });

    if (error) {
      throw new Error(formatSupabaseError(error));
    }

    return (data ?? []) as DecoyEntry[];
  }

  async function listAnswerEntries(): Promise<QuestionBankEntry[]> {
    const { data, error } = await supabase
      .from('r1_answer_key')
      .select('question_id, answer');

    if (error) {
      throw new Error(formatSupabaseError(error));
    }

    return ((data ?? []) as AnswerKeyRow[]).map((row) => ({
      id: row.question_id,
      body: '',
      difficulty: 'medium',
      answer: row.answer,
    }));
  }

  async function addDecoys(values: string[]): Promise<DecoyEntry[]> {
    if (values.length === 0) return [];

    const [existingDecoys, existingQuestions] = await Promise.all([
      listDecoys(),
      listAnswerEntries(),
    ]);

    const seenInBatch = new Set<string>();
    const canonicalValues: string[] = [];

    for (const raw of values) {
      const err = validateDecoyValue(raw, existingDecoys, existingQuestions);
      if (err) {
        throw new Error(err);
      }

      const canonical = parseStrictInteger(raw);
      if (canonical === null) {
        throw new Error(`Invalid integer decoy "${raw}".`);
      }

      if (seenInBatch.has(canonical)) {
        throw new Error(`Duplicate decoy "${canonical}" in submitted batch.`);
      }

      seenInBatch.add(canonical);
      canonicalValues.push(canonical);
    }

    const { data, error } = await supabase
      .from('r1_decoys')
      .insert(canonicalValues.map((value) => ({ value })))
      .select('id, value');

    if (error) {
      throw new Error(formatSupabaseError(error));
    }

    return ((data ?? []) as DecoyEntry[]).sort((a, b) => a.id - b.id);
  }

  async function updateDecoy(id: number, value: string): Promise<DecoyEntry> {
    const [existingDecoys, existingQuestions] = await Promise.all([
      listDecoys(),
      listAnswerEntries(),
    ]);

    const err = validateDecoyValue(value, existingDecoys, existingQuestions, id);
    if (err) {
      throw new Error(err);
    }

    const canonical = parseStrictInteger(value);
    if (canonical === null) {
      throw new Error(`Invalid integer decoy "${value}".`);
    }

    // Ensure target row exists even if not yet checked
    const exists = existingDecoys.some(
      (d) => d.id === id || normalizeNumericValue(d.value) === canonical && d.id === id,
    );
    if (!exists) {
      throw new Error(`Decoy #${id} was not found.`);
    }

    const { data, error } = await supabase
      .from('r1_decoys')
      .update({ value: canonical })
      .eq('id', id)
      .select('id, value');

    if (error) {
      throw new Error(formatSupabaseError(error));
    }
    if (!data || data.length === 0) {
      throw new Error(`Decoy #${id} was not found.`);
    }

    return data[0] as DecoyEntry;
  }

  async function deleteDecoy(id: number): Promise<void> {
    const { error } = await supabase.from('r1_decoys').delete().eq('id', id);

    if (error) {
      throw new Error(formatSupabaseError(error));
    }
  }

  async function deleteAllDecoys(): Promise<void> {
    const { error } = await supabase
      .from('r1_decoys')
      .delete()
      .not('id', 'is', null);

    if (error) {
      throw new Error(formatSupabaseError(error));
    }
  }

  return {
    listDecoys,
    addDecoys,
    updateDecoy,
    deleteDecoy,
    deleteAllDecoys,
  };
}
