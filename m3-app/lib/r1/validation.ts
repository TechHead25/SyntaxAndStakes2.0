import {
  DIFFICULTIES,
  type Difficulty,
  type DuplicateAnswerGroup,
  type PasteParsedRow,
  type PasteParseResult,
  type QuestionBankEntry,
  type QuestionFieldErrors,
} from "./types";

/**
 * Mirrors Postgres public._norm(p):
 * trim, collapse internal whitespace to a single space, and lowercase.
 */
export function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function isValidDifficulty(value: string): value is Difficulty {
  return (DIFFICULTIES as readonly string[]).includes(value);
}

/**
 * Parses common difficulty labels (case-insensitive) into canonical enum values.
 */
export function parseDifficultyInput(raw: string): Difficulty | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "easy" || normalized === "e") return "easy";
  if (normalized === "medium" || normalized === "med" || normalized === "m") {
    return "medium";
  }
  if (normalized === "hard" || normalized === "h") return "hard";
  return null;
}

/**
 * Returns the next unused positive integer question number.
 */
export function getNextQuestionId(entries: readonly QuestionBankEntry[]): number {
  if (entries.length === 0) return 1;
  const maxId = entries.reduce((max, item) => Math.max(max, item.id), 0);
  return maxId + 1;
}

/**
 * Finds all normalized answers shared by 2 or more questions.
 */
export function getDuplicateAnswerGroups(
  entries: readonly QuestionBankEntry[]
): DuplicateAnswerGroup[] {
  const byNorm = new Map<
    string,
    { displayAnswer: string; questionIds: number[] }
  >();

  for (const entry of entries) {
    const norm = normalizeAnswer(entry.answer);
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

/**
 * Maps each question id involved in an answer collision to the conflicting question ids.
 */
export function getDuplicateAnswerMap(
  entries: readonly QuestionBankEntry[]
): Map<number, number[]> {
  const groups = getDuplicateAnswerGroups(entries);
  const map = new Map<number, number[]>();

  for (const group of groups) {
    for (const id of group.questionIds) {
      map.set(
        id,
        group.questionIds.filter((otherId) => otherId !== id)
      );
    }
  }

  return map;
}

/**
 * Validates a single question entry before saving to r1_questions + r1_answer_key.
 */
export function validateQuestionEntry(
  candidate: {
    id: number;
    body: string;
    difficulty: string;
    answer: string;
  },
  existingEntries: readonly QuestionBankEntry[],
  mode: "create" | "edit"
): QuestionFieldErrors {
  const errors: QuestionFieldErrors = {};

  if (!Number.isInteger(candidate.id) || candidate.id <= 0) {
    errors.id = "Question number must be a positive whole number.";
  } else if (
    mode === "create" &&
    existingEntries.some((entry) => entry.id === candidate.id)
  ) {
    errors.id = `Question #${candidate.id} already exists.`;
  }

  if (candidate.body.trim().length === 0) {
    errors.body = "Question text cannot be empty.";
  }

  if (!isValidDifficulty(candidate.difficulty)) {
    errors.difficulty = "Difficulty must be Easy, Medium, or Hard.";
  }

  const trimmedAnswer = candidate.answer.trim();
  if (trimmedAnswer.length === 0) {
    errors.answer = "Answer cannot be empty.";
  } else {
    const norm = normalizeAnswer(trimmedAnswer);
    const conflict = existingEntries.find(
      (entry) =>
        entry.id !== candidate.id && normalizeAnswer(entry.answer) === norm
    );
    if (conflict) {
      errors.answer = `Duplicate answer: matches Question #${conflict.id}.`;
    }
  }

  return errors;
}

export function hasFieldErrors(errors: QuestionFieldErrors): boolean {
  return Object.values(errors).some((msg) => Boolean(msg));
}

function isHeaderRow(cells: string[]): boolean {
  const first = cells[0]?.trim().toLowerCase() ?? "";
  return (
    first === "#" ||
    first === "no" ||
    first === "num" ||
    first === "number" ||
    first === "id" ||
    first === "question_id" ||
    first === "question"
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
  existingEntries: readonly QuestionBankEntry[]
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
    const cells = rawLine.split("\t");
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

    const cells = rawLine.split("\t");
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
    let body = "";
    let difficulty: Difficulty = "medium";
    let answer = "";

    if (cells.length === 4) {
      const parsedId = Number(cells[0].trim());
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        errors.push("Column 1 (question number) must be a positive integer.");
      } else {
        id = parsedId;
      }

      body = cells[1].trim();
      const parsedDiff = parseDifficultyInput(cells[2]);
      if (!parsedDiff) {
        errors.push(
          `Invalid difficulty "${cells[2].trim()}" (expected easy, medium, or hard).`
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
          `Invalid difficulty "${cells[1].trim()}" (expected easy, medium, or hard).`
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
      difficulty = "medium";
      answer = cells[1].trim();
      warnings.push("2 columns detected; difficulty defaulted to Medium.");
    } else {
      errors.push(
        `Expected 2, 3, or 4 tab-separated columns, found ${cells.length}.`
      );
    }

    if (cells.length >= 2 && cells.length <= 4) {
      if (!body) {
        errors.push("Question text is empty.");
      }
      if (!answer) {
        errors.push("Answer is empty.");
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

  // Second pass: check duplicate normalized answers across batch + non-overwritten existing rows.
  const batchIds = new Set(rows.filter((r) => r.id > 0).map((r) => r.id));
  const seenAnswers = new Map<string, string>();

  for (const existing of existingEntries) {
    if (batchIds.has(existing.id)) continue;
    const norm = normalizeAnswer(existing.answer);
    if (norm) {
      seenAnswers.set(norm, `Question #${existing.id}`);
    }
  }

  for (const row of rows) {
    const norm = normalizeAnswer(row.answer);
    if (!norm) continue;
    const prior = seenAnswers.get(norm);
    if (prior) {
      row.errors.push(`Duplicate answer (matches ${prior}).`);
    } else {
      seenAnswers.set(
        norm,
        row.id > 0 ? `pasted Question #${row.id}` : `line ${row.lineNumber}`
      );
    }
  }

  const errorCount = rows.filter((r) => r.errors.length > 0).length;
  const validCount = rows.length - errorCount;

  return { rows, validCount, errorCount };
}
