import {
  DIFFICULTIES,
  CELLS_PER_GRID,
  MIN_DECOYS_FOR_GRIDS,
  MIN_QUESTIONS_FOR_GRIDS,
  type GridPreviewCell,
  type DecoyAnswerCollision,
  type DecoyEntry,
  type DecoyParseLine,
  type DecoyParseResult,
  type Difficulty,
  type DuplicateAnswerGroup,
  type DuplicateDecoyGroup,
  type PasteParsedRow,
  type PasteParseResult,
  type QuestionBankEntry,
  type QuestionFieldErrors,
} from './types';

const STRICT_INTEGER_PATTERN = /^[+-]?\d+$/;

/**
 * Strictly validates that the trimmed input is a base-10 integer (no decimals,
 * letters, internal spaces, commas, or scientific notation) and returns its
 * canonical string form ("05" -> "5", "+12" -> "12", "-0" -> "0").
 * Returns null if the input is not a valid integer.
 */
export function parseStrictInteger(raw: string): string | null {
  const trimmed = raw.trim();
  if (!STRICT_INTEGER_PATTERN.test(trimmed)) {
    return null;
  }
  return BigInt(trimmed).toString();
}

/**
 * Normalizes a numeric answer or decoy for duplicate comparison.
 * Valid integers canonicalize numerically ("05" === "5", "-0" === "0");
 * any legacy non-integer values fall back to trimmed collapsed lowercase.
 */
export function normalizeNumericValue(value: string): string {
  const canonicalInt = parseStrictInteger(value);
  if (canonicalInt !== null) {
    return canonicalInt;
  }
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isValidDifficulty(value: string): value is Difficulty {
  return (DIFFICULTIES as readonly string[]).includes(value);
}

export function parseDifficultyInput(raw: string): Difficulty | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'easy' || normalized === 'e') return 'easy';
  if (normalized === 'medium' || normalized === 'med' || normalized === 'm') {
    return 'medium';
  }
  if (normalized === 'hard' || normalized === 'h') return 'hard';
  return null;
}

export function getNextQuestionId(entries: readonly QuestionBankEntry[]): number {
  if (entries.length === 0) return 1;
  const maxId = entries.reduce((max, item) => Math.max(max, item.id), 0);
  return maxId + 1;
}

export function getDuplicateAnswerGroups(
  entries: readonly QuestionBankEntry[],
): DuplicateAnswerGroup[] {
  const byNorm = new Map<
    string,
    { displayAnswer: string; questionIds: number[] }
  >();

  for (const entry of entries) {
    const norm = normalizeNumericValue(entry.answer);
    if (!norm) continue;

    const existing = byNorm.get(norm);
    if (existing) {
      existing.questionIds.push(entry.id);
    } else {
      byNorm.set(norm, {
        displayAnswer: entry.answer.trim(),
        questionIds: [entry.id],
      });
    }
  }

  const groups: DuplicateAnswerGroup[] = [];
  for (const [normalizedAnswer, data] of byNorm.entries()) {
    if (data.questionIds.length > 1) {
      groups.push({
        normalizedAnswer,
        displayAnswer: data.displayAnswer,
        questionIds: data.questionIds.sort((a, b) => a - b),
      });
    }
  }

  return groups.sort((a, b) => a.questionIds[0] - b.questionIds[0]);
}

export function getDuplicateAnswerMap(
  entries: readonly QuestionBankEntry[],
): Map<number, number[]> {
  const groups = getDuplicateAnswerGroups(entries);
  const map = new Map<number, number[]>();

  for (const group of groups) {
    for (const id of group.questionIds) {
      map.set(
        id,
        group.questionIds.filter((otherId) => otherId !== id),
      );
    }
  }

  return map;
}

export function getInvalidAnswerQuestions(
  entries: readonly QuestionBankEntry[],
): QuestionBankEntry[] {
  return entries.filter((entry) => parseStrictInteger(entry.answer) === null);
}

