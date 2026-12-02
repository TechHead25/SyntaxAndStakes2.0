import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createMockQuestionBankService } from "../mock-question-bank";
import { createSupabaseQuestionBankService } from "../question-bank.service";
import type { QuestionBankEntry } from "../types";
import {
  getDuplicateAnswerGroups,
  normalizeAnswer,
  parsePasteManyInput,
  validateQuestionEntry,
} from "../validation";

test("normalizeAnswer trims, collapses whitespace, and lowercases like Postgres _norm", () => {
  assert.equal(normalizeAnswer("  Binary   Search "), "binary search");
  assert.equal(normalizeAnswer("O(log\t n)"), "o(log n)");
});

test("validateQuestionEntry catches empty fields, invalid id, and duplicate answers", () => {
  const existing: QuestionBankEntry[] = [
    { id: 1, body: "Q1", difficulty: "easy", answer: "Stack" },
    { id: 2, body: "Q2", difficulty: "medium", answer: "Queue" },
  ];

  const emptyErrs = validateQuestionEntry(
    { id: 0, body: "   ", difficulty: "invalid", answer: "  " },
    existing,
    "create"
  );
  assert.ok(emptyErrs.id);
  assert.ok(emptyErrs.body);
  assert.ok(emptyErrs.difficulty);
  assert.ok(emptyErrs.answer);

  const dupIdErrs = validateQuestionEntry(
    { id: 1, body: "New", difficulty: "hard", answer: "Heap" },
    existing,
    "create"
  );
  assert.match(dupIdErrs.id ?? "", /already exists/);

  const dupAnsErrs = validateQuestionEntry(
    { id: 3, body: "New", difficulty: "hard", answer: "  stack  " },
    existing,
    "create"
  );
  assert.match(dupAnsErrs.answer ?? "", /Duplicate answer.*#1/);

  // Editing row 1 keeping its own answer should pass.
  const validEdit = validateQuestionEntry(
    { id: 1, body: "Updated Q1", difficulty: "medium", answer: "Stack" },
    existing,
    "edit"
  );
  assert.deepEqual(validEdit, {});
});

test("getDuplicateAnswerGroups detects normalized collisions across rows", () => {
  const groups = getDuplicateAnswerGroups([
    { id: 1, body: "A", difficulty: "easy", answer: "Quick Sort" },
    { id: 2, body: "B", difficulty: "medium", answer: "  quick   sort " },
    { id: 3, body: "C", difficulty: "hard", answer: "Merge Sort" },
  ]);

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].questionIds, [1, 2]);
});

test("parsePasteManyInput parses TSV rows and catches batch/existing errors", () => {
  const existing: QuestionBankEntry[] = [
    { id: 1, body: "Existing Q1", difficulty: "easy", answer: "42" },
  ];

  const tsv = [
    "#\tQuestion\tDifficulty\tAnswer",
    "2\tWhat is 2+2?\tEasy\t4",
    "What is HTTPS port?\tmedium\t443",
    "What is SSH port?\t22",
    "3\tDup answer\thard\t 42 ",
    "4\t\tbad_diff\t",
  ].join("\n");

  const result = parsePasteManyInput(tsv, existing);
  assert.equal(result.rows.length, 5);
  assert.equal(result.validCount, 3);
  assert.equal(result.errorCount, 2);

  assert.equal(result.rows[0].id, 2);
  assert.equal(result.rows[0].difficulty, "easy");
  assert.equal(result.rows[1].id, 5);
  assert.equal(result.rows[2].id, 6);
  assert.equal(result.rows[2].difficulty, "medium");
  assert.equal(result.rows[3].id, 3);
  assert.match(result.rows[3].errors[0], /Duplicate answer/);
  assert.ok(result.rows[4].errors.length >= 2);
});

