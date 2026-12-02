import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseDecoyService } from '../decoys.service';
import { createMockR1Services } from '../mock-r1.service';
import { createSupabaseQuestionBankService } from '../question-bank.service';
import type { DecoyEntry, QuestionBankEntry } from '../types';
import {
  getDecoyAnswerCollisions,
  getDecoyRequirementStatus,
  getDuplicateAnswerGroups,
  getDuplicateDecoyGroups,
  normalizeNumericValue,
  parseDecoyLinesInput,
  parsePasteManyInput,
  parseStrictInteger,
  validateDecoyValue,
  validateQuestionEntry,
} from '../validation';

test('parseStrictInteger accepts positive, negative, and zero integers and rejects decimals/letters', () => {
  assert.equal(parseStrictInteger('42'), '42');
  assert.equal(parseStrictInteger('05'), '5');
  assert.equal(parseStrictInteger(' +15 '), '15');
  assert.equal(parseStrictInteger('-12'), '-12');
  assert.equal(parseStrictInteger('-0'), '0');

  assert.equal(parseStrictInteger(''), null);
  assert.equal(parseStrictInteger('   '), null);
  assert.equal(parseStrictInteger('3.14'), null);
  assert.equal(parseStrictInteger('5.0'), null);
  assert.equal(parseStrictInteger('10.25'), null);
  assert.equal(parseStrictInteger('5abc'), null);
  assert.equal(parseStrictInteger('abc'), null);
  assert.equal(parseStrictInteger('1e5'), null);
  assert.equal(parseStrictInteger('1,000'), null);
  assert.equal(parseStrictInteger('5 2'), null);
});

test('normalizeNumericValue treats 05, +5, and 5 as the same numeric value', () => {
  assert.equal(normalizeNumericValue('05'), '5');
  assert.equal(normalizeNumericValue('+5'), '5');
  assert.equal(normalizeNumericValue('5'), '5');
  assert.equal(normalizeNumericValue('-0'), '0');
});

test('Question Bank validation enforces integer answers, catches empty fields, and detects numeric duplicates', () => {
  const existing: QuestionBankEntry[] = [
    { id: 1, body: 'Q1', difficulty: 'easy', answer: '5' },
    { id: 2, body: 'Q2', difficulty: 'medium', answer: '-10' },
  ];
  const decoys: DecoyEntry[] = [{ id: 1, value: '99' }];

  const emptyErrs = validateQuestionEntry(
    { id: 0, body: '   ', difficulty: 'invalid', answer: '  ' },
    existing,
    'create',
    decoys,
  );
  assert.ok(emptyErrs.id);
  assert.ok(emptyErrs.body);
  assert.ok(emptyErrs.difficulty);
  assert.ok(emptyErrs.answer);

  for (const invalidAnswer of ['3.14', '5.0', '10.25', 'abc', '5abc']) {
    const errs = validateQuestionEntry(
      { id: 3, body: 'Valid body', difficulty: 'easy', answer: invalidAnswer },
      existing,
      'create',
      decoys,
    );
    assert.match(errs.answer ?? '', /must be an integer/i);
  }

  const numericDup = validateQuestionEntry(
    { id: 3, body: 'Valid body', difficulty: 'hard', answer: '05' },
    existing,
    'create',
    decoys,
  );
  assert.match(numericDup.answer ?? '', /Duplicate answer.*#1/);

  const decoyCollision = validateQuestionEntry(
    { id: 3, body: 'Valid body', difficulty: 'hard', answer: '099' },
    existing,
    'create',
    decoys,
  );
  assert.match(decoyCollision.answer ?? '', /matches existing decoy/i);

  const validNegative = validateQuestionEntry(
    { id: 3, body: 'Valid body', difficulty: 'hard', answer: '-42' },
    existing,
    'create',
    decoys,
  );
  assert.deepEqual(validNegative, {});

  // Editing Q1 keeping its own answer should pass.
  const validEdit = validateQuestionEntry(
    { id: 1, body: 'Q1 edited', difficulty: 'hard', answer: '5' },
    existing,
    'edit',
    decoys,
  );
  assert.deepEqual(validEdit, {});
});

test('getDuplicateAnswerGroups detects numeric duplicates such as 05 vs 5', () => {
  const groups = getDuplicateAnswerGroups([
    { id: 1, body: 'A', difficulty: 'easy', answer: '05' },
    { id: 2, body: 'B', difficulty: 'medium', answer: '5' },
    { id: 3, body: 'C', difficulty: 'hard', answer: '-3' },
  ]);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].normalizedAnswer, '5');
  assert.deepEqual(groups[0].questionIds, [1, 2]);
});