export interface GridReadinessStatus {
  questionCount: number;
  answeredQuestionCount: number;
  uniqueAnswerCount: number;
  decoyCount: number;
  uniqueDecoyCount: number;
  duplicateAnswers: DuplicateAnswerGroup[];
  duplicateDecoys: DuplicateDecoyGroup[];
  answerDecoyCollisions: DecoyAnswerCollision[];
  invalidAnswerCount: number;
  invalidDecoyCount: number;
  errors: string[];
  ready: boolean;
}

export function getGridReadinessStatus(
  questions: readonly QuestionBankEntry[],
  decoys: readonly DecoyEntry[],
): GridReadinessStatus {
  const answeredQuestions = questions.filter((question) => question.answer.trim());
  const uniqueAnswers = new Set(
    answeredQuestions.map((question) =>
      normalizeNumericValue(question.answer),
    ),
  );
  const uniqueDecoys = new Set(
    decoys
      .map((decoy) => decoy.value.trim())
      .filter(Boolean)
      .map(normalizeNumericValue),
  );
  const duplicateAnswers = getDuplicateAnswerGroups(questions);
  const duplicateDecoys = getDuplicateDecoyGroups(decoys);
  const answerDecoyCollisions = getDecoyAnswerCollisions(decoys, questions);
  const invalidAnswerCount = getInvalidAnswerQuestions(questions).length;
  const invalidDecoyCount = getInvalidDecoys(decoys).length;
  const errors: string[] = [];

  if (questions.length < MIN_QUESTIONS_FOR_GRIDS) {
    errors.push(
      `Add at least ${MIN_QUESTIONS_FOR_GRIDS} questions; ${questions.length} currently exist.`,
    );
  }
  const missingAnswers = questions.length - answeredQuestions.length;
  if (missingAnswers > 0) {
    errors.push(
      `${missingAnswers} question${missingAnswers === 1 ? ' is' : 's are'} missing a correct answer.`,
    );
  }
  if (duplicateAnswers.length > 0) {
    errors.push('Correct answers must be unique; resolve the duplicate answer warnings.');
  }
  if (invalidAnswerCount > 0) {
    errors.push(
      `${invalidAnswerCount} correct answer${invalidAnswerCount === 1 ? ' is' : 's are'} not a valid integer.`,
    );
  }
  if (decoys.length < MIN_DECOYS_FOR_GRIDS) {
    errors.push(
      `Add at least ${MIN_DECOYS_FOR_GRIDS} decoys; ${decoys.length} currently exist.`,
    );
  }
  if (uniqueDecoys.size < MIN_DECOYS_FOR_GRIDS) {
    errors.push(
      `At least ${MIN_DECOYS_FOR_GRIDS} unique decoys are required; ${uniqueDecoys.size} currently qualify.`,
    );
  }
  if (duplicateDecoys.length > 0) {
    errors.push('Decoys must be unique; resolve the duplicate decoy warnings.');
  }
  if (answerDecoyCollisions.length > 0) {
    errors.push('No decoy may match a correct answer; resolve the collision warnings.');
  }
  if (invalidDecoyCount > 0) {
    errors.push(
      `${invalidDecoyCount} decoy${invalidDecoyCount === 1 ? ' is' : 's are'} not a valid integer.`,
    );
  }

  return {
    questionCount: questions.length,
    answeredQuestionCount: answeredQuestions.length,
    uniqueAnswerCount: uniqueAnswers.size,
    decoyCount: decoys.length,
    uniqueDecoyCount: uniqueDecoys.size,
    duplicateAnswers,
    duplicateDecoys,
    answerDecoyCollisions,
    invalidAnswerCount,
    invalidDecoyCount,
    errors,
    ready: errors.length === 0,
  };
}

export function validateGridPreview(cells: readonly GridPreviewCell[]): void {
  if (
    cells.length !== CELLS_PER_GRID ||
    cells.some((cell, index) => cell.idx !== index)
  ) {
    throw new Error(
      `Expected a ${CELLS_PER_GRID}-cell grid ordered from cell 1 to ${CELLS_PER_GRID}.`,
    );
  }
}

