import type {
  DecoyEntry,
  DecoyService,
  QuestionBankEntry,
  QuestionBankService,
} from './types';
import {
  hasFieldErrors,
  normalizeNumericValue,
  parseStrictInteger,
  validateDecoyValue,
  validateQuestionEntry,
} from './validation';

const QUESTIONS_STORAGE_KEY = 'ss2_r1_mock_questions_v1';
const DECOYS_STORAGE_KEY = 'ss2_r1_mock_decoys_v1';

const DEFAULT_MOCK_QUESTIONS: QuestionBankEntry[] = [
  {
    id: 1,
    body: 'What is the HTTP status code for a newly created resource?',
    difficulty: 'easy',
    answer: '201',
  },
  {
    id: 2,
    body: 'How many bits are in an IPv4 address?',
    difficulty: 'easy',
    answer: '32',
  },
  {
    id: 3,
    body: 'What is the maximum number of edges in a simple tree with 16 vertices?',
    difficulty: 'medium',
    answer: '15',
  },
];

const DEFAULT_MOCK_DECOYS: DecoyEntry[] = [
  { id: 1, value: '200' },
  { id: 2, value: '404' },
  { id: 3, value: '64' },
  { id: 4, value: '16' },
  { id: 5, value: '-1' },
  { id: 6, value: '128' },
];

function readFromStorage<T>(
  key: string,
  fallback: T[],
  memoryRef: { current: T[] },
): T[] {
  if (typeof window === 'undefined') {
    return [...memoryRef.current];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      window.localStorage.setItem(key, JSON.stringify(fallback));
      memoryRef.current = [...fallback];
      return [...fallback];
    }
    const parsed = JSON.parse(raw) as T[];
    memoryRef.current = parsed;
    return [...parsed];
  } catch {
    return [...memoryRef.current];
  }
}

function writeToStorage<T>(
  key: string,
  items: T[],
  memoryRef: { current: T[] },
): void {
  memoryRef.current = [...items];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, JSON.stringify(items));
    } catch {
      // Ignore storage quota restrictions.
    }
  }
}

export interface MockR1Services {
  questions: QuestionBankService;
  decoys: DecoyService;
}

/**
 * Explicit development-only mock services for Round 1 Question Bank & Decoys.
 * Only activated when isDevMockEnabled() is true (NEXT_PUBLIC_USE_MOCKS=true in dev).
 */
