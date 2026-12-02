import type { QuestionBankEntry, QuestionBankService } from "./types";
import { hasFieldErrors, validateQuestionEntry } from "./validation";

const STORAGE_KEY = "ss2_m3_mock_question_bank_v1";

const DEFAULT_SEED_QUESTIONS: QuestionBankEntry[] = [
  {
    id: 1,
    body: "What is the time complexity of binary search on a sorted array of size n?",
    difficulty: "easy",
    answer: "O(log n)",
  },
  {
    id: 2,
    body: "Which HTTP status code indicates a resource was successfully created?",
    difficulty: "easy",
    answer: "201",
  },
  {
    id: 3,
    body: "Which data structure operates in Last-In, First-Out (LIFO) order?",
    difficulty: "medium",
    answer: "Stack",
  },
];

function readStore(memoryStore: QuestionBankEntry[]): QuestionBankEntry[] {
  if (typeof window === "undefined") {
    return [...memoryStore].sort((a, b) => a.id - b.id);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(DEFAULT_SEED_QUESTIONS)
      );
      return [...DEFAULT_SEED_QUESTIONS];
    }
    const parsed = JSON.parse(raw) as QuestionBankEntry[];
    return parsed.sort((a, b) => a.id - b.id);
  } catch {
    return [...memoryStore].sort((a, b) => a.id - b.id);
  }
}

function writeStore(
  entries: QuestionBankEntry[],
  setMemory: (next: QuestionBankEntry[]) => void
): void {
  const sorted = [...entries].sort((a, b) => a.id - b.id);
  setMemory(sorted);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage quota issues in restricted environments.
    }
  }
}

/**
 * Local mock service used only when NEXT_PUBLIC_SUPABASE_URL / ANON_KEY
 * are not configured yet (matches Master Build Plan mock-first workflow).
 */
export function createMockQuestionBankService(
  initialEntries: QuestionBankEntry[] = DEFAULT_SEED_QUESTIONS
): QuestionBankService {
  let memoryStore: QuestionBankEntry[] = [...initialEntries];
  const setMemory = (next: QuestionBankEntry[]) => {
    memoryStore = next;
  };

  return {
    async listQuestions() {
      return readStore(memoryStore);
    },

    async createQuestion(entry) {
      const current = readStore(memoryStore);
      const cleanEntry: QuestionBankEntry = {
        id: entry.id,
        body: entry.body.trim(),
        difficulty: entry.difficulty,
        answer: entry.answer.trim(),
      };
      const errors = validateQuestionEntry(cleanEntry, current, "create");
      if (hasFieldErrors(errors)) {
        throw new Error(
          Object.values(errors).find(Boolean) ?? "Invalid question entry."
        );
      }
      writeStore([...current, cleanEntry], setMemory);
      return cleanEntry;
    },

    async updateQuestion(entry) {
      const current = readStore(memoryStore);
      const cleanEntry: QuestionBankEntry = {
        id: entry.id,
        body: entry.body.trim(),
        difficulty: entry.difficulty,
        answer: entry.answer.trim(),
      };
      const errors = validateQuestionEntry(cleanEntry, current, "edit");
      if (hasFieldErrors(errors)) {
        throw new Error(
          Object.values(errors).find(Boolean) ?? "Invalid question entry."
        );
      }
      if (!current.some((q) => q.id === cleanEntry.id)) {
        throw new Error(`Question #${cleanEntry.id} was not found.`);
      }
      writeStore(
        current.map((q) => (q.id === cleanEntry.id ? cleanEntry : q)),
        setMemory
      );
      return cleanEntry;
    },

    async bulkUpsertQuestions(entries) {
      const current = readStore(memoryStore);
      const map = new Map(current.map((q) => [q.id, q]));
      const cleaned = entries.map((e) => ({
        id: e.id,
        body: e.body.trim(),
        difficulty: e.difficulty,
        answer: e.answer.trim(),
      }));
      for (const entry of cleaned) {
        map.set(entry.id, entry);
      }
      writeStore(Array.from(map.values()), setMemory);
      return cleaned;
    },

    async deleteQuestion(id) {
      const current = readStore(memoryStore);
      writeStore(
        current.filter((q) => q.id !== id),
        setMemory
      );
    },
  };
}