/**
 * Validates a single question entry before saving to r1_questions + r1_answer_key.
 * Enforces strict integer answers and checks duplicates across answers and decoys.
 */
export function validateQuestionEntry(
  candidate: {
    id: number;
    body: string;
    difficulty: string;
    answer: string;
  },
  existingEntries: readonly QuestionBankEntry[],
  mode: 'create' | 'edit',
  existingDecoys: readonly DecoyEntry[] = [],
): QuestionFieldErrors {
  const errors: QuestionFieldErrors = {};

  if (!Number.isInteger(candidate.id) || candidate.id <= 0) {
    errors.id = 'Question number must be a positive whole number.';
  } else if (
    mode === 'create' &&
    existingEntries.some((entry) => entry.id === candidate.id)
  ) {
    errors.id = `Question #${candidate.id} already exists.`;
  }

  if (candidate.body.trim().length === 0) {
    errors.body = 'Question text cannot be empty.';
  }

  if (!isValidDifficulty(candidate.difficulty)) {
    errors.difficulty = 'Difficulty must be Easy, Medium, or Hard.';
  }

  const trimmedAnswer = candidate.answer.trim();
  if (trimmedAnswer.length === 0) {
    errors.answer = 'Answer cannot be empty.';
  } else {
    const canonicalInt = parseStrictInteger(trimmedAnswer);
    if (canonicalInt === null) {
      errors.answer =
        'Answer must be an integer (e.g. 42 or -5). Decimals and letters are not allowed.';
    } else {
      const conflict = existingEntries.find(
        (entry) =>
          entry.id !== candidate.id &&
          normalizeNumericValue(entry.answer) === canonicalInt,
      );
      if (conflict) {
        errors.answer = `Duplicate answer: matches Question #${conflict.id}.`;
      } else {
        const decoyConflict = existingDecoys.find(
          (decoy) => normalizeNumericValue(decoy.value) === canonicalInt,
        );
        if (decoyConflict) {
          errors.answer = `Answer matches existing decoy (${decoyConflict.value}).`;
        }
      }
    }
  }

  return errors;
}

export function hasFieldErrors(errors: QuestionFieldErrors): boolean {
  return Object.values(errors).some((msg) => Boolean(msg));
}

function isHeaderRow(cells: string[]): boolean {
  const first = cells[0]?.trim().toLowerCase() ?? '';
  return (
    first === '#' ||
    first === 'no' ||
    first === 'num' ||
    first === 'number' ||
    first === 'id' ||
    first === 'question_id' ||
    first === 'question'
  );
}

/**
 * Parses tab-separated lines for bulk "Paste Many" entry.
 *
 * Supported formats per line:
 *   4 columns: number \t question \t difficulty \t answer
 *   3 columns: question \t difficulty \t answer   (auto-assigns sequential id)
 *   2 columns: question \t answer                (auto-assigns sequential id, defaults difficulty to medium)
 */