export function createMockR1Services(
  initialQuestions: QuestionBankEntry[] = DEFAULT_MOCK_QUESTIONS,
  initialDecoys: DecoyEntry[] = DEFAULT_MOCK_DECOYS,
): MockR1Services {
  const questionsMemory = { current: [...initialQuestions] };
  const decoysMemory = { current: [...initialDecoys] };
  let nextDecoyId =
    initialDecoys.reduce((max, item) => Math.max(max, item.id), 0) + 1;

  const getQuestions = () =>
    readFromStorage(
      QUESTIONS_STORAGE_KEY,
      DEFAULT_MOCK_QUESTIONS,
      questionsMemory,
    ).sort((a, b) => a.id - b.id);

  const getDecoys = () =>
    readFromStorage(
      DECOYS_STORAGE_KEY,
      DEFAULT_MOCK_DECOYS,
      decoysMemory,
    ).sort((a, b) => a.id - b.id);

  const questions: QuestionBankService = {
    async listQuestions() {
      return getQuestions();
    },

    async createQuestion(entry) {
      const current = getQuestions();
      const decoys = getDecoys();
      const canonical = parseStrictInteger(entry.answer);
      const cleanEntry: QuestionBankEntry = {
        id: entry.id,
        body: entry.body.trim(),
        difficulty: entry.difficulty,
        answer: canonical ?? entry.answer.trim(),
      };
      const errors = validateQuestionEntry(
        cleanEntry,
        current,
        'create',
        decoys,
      );
      if (hasFieldErrors(errors)) {
        throw new Error(
          Object.values(errors).find(Boolean) ?? 'Invalid question entry.',
        );
      }
      writeToStorage(
        QUESTIONS_STORAGE_KEY,
        [...current, cleanEntry].sort((a, b) => a.id - b.id),
        questionsMemory,
      );
      return cleanEntry;
    },

    async updateQuestion(entry) {
      const current = getQuestions();
      const decoys = getDecoys();
      const canonical = parseStrictInteger(entry.answer);
      const cleanEntry: QuestionBankEntry = {
        id: entry.id,
        body: entry.body.trim(),
        difficulty: entry.difficulty,
        answer: canonical ?? entry.answer.trim(),
      };
      const errors = validateQuestionEntry(cleanEntry, current, 'edit', decoys);
      if (hasFieldErrors(errors)) {
        throw new Error(
          Object.values(errors).find(Boolean) ?? 'Invalid question entry.',
        );
      }
      if (!current.some((q) => q.id === cleanEntry.id)) {
        throw new Error(`Question #${cleanEntry.id} was not found.`);
      }
      writeToStorage(
        QUESTIONS_STORAGE_KEY,
        current.map((q) => (q.id === cleanEntry.id ? cleanEntry : q)),
        questionsMemory,
      );
      return cleanEntry;
    },

    async bulkUpsertQuestions(entries) {
      if (entries.length === 0) return [];
      const current = getQuestions();
      const decoys = getDecoys();
      const batchIds = new Set(entries.map((e) => e.id));
      const decoySet = new Set(
        decoys.map((d) => normalizeNumericValue(d.value)),
      );
      const seenAnswers = new Map<string, number>();

      for (const q of current) {
        if (!batchIds.has(q.id)) {
          const norm = normalizeNumericValue(q.answer);
          if (norm) seenAnswers.set(norm, q.id);
        }
      }

      const map = new Map(current.map((q) => [q.id, q]));
      const cleaned: QuestionBankEntry[] = [];

      for (const entry of entries) {
        const canonical = parseStrictInteger(entry.answer);
        if (canonical === null) {
          throw new Error(
            `Question #${entry.id} answer "${entry.answer}" must be an integer.`,
          );
        }
        if (decoySet.has(canonical)) {
          throw new Error(
            `Question #${entry.id} answer (${canonical}) matches an existing decoy.`,
          );
        }
        const conflict = seenAnswers.get(canonical);
        if (conflict !== undefined && conflict !== entry.id) {
          throw new Error(
            `Question #${entry.id} duplicates Question #${conflict}'s answer (${canonical}).`,
          );
        }
        seenAnswers.set(canonical, entry.id);
        const cleanEntry: QuestionBankEntry = {
          id: entry.id,
          body: entry.body.trim(),
          difficulty: entry.difficulty,
          answer: canonical,
        };
        cleaned.push(cleanEntry);
        map.set(cleanEntry.id, cleanEntry);
      }

      writeToStorage(
        QUESTIONS_STORAGE_KEY,
        Array.from(map.values()).sort((a, b) => a.id - b.id),
        questionsMemory,
      );
      return cleaned;
    },

    async deleteQuestion(id) {
      const current = getQuestions();
      writeToStorage(
        QUESTIONS_STORAGE_KEY,
        current.filter((q) => q.id !== id),
        questionsMemory,
      );
    },
  };

  const decoys: DecoyService = {
    async listDecoys() {
      return getDecoys();
    },

    async addDecoys(values) {
      if (values.length === 0) return [];
      const currentDecoys = getDecoys();
      const currentQuestions = getQuestions();
      const seenInBatch = new Set<string>();
      const added: DecoyEntry[] = [];

      const maxExistingId = currentDecoys.reduce(
        (max, d) => Math.max(max, d.id),
        0,
      );
      if (nextDecoyId <= maxExistingId) {
        nextDecoyId = maxExistingId + 1;
      }

      for (const raw of values) {
        const err = validateDecoyValue(raw, currentDecoys, currentQuestions);
        if (err) throw new Error(err);

        const canonical = parseStrictInteger(raw);
        if (canonical === null) {
          throw new Error(`Invalid integer decoy "${raw}".`);
        }
        if (seenInBatch.has(canonical)) {
          throw new Error(`Duplicate decoy "${canonical}" in submitted batch.`);
        }
        seenInBatch.add(canonical);
        added.push({ id: nextDecoyId++, value: canonical });
      }

      writeToStorage(
        DECOYS_STORAGE_KEY,
        [...currentDecoys, ...added].sort((a, b) => a.id - b.id),
        decoysMemory,
      );
      return added;
    },

    async updateDecoy(id, value) {
      const currentDecoys = getDecoys();
      const currentQuestions = getQuestions();
      const err = validateDecoyValue(value, currentDecoys, currentQuestions, id);
      if (err) throw new Error(err);

      const canonical = parseStrictInteger(value);
      if (canonical === null) {
        throw new Error(`Invalid integer decoy "${value}".`);
      }

      const target = currentDecoys.find((d) => d.id === id);
      if (!target) {
        throw new Error(`Decoy #${id} was not found.`);
      }

      const updated: DecoyEntry = { id, value: canonical };
      writeToStorage(
        DECOYS_STORAGE_KEY,
        currentDecoys.map((d) => (d.id === id ? updated : d)),
        decoysMemory,
      );
      return updated;
    },

    async deleteDecoy(id) {
      const currentDecoys = getDecoys();
      writeToStorage(
        DECOYS_STORAGE_KEY,
        currentDecoys.filter((d) => d.id !== id),
        decoysMemory,
      );
    },
  };

  return { questions, decoys };
}
