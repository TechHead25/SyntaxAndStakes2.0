export type Difficulty = "easy" | "medium" | "hard";

export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

export const TARGET_QUESTION_COUNT = 20;
export const MIN_QUESTIONS_FOR_GRIDS = 7;

export interface QuestionBankEntry {
  id: number;
  body: string;
  difficulty: Difficulty;
  answer: string;
}

export interface QuestionFieldErrors {
  id?: string;
  body?: string;
  difficulty?: string;
  answer?: string;
  general?: string;
}

export interface DuplicateAnswerGroup {
  normalizedAnswer: string;
  displayAnswer: string;
  questionIds: number[];
}

export interface PasteParsedRow {
  lineNumber: number;
  id: number;
  body: string;
  difficulty: Difficulty;
  answer: string;
  errors: string[];
  warnings: string[];
}

export interface PasteParseResult {
  rows: PasteParsedRow[];
  validCount: number;
  errorCount: number;
}

export type AppRole =
  | "admin"
  | "validator"
  | "judge"
  | "auctioneer"
  | "display"
  | "team";

export interface SessionInfo {
  mode: "supabase" | "mock";
  authenticated: boolean;
  email: string | null;
  role: AppRole | null;
  displayName: string | null;
}

export interface QuestionBankService {
  listQuestions(): Promise<QuestionBankEntry[]>;
  createQuestion(entry: QuestionBankEntry): Promise<QuestionBankEntry>;
  updateQuestion(entry: QuestionBankEntry): Promise<QuestionBankEntry>;
  bulkUpsertQuestions(entries: QuestionBankEntry[]): Promise<QuestionBankEntry[]>;
  deleteQuestion(id: number): Promise<void>;
}