test("MockQuestionBankService supports full CRUD and enforces validation", async () => {
  const service = createMockQuestionBankService([]);

  const created = await service.createQuestion({
    id: 1,
    body: "First question",
    difficulty: "easy",
    answer: "Alpha",
  });
  assert.equal(created.id, 1);

  await assert.rejects(
    () =>
      service.createQuestion({
        id: 2,
        body: "Second question",
        difficulty: "medium",
        answer: "  alpha ",
      }),
    /Duplicate answer/
  );

  const updated = await service.updateQuestion({
    id: 1,
    body: "First question edited",
    difficulty: "hard",
    answer: "Beta",
  });
  assert.equal(updated.difficulty, "hard");
  assert.equal(updated.answer, "Beta");

  await service.bulkUpsertQuestions([
    { id: 2, body: "Q2", difficulty: "medium", answer: "Gamma" },
    { id: 3, body: "Q3", difficulty: "easy", answer: "Delta" },
  ]);
  assert.equal((await service.listQuestions()).length, 3);

  await service.deleteQuestion(2);
  const remaining = await service.listQuestions();
  assert.deepEqual(
    remaining.map((r) => r.id),
    [1, 3]
  );
});

test("SupabaseQuestionBankService reads and writes r1_questions + r1_answer_key", async () => {
  const questionsTable = new Map<
    number,
    { id: number; body: string; difficulty: string }
  >();
  const answersTable = new Map<number, { question_id: number; answer: string }>();

  const fakeSupabase = {
    from(table: string) {
      if (table === "r1_questions") {
        return {
          select() {
            return {
              order() {
                return Promise.resolve({
                  data: Array.from(questionsTable.values()).sort(
                    (a, b) => a.id - b.id
                  ),
                  error: null,
                });
              },
            };
          },
          insert(row: { id: number; body: string; difficulty: string }) {
            if (questionsTable.has(row.id)) {
              return Promise.resolve({
                error: { code: "23505", message: "duplicate key" },
              });
            }
            questionsTable.set(row.id, row);
            return Promise.resolve({ error: null });
          },
          update(patch: { body: string; difficulty: string }) {
            return {
              eq(_col: string, id: number) {
                return {
                  select() {
                    const existing = questionsTable.get(id);
                    if (!existing) {
                      return Promise.resolve({ data: [], error: null });
                    }
                    questionsTable.set(id, { id, ...patch });
                    return Promise.resolve({ data: [{ id }], error: null });
                  },
                };
              },
            };
          },
          upsert(rows: Array<{ id: number; body: string; difficulty: string }>) {
            for (const row of rows) {
              questionsTable.set(row.id, row);
            }
            return Promise.resolve({ error: null });
          },
          delete() {
            return {
              eq(_col: string, id: number) {
                questionsTable.delete(id);
                answersTable.delete(id);
                return Promise.resolve({ error: null });
              },
            };
          },
        };
      }

      if (table === "r1_answer_key") {
        return {
          select() {
            return Promise.resolve({
              data: Array.from(answersTable.values()),
              error: null,
            });
          },
          insert(row: { question_id: number; answer: string }) {
            answersTable.set(row.question_id, row);
            return Promise.resolve({ error: null });
          },
          upsert(
            rows:
              | { question_id: number; answer: string }
              | Array<{ question_id: number; answer: string }>
          ) {
            const list = Array.isArray(rows) ? rows : [rows];
            for (const row of list) {
              answersTable.set(row.question_id, row);
            }
            return Promise.resolve({ error: null });
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  const service = createSupabaseQuestionBankService(fakeSupabase);

  await service.createQuestion({
    id: 1,
    body: "Q1",
    difficulty: "easy",
    answer: "Ans1",
  });
  await service.updateQuestion({
    id: 1,
    body: "Q1 updated",
    difficulty: "hard",
    answer: "Ans1 updated",
  });
  const list = await service.listQuestions();
  assert.deepEqual(list, [
    { id: 1, body: "Q1 updated", difficulty: "hard", answer: "Ans1 updated" },
  ]);

  await service.deleteQuestion(1);
  assert.deepEqual(await service.listQuestions(), []);
});