test('parsePasteManyInput enforces integer answers and numeric duplicate checks', () => {
  const existing: QuestionBankEntry[] = [
    { id: 1, body: 'Existing Q1', difficulty: 'easy', answer: '5' },
  ];

  const tsv = [
    '#\tQuestion\tDifficulty\tAnswer',
    '2\tWhat is 2+2?\tEasy\t4',
    'Negative integer\tmedium\t-12',
    '3\tNumeric duplicate of Q1\thard\t05',
    '4\tDecimal rejected\teasy\t5.0',
    '5\tAlphanumeric rejected\teasy\t5abc',
  ].join('\n');

  const result = parsePasteManyInput(tsv, existing);
  assert.equal(result.rows.length, 5);
  assert.equal(result.validCount, 2);
  assert.equal(result.errorCount, 3);
  assert.equal(result.rows[0].answer, '4');
  assert.equal(result.rows[1].id, 6);
  assert.equal(result.rows[1].answer, '-12');
  assert.match(result.rows[2].errors[0], /Duplicate answer/);
  assert.match(result.rows[3].errors[0], /must be an integer/i);
  assert.match(result.rows[4].errors[0], /must be an integer/i);
});

test('Decoy validation rejects non-integers, numeric duplicates, and answer collisions', () => {
  const questions: QuestionBankEntry[] = [
    { id: 1, body: 'Q1', difficulty: 'easy', answer: '5' },
    { id: 2, body: 'Q2', difficulty: 'medium', answer: '-8' },
  ];
  const decoys: DecoyEntry[] = [
    { id: 10, value: '12' },
    { id: 11, value: '20' },
  ];

  assert.match(
    validateDecoyValue('', decoys, questions) ?? '',
    /cannot be empty/i,
  );
  assert.match(
    validateDecoyValue('3.14', decoys, questions) ?? '',
    /must be an integer/i,
  );
  assert.match(
    validateDecoyValue('5.0', decoys, questions) ?? '',
    /must be an integer/i,
  );
  assert.match(
    validateDecoyValue('5abc', decoys, questions) ?? '',
    /must be an integer/i,
  );
  assert.match(
    validateDecoyValue('012', decoys, questions) ?? '',
    /Duplicate decoy/i,
  );
  assert.match(
    validateDecoyValue('05', decoys, questions) ?? '',
    /Matches Question #1/i,
  );
  assert.match(
    validateDecoyValue('-8', decoys, questions) ?? '',
    /Matches Question #2/i,
  );
  assert.equal(validateDecoyValue('-99', decoys, questions), null);
  assert.equal(validateDecoyValue('12', decoys, questions, 10), null);
});