export function parsePasteManyInput(
  rawText: string,
  existingEntries: readonly QuestionBankEntry[],
  existingDecoys: readonly DecoyEntry[] = [],
): PasteParseResult {
  const rawLines = rawText.split(/\r?\n/);
  const rows: PasteParsedRow[] = [];

  const existingById = new Map(existingEntries.map((e) => [e.id, e]));
  let nextAutoId = getNextQuestionId(existingEntries);
  const usedIdsInBatch = new Set<number>();

  // Pre-scan explicit 4-column IDs so auto-assigned IDs never collide with later lines.
  const explicitIdsInBatch = new Set<number>();
  let checkedHeaderScan = false;
  for (const rawLine of rawLines) {
    if (rawLine.trim().length === 0) continue;
    const cells = rawLine.split('\t');
    if (!checkedHeaderScan) {
      checkedHeaderScan = true;
      if (isHeaderRow(cells)) continue;
    }
    if (cells.length === 4) {
      const parsedId = Number(cells[0].trim());
      if (Number.isInteger(parsedId) && parsedId > 0) {
        explicitIdsInBatch.add(parsedId);
      }
    }
  }

  let checkedHeader = false;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    if (rawLine.trim().length === 0) {
      continue;
    }

    const cells = rawLine.split('\t');
    if (!checkedHeader) {
      checkedHeader = true;
      if (isHeaderRow(cells)) {
        continue;
      }
    }

    const lineNumber = i + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    let id = 0;
    let body = '';
    let difficulty: Difficulty = 'medium';
    let answer = '';

    if (cells.length === 4) {
      const parsedId = Number(cells[0].trim());
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        errors.push('Column 1 (question number) must be a positive integer.');
      } else {
        id = parsedId;
      }

      body = cells[1].trim();
      const parsedDiff = parseDifficultyInput(cells[2]);
      if (!parsedDiff) {
        errors.push(
          `Invalid difficulty "${cells[2].trim()}" (expected easy, medium, or hard).`,
        );
      } else {
        difficulty = parsedDiff;
      }
      answer = cells[3].trim();
    } else if (cells.length === 3) {
      while (
        existingById.has(nextAutoId) ||
        usedIdsInBatch.has(nextAutoId) ||
        explicitIdsInBatch.has(nextAutoId)
      ) {
        nextAutoId++;
      }
      id = nextAutoId++;
      body = cells[0].trim();
      const parsedDiff = parseDifficultyInput(cells[1]);
      if (!parsedDiff) {
        errors.push(
          `Invalid difficulty "${cells[1].trim()}" (expected easy, medium, or hard).`,
        );
      } else {
        difficulty = parsedDiff;
      }
      answer = cells[2].trim();
    } else if (cells.length === 2) {
      while (
        existingById.has(nextAutoId) ||
        usedIdsInBatch.has(nextAutoId) ||
        explicitIdsInBatch.has(nextAutoId)
      ) {
        nextAutoId++;
      }
      id = nextAutoId++;
      body = cells[0].trim();
      difficulty = 'medium';
      answer = cells[1].trim();
      warnings.push('2 columns detected; difficulty defaulted to Medium.');
    } else {
      errors.push(
        `Expected 2, 3, or 4 tab-separated columns, found ${cells.length}.`,
      );
    }

    if (cells.length >= 2 && cells.length <= 4) {
      if (!body) {
        errors.push('Question text is empty.');
      }
      if (!answer) {
        errors.push('Answer is empty.');
      } else {
        const canonicalInt = parseStrictInteger(answer);
        if (canonicalInt === null) {
          errors.push('Answer must be an integer (no decimals or letters).');
        } else {
          answer = canonicalInt;
        }
      }
    }

    if (id > 0) {
      if (usedIdsInBatch.has(id)) {
        errors.push(`Duplicate question number #${id} in pasted batch.`);
      } else {
        usedIdsInBatch.add(id);
        if (existingById.has(id)) {
          warnings.push(`Overwrites existing Question #${id}.`);
        }
      }
    }

    rows.push({
      lineNumber,
      id,
      body,
      difficulty,
      answer,
      errors,
      warnings,
    });
  }

  // Second pass: check duplicate normalized answers across batch, existing rows, and decoys.
  const batchIds = new Set(rows.filter((r) => r.id > 0).map((r) => r.id));
  const seenAnswers = new Map<string, string>();

  for (const existing of existingEntries) {
    if (batchIds.has(existing.id)) continue;
    const norm = normalizeNumericValue(existing.answer);
    if (norm) {
      seenAnswers.set(norm, `Question #${existing.id}`);
    }
  }

  const decoyValues = new Set(
    existingDecoys
      .map((d) => parseStrictInteger(d.value))
      .filter((v): v is string => v !== null),
  );

  for (const row of rows) {
    const canonicalInt = parseStrictInteger(row.answer);
    if (!canonicalInt) continue;

    if (decoyValues.has(canonicalInt)) {
      row.errors.push(`Answer matches existing decoy (${canonicalInt}).`);
    }

    const prior = seenAnswers.get(canonicalInt);
    if (prior) {
      row.errors.push(`Duplicate answer (matches ${prior}).`);
    } else {
      seenAnswers.set(
        canonicalInt,
        row.id > 0 ? `pasted Question #${row.id}` : `line ${row.lineNumber}`,
      );
    }
  }

  const errorCount = rows.filter((r) => r.errors.length > 0).length;
  const validCount = rows.length - errorCount;

  return { rows, validCount, errorCount };
}

