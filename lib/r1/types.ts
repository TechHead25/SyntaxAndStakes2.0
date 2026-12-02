export type Difficulty = 'easy' | 'medium' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export const TARGET_QUESTION_COUNT = 20;
export const MIN_QUESTIONS_FOR_GRIDS = 7;
export const MIN_DECOYS_FOR_GRIDS = 8;
export const ANSWERS_PER_GRID = 7;
export const DECOYS_PER_GRID = 8;
export const CELLS_PER_GRID = ANSWERS_PER_GRID + DECOYS_PER_GRID;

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

export interface DecoyEntry {
  id: number;
  value: string;
}

export interface DecoyParseLine {
  lineNumber: number;
  rawValue: string;
  normalizedValue: string | null;
  errors: string[];
}

export interface DecoyParseResult {
  lines: DecoyParseLine[];
  validValues: string[];
  errorCount: number;
}

export interface DuplicateDecoyGroup {
  normalizedValue: string;
  displayValue: string;
  decoyIds: number[];
}

export interface DecoyAnswerCollision {
  decoyId: number;
  decoyValue: string;
  questionId: number;
  questionAnswer: string;
}

export interface QuestionBankService {
  listQuestions(): Promise<QuestionBankEntry[]>;
  createQuestion(entry: QuestionBankEntry): Promise<QuestionBankEntry>;
  updateQuestion(entry: QuestionBankEntry): Promise<QuestionBankEntry>;
  bulkUpsertQuestions(entries: QuestionBankEntry[]): Promise<QuestionBankEntry[]>;
  deleteQuestion(id: number): Promise<void>;
  deleteAllQuestions(): Promise<void>;
}

export interface DecoyService {
  listDecoys(): Promise<DecoyEntry[]>;
  addDecoys(values: string[]): Promise<DecoyEntry[]>;
  updateDecoy(id: number, value: string): Promise<DecoyEntry>;
  deleteDecoy(id: number): Promise<void>;
  deleteAllDecoys(): Promise<void>;
}

export interface GridPreviewTeam {
  id: number;
  code: string;
  name: string;
}

export interface GridPreviewCell {
  idx: number;
  value: string;
}

export interface PrintableTeamGrid {
  team: GridPreviewTeam;
  cells: GridPreviewCell[];
}

export interface GridGenerationService {
  generateGrids(force: boolean): Promise<number>;
  listPreviewTeams(): Promise<GridPreviewTeam[]>;
  getGridForTeam(teamId: number): Promise<GridPreviewCell[]>;
  listPrintableGrids(): Promise<PrintableTeamGrid[]>;
}