test('parseDecoyLinesInput parses multi-line entries and detects batch duplicates and collisions', () => {
  const questions: QuestionBankEntry[] = [
    { id: 1, body: 'Q1', difficulty: 'easy', answer: '5' },
  ];
  const decoys: DecoyEntry[] = [{ id: 1, value: '100' }];

  const raw = ['07', '7', '-3', '05', '100', '4.5', '12abc'].join('\n');
  const parsed = parseDecoyLinesInput(raw, decoys, questions);

  assert.equal(parsed.lines.length, 7);
  assert.deepEqual(parsed.validValues, ['7', '-3']);
  assert.equal(parsed.errorCount, 5);
  assert.match(parsed.lines[1].errors[0], /Duplicate decoy in input/);
  assert.match(parsed.lines[3].errors[0], /Matches Question #1/);
  assert.match(parsed.lines[4].errors[0], /Already saved in decoys/);
  assert.match(parsed.lines[5].errors[0], /whole integer/i);
  assert.match(parsed.lines[6].errors[0], /whole integer/i);
});

test('getDecoyRequirementStatus enforces minimum 8 unique valid decoys without answer collisions', () => {
  const questions: QuestionBankEntry[] = [
    { id: 1, body: 'Q1', difficulty: 'easy', answer: '5' },
  ];

  const sevenDecoys: DecoyEntry[] = Array.from({ length: 7 }, (_, i) => ({
    id: i + 1,
    value: String(10 + i),
  }));
  const underMin = getDecoyRequirementStatus(sevenDecoys, questions);
  assert.equal(underMin.meetsMinimum, false);
  assert.equal(underMin.uniqueValidCount, 7);
  assert.equal(underMin.missingCount, 1);
  assert.match(underMin.message, /Need at least 8 decoys/);

  // Adding a colliding decoy ('05') and a duplicate ('010') must still fail min 8.
  const polluted = [
    ...sevenDecoys,
    { id: 8, value: '05' },
    { id: 9, value: '010' },
  ];
  const pollutedStatus = getDecoyRequirementStatus(polluted, questions);
  assert.equal(pollutedStatus.meetsMinimum, false);
  assert.equal(pollutedStatus.uniqueValidCount, 7);
  assert.equal(getDuplicateDecoyGroups(polluted).length, 1);
  assert.equal(getDecoyAnswerCollisions(polluted, questions).length, 1);

  const eightClean = [...sevenDecoys, { id: 8, value: '99' }];
  const metStatus = getDecoyRequirementStatus(eightClean, questions);
  assert.equal(metStatus.meetsMinimum, true);
  assert.equal(metStatus.uniqueValidCount, 8);
});

test('Mock R1 services support Question Bank + Decoy CRUD and cross-collision checks', async () => {
  const { questions, decoys } = createMockR1Services([], []);

  await questions.createQuestion({
    id: 1,
    body: 'First question',
    difficulty: 'easy',
    answer: '05',
  });
  assert.equal((await questions.listQuestions())[0].answer, '5');

  const addedDecoys = await decoys.addDecoys(['10', '-20', '030']);
  assert.deepEqual(
    addedDecoys.map((d) => d.value),
    ['10', '-20', '30'],
  );

  // Colliding with Question #1's answer must fail.
  await assert.rejects(() => decoys.addDecoys(['05']), /Matches Question #1/);

  // Updating question to collide with decoy 10 must fail.
  await assert.rejects(
    () =>
      questions.updateQuestion({
        id: 1,
        body: 'First question',
        difficulty: 'easy',
        answer: '010',
      }),
    /matches existing decoy/i,
  );

  const updatedDecoy = await decoys.updateDecoy(addedDecoys[0].id, '099');
  assert.equal(updatedDecoy.value, '99');

  await decoys.deleteDecoy(addedDecoys[1].id);
  assert.deepEqual(
    (await decoys.listDecoys()).map((d) => d.value),
    ['99', '30'],
  );

  await questions.deleteQuestion(1);
  assert.equal((await questions.listQuestions()).length, 0);

  await questions.createQuestion({
    id: 2,
    body: 'Second question',
    difficulty: 'easy',
    answer: '7',
  });
  await questions.deleteAllQuestions();
  assert.deepEqual(await questions.listQuestions(), []);

  await decoys.deleteAllDecoys();
  assert.deepEqual(await decoys.listDecoys(), []);
});

test('Supabase services target r1_questions, r1_answer_key, and r1_decoys and surface admin RLS errors', async () => {
  const questionsTable = new Map<
    number,
    { id: number; body: string; difficulty: string }
  >();
  const answersTable = new Map<
    number,
    { question_id: number; answer: string }
  >();
  const decoysTable = new Map<number, { id: number; value: string }>();
  let nextDecoyId = 1;
  let forcePermissionError = false;
  let forceQuestionReferenceError = false;

  const fakeSupabase = {
    from(table: string) {
      if (forcePermissionError) {
        const err = { code: '42501', message: 'new row violates row-level security' };
        return {
          select() {
            return {
              order() {
                return Promise.resolve({ data: null, error: err });
              },
              then(resolve: (val: unknown) => void) {
                resolve({ data: null, error: err });
              },
            };
          },
          insert() {
            return {
              select() {
                return Promise.resolve({ data: null, error: err });
              },
              then(resolve: (val: unknown) => void) {
                resolve({ error: err });
              },
            };
          },
          delete() {
            return {
              eq() {
                return Promise.resolve({ error: err });
              },
              not() {
                return Promise.resolve({ error: err });
              },
            };
          },
        };
      }

      if (table === 'r1_questions') {
        return {
          select() {
            return {
              order() {
                return Promise.resolve({
                  data: Array.from(questionsTable.values()).sort(
                    (a, b) => a.id - b.id,
                  ),
                  error: null,
                });
              },
            };
          },
          insert(row: { id: number; body: string; difficulty: string }) {
            if (questionsTable.has(row.id)) {
              return Promise.resolve({
                error: { code: '23505', message: 'duplicate key' },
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
                    if (!questionsTable.has(id)) {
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
              not(column: string, operator: string, value: null) {
                if (column !== 'id' || operator !== 'is' || value !== null) {
                  throw new Error('Unexpected question delete filter.');
                }
                if (forceQuestionReferenceError) {
                  return Promise.resolve({
                    error: {
                      code: '23503',
                      message: 'foreign key constraint violation',
                    },
                  });
                }
                questionsTable.clear();
                answersTable.clear();
                return Promise.resolve({ error: null });
              },
            };
          },
        };
      }

      if (table === 'r1_answer_key') {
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
              | Array<{ question_id: number; answer: string }>,
          ) {
            const list = Array.isArray(rows) ? rows : [rows];
            for (const row of list) {
              answersTable.set(row.question_id, row);
            }
            return Promise.resolve({ error: null });
          },
        };
      }

      if (table === 'r1_decoys') {
        return {
          select() {
            const rows = Array.from(decoysTable.values()).sort(
              (a, b) => a.id - b.id,
            );
            return {
              order() {
                return Promise.resolve({ data: rows, error: null });
              },
              then(resolve: (val: unknown) => void) {
                resolve({ data: rows, error: null });
              },
            };
          },
          insert(rows: Array<{ value: string }>) {
            const inserted = rows.map((r) => {
              const entry = { id: nextDecoyId++, value: r.value };
              decoysTable.set(entry.id, entry);
              return entry;
            });
            return {
              select() {
                return Promise.resolve({ data: inserted, error: null });
              },
            };
          },
          update(patch: { value: string }) {
            return {
              eq(_col: string, id: number) {
                return {
                  select() {
                    if (!decoysTable.has(id)) {
                      return Promise.resolve({ data: [], error: null });
                    }
                    const updated = { id, value: patch.value };
                    decoysTable.set(id, updated);
                    return Promise.resolve({ data: [updated], error: null });
                  },
                };
              },
            };
          },
          delete() {
            return {
              eq(_col: string, id: number) {
                decoysTable.delete(id);
                return Promise.resolve({ error: null });
              },
              not(column: string, operator: string, value: null) {
                if (column !== 'id' || operator !== 'is' || value !== null) {
                  throw new Error('Unexpected decoy delete filter.');
                }
                decoysTable.clear();
                return Promise.resolve({ error: null });
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  const questionService = createSupabaseQuestionBankService(fakeSupabase);
  const decoyService = createSupabaseDecoyService(fakeSupabase);

  await questionService.createQuestion({
    id: 1,
    body: 'Q1',
    difficulty: 'easy',
    answer: '007',
  });
  assert.deepEqual(await questionService.listQuestions(), [
    { id: 1, body: 'Q1', difficulty: 'easy', answer: '7' },
  ]);

  const createdDecoys = await decoyService.addDecoys(['15', '-3']);
  assert.equal(createdDecoys.length, 2);
  assert.deepEqual(
    (await decoyService.listDecoys()).map((d) => d.value),
    ['15', '-3'],
  );

  // Colliding with Q1 answer ('7') must fail before insert.
  await assert.rejects(
    () => decoyService.addDecoys(['07']),
    /Matches Question #1/,
  );

  const editedDecoy = await decoyService.updateDecoy(createdDecoys[0].id, '044');
  assert.equal(editedDecoy.value, '44');

  await decoyService.deleteDecoy(createdDecoys[1].id);
  assert.deepEqual(
    (await decoyService.listDecoys()).map((d) => d.value),
    ['44'],
  );

  await questionService.deleteAllQuestions();
  assert.deepEqual(await questionService.listQuestions(), []);
  await decoyService.deleteAllDecoys();
  assert.deepEqual(await decoyService.listDecoys(), []);

  forceQuestionReferenceError = true;
  await assert.rejects(
    () => questionService.deleteAllQuestions(),
    /Cannot delete all questions because generated grids or claims still reference them/,
  );
  forceQuestionReferenceError = false;

  // Admin-only RLS permission errors surface readable admin messages.
  forcePermissionError = true;
  await assert.rejects(
    () => questionService.deleteAllQuestions(),
    /Permission denied\. Sign in as an admin/i,
  );
  await assert.rejects(
    () => decoyService.deleteAllDecoys(),
    /Permission denied\. Sign in as an admin/i,
  );
  await assert.rejects(
    () => decoyService.listDecoys(),
    /Permission denied\. Sign in as an admin/i,
  );
  await assert.rejects(
    () => questionService.listQuestions(),
    /Permission denied\. Sign in as an admin/i,
  );
});