/**
 * Validates a single decoy string against integer rules, existing decoys,
 * and existing question answers. Returns an error message or null when valid.
 */
export function validateDecoyValue(
  rawValue: string,
  existingDecoys: readonly DecoyEntry[],
  existingQuestions: readonly QuestionBankEntry[],
  editingDecoyId?: number,
): string | null {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return 'Decoy value cannot be empty.';
  }

  const canonicalInt = parseStrictInteger(trimmed);
  if (canonicalInt === null) {
    return 'Decoy must be an integer (e.g. 42 or -5). Decimals and letters are not allowed.';
  }

  const dupDecoy = existingDecoys.find(
    (d) =>
      d.id !== editingDecoyId &&
      normalizeNumericValue(d.value) === canonicalInt,
  );
  if (dupDecoy) {
    return `Duplicate decoy: matches existing decoy "${dupDecoy.value}".`;
  }

  const matchingQuestion = existingQuestions.find(
    (q) => normalizeNumericValue(q.answer) === canonicalInt,
  );
  if (matchingQuestion) {
    return `Matches Question #${matchingQuestion.id}'s answer (${matchingQuestion.answer}).`;
  }

  return null;
}

/**
 * Parses a multi-line textarea (one decoy per line) and validates every non-empty line.
 */
export function parseDecoyLinesInput(
  rawText: string,
  existingDecoys: readonly DecoyEntry[],
  existingQuestions: readonly QuestionBankEntry[],
): DecoyParseResult {
  const rawLines = rawText.split(/\r?\n/);
  const lines: DecoyParseLine[] = [];

  const existingDecoyMap = new Map<string, DecoyEntry>();
  for (const decoy of existingDecoys) {
    const norm = normalizeNumericValue(decoy.value);
    if (norm && !existingDecoyMap.has(norm)) {
      existingDecoyMap.set(norm, decoy);
    }
  }

  const answerMap = new Map<string, QuestionBankEntry>();
  for (const q of existingQuestions) {
    const norm = normalizeNumericValue(q.answer);
    if (norm && !answerMap.has(norm)) {
      answerMap.set(norm, q);
    }
  }

  const seenInBatch = new Map<string, number>();

  for (let i = 0; i < rawLines.length; i++) {
    const rawValue = rawLines[i].trim();
    if (rawValue.length === 0) continue;

    const lineNumber = i + 1;
    const errors: string[] = [];
    const canonicalInt = parseStrictInteger(rawValue);

    if (canonicalInt === null) {
      errors.push('Must be a whole integer (no decimals or letters).');
    } else {
      const prevLine = seenInBatch.get(canonicalInt);
      if (prevLine !== undefined) {
        errors.push(`Duplicate decoy in input (matches line ${prevLine}).`);
      } else {
        seenInBatch.set(canonicalInt, lineNumber);
      }

      const existingDecoy = existingDecoyMap.get(canonicalInt);
      if (existingDecoy) {
        errors.push(
          `Already saved in decoys (matches "${existingDecoy.value}").`,
        );
      }

      const matchingQuestion = answerMap.get(canonicalInt);
      if (matchingQuestion) {
        errors.push(
          `Matches Question #${matchingQuestion.id}'s answer (${matchingQuestion.answer}).`,
        );
      }
    }

    lines.push({
      lineNumber,
      rawValue,
      normalizedValue: canonicalInt,
      errors,
    });
  }

  const validValues = lines
    .filter((l) => l.errors.length === 0 && l.normalizedValue !== null)
    .map((l) => l.normalizedValue as string);
  const errorCount = lines.filter((l) => l.errors.length > 0).length;

  return { lines, validValues, errorCount };
}

export function getDuplicateDecoyGroups(
  decoys: readonly DecoyEntry[],
): DuplicateDecoyGroup[] {
  const byNorm = new Map<
    string,
    { displayValue: string; decoyIds: number[] }
  >();

  for (const decoy of decoys) {
    const norm = normalizeNumericValue(decoy.value);
    if (!norm) continue;
    const group = byNorm.get(norm);
    if (group) {
      group.decoyIds.push(decoy.id);
    } else {
      byNorm.set(norm, {
        displayValue: decoy.value.trim(),
        decoyIds: [decoy.id],
      });
    }
  }

  const duplicates: DuplicateDecoyGroup[] = [];
  for (const [normalizedValue, data] of byNorm.entries()) {
    if (data.decoyIds.length > 1) {
      duplicates.push({
        normalizedValue,
        displayValue: data.displayValue,
        decoyIds: data.decoyIds.sort((a, b) => a - b),
      });
    }
  }

  return duplicates;
}

export function getDuplicateDecoyMap(
  decoys: readonly DecoyEntry[],
): Map<number, number[]> {
  const groups = getDuplicateDecoyGroups(decoys);
  const map = new Map<number, number[]>();
  for (const group of groups) {
    for (const id of group.decoyIds) {
      map.set(
        id,
        group.decoyIds.filter((otherId) => otherId !== id),
      );
    }
  }
  return map;
}

export function getDecoyAnswerCollisions(
  decoys: readonly DecoyEntry[],
  questions: readonly QuestionBankEntry[],
): DecoyAnswerCollision[] {
  const answerMap = new Map<string, QuestionBankEntry>();
  for (const q of questions) {
    const norm = normalizeNumericValue(q.answer);
    if (norm && !answerMap.has(norm)) {
      answerMap.set(norm, q);
    }
  }

  const collisions: DecoyAnswerCollision[] = [];
  for (const decoy of decoys) {
    const norm = normalizeNumericValue(decoy.value);
    if (!norm) continue;
    const match = answerMap.get(norm);
    if (match) {
      collisions.push({
        decoyId: decoy.id,
        decoyValue: decoy.value,
        questionId: match.id,
        questionAnswer: match.answer,
      });
    }
  }
  return collisions;
}

export function getInvalidDecoys(decoys: readonly DecoyEntry[]): DecoyEntry[] {
  return decoys.filter((d) => parseStrictInteger(d.value) === null);
}

/**
 * Evaluates whether the saved decoys meet the minimum count (8) required for grid generation.
 */
export function getDecoyRequirementStatus(
  decoys: readonly DecoyEntry[],
  questions: readonly QuestionBankEntry[],
): {
  totalCount: number;
  uniqueValidCount: number;
  meetsMinimum: boolean;
  missingCount: number;
  message: string;
} {
  const collisions = new Set(
    getDecoyAnswerCollisions(decoys, questions).map((c) => c.decoyId),
  );
  const uniqueValid = new Set<string>();
  for (const decoy of decoys) {
    if (collisions.has(decoy.id)) continue;
    const canonical = parseStrictInteger(decoy.value);
    if (canonical !== null) {
      uniqueValid.add(canonical);
    }
  }

  const uniqueValidCount = uniqueValid.size;
  const meetsMinimum = uniqueValidCount >= MIN_DECOYS_FOR_GRIDS;
  const missingCount = Math.max(0, MIN_DECOYS_FOR_GRIDS - uniqueValidCount);

  return {
    totalCount: decoys.length,
    uniqueValidCount,
    meetsMinimum,
    missingCount,
    message: meetsMinimum
      ? `Need at least ${MIN_DECOYS_FOR_GRIDS} decoys — have ${uniqueValidCount} valid.`
      : `Need at least ${MIN_DECOYS_FOR_GRIDS} decoys (have ${uniqueValidCount} valid).`,
  };
}
