import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseGridGenerationService } from '../grid-generation.service';
import { createMockR1Services } from '../mock-r1.service';
import type { DecoyEntry, QuestionBankEntry } from '../types';
import { getGridReadinessStatus } from '../validation';

const validQuestions: QuestionBankEntry[] = Array.from(
  { length: 7 },
  (_, index) => ({
    id: index + 1,
    body: `Question ${index + 1}`,
    difficulty: 'easy',
    answer: String(100 + index),
  }),
);
const validDecoys: DecoyEntry[] = Array.from({ length: 8 }, (_, index) => ({
  id: index + 1,
  value: String(200 + index),
}));

test('grid readiness reports counts and allows exactly seven answers plus eight unique integer decoys', () => {
  const readiness = getGridReadinessStatus(validQuestions, validDecoys);

  assert.equal(readiness.questionCount, 7);
  assert.equal(readiness.answeredQuestionCount, 7);
  assert.equal(readiness.uniqueAnswerCount, 7);
  assert.equal(readiness.decoyCount, 8);
  assert.equal(readiness.uniqueDecoyCount, 8);
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.errors, []);
});

test('grid readiness blocks insufficient questions or decoys and missing answers', () => {
  const fewerQuestions = getGridReadinessStatus(
    validQuestions.slice(0, 6),
    validDecoys.slice(0, 7),
  );
  assert.equal(fewerQuestions.ready, false);
  assert.ok(fewerQuestions.errors.some((error) => /at least 7 questions/i.test(error)));
  assert.ok(fewerQuestions.errors.some((error) => /at least 8 decoys/i.test(error)));

  const missingAnswer = getGridReadinessStatus(
    validQuestions.map((question, index) =>
      index === 0 ? { ...question, answer: '' } : question,
    ),
    validDecoys,
  );
  assert.equal(missingAnswer.answeredQuestionCount, 6);
  assert.ok(missingAnswer.errors.some((error) => /missing a correct answer/i.test(error)));
});

test('grid readiness blocks numeric duplicates, decoy collisions, and non-integers', () => {
  const duplicateAnswers = validQuestions.map((question, index) =>
    index === 1 ? { ...question, answer: '0100' } : question,
  );
  const answerStatus = getGridReadinessStatus(duplicateAnswers, validDecoys);
  assert.equal(answerStatus.duplicateAnswers.length, 1);
  assert.ok(answerStatus.errors.some((error) => /answers must be unique/i.test(error)));

  const duplicateDecoys = [...validDecoys.slice(0, 7), { id: 8, value: '0200' }];
  const decoyStatus = getGridReadinessStatus(validQuestions, duplicateDecoys);
  assert.equal(decoyStatus.duplicateDecoys.length, 1);
  assert.equal(decoyStatus.uniqueDecoyCount, 7);
  assert.ok(decoyStatus.errors.some((error) => /decoys must be unique/i.test(error)));

  const collisionStatus = getGridReadinessStatus(validQuestions, [
    ...validDecoys.slice(0, 7),
    { id: 8, value: '0100' },
  ]);
  assert.equal(collisionStatus.answerDecoyCollisions.length, 1);
  assert.ok(collisionStatus.errors.some((error) => /decoy may match/i.test(error)));

  const integerStatus = getGridReadinessStatus(
    validQuestions.map((question, index) =>
      index === 0 ? { ...question, answer: '100.5' } : question,
    ),
    [...validDecoys.slice(0, 7), { id: 8, value: 'nope' }],
  );
  assert.equal(integerStatus.invalidAnswerCount, 1);
  assert.equal(integerStatus.invalidDecoyCount, 1);
  assert.ok(integerStatus.errors.some((error) => /correct answer.*not a valid integer/i.test(error)));
  assert.ok(integerStatus.errors.some((error) => /decoy.*not a valid integer/i.test(error)));
});

test('explicit mock grid service mirrors 15-cell grids with seven answers and eight decoys', async () => {
  const mocks = createMockR1Services(validQuestions, validDecoys);
  assert.equal(await mocks.grids.generateGrids(false), 50);

  const teams = await mocks.grids.listPreviewTeams();
  assert.equal(teams.length, 50);
  const grid = await mocks.grids.getGridForTeam(teams[0].id);
  assert.equal(grid.length, 15);
  assert.deepEqual(
    grid.map((cell) => cell.idx),
    Array.from({ length: 15 }, (_, index) => index),
  );
  assert.equal(
    grid.filter((cell) => validQuestions.some((question) => question.answer === cell.value))
      .length,
    7,
  );
  assert.equal(
    grid.filter((cell) => validDecoys.some((decoy) => decoy.value === cell.value))
      .length,
    8,
  );

  const lastTeamGrid = await mocks.grids.getGridForTeam(teams[49].id);
  assert.equal(lastTeamGrid.length, 15);
});

test('mock grid generation creates separate answer and decoy combinations per team', async () => {
  const questions = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    body: `Question ${index + 1}`,
    difficulty: 'easy' as const,
    answer: String(100 + index),
  }));
  const decoys = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    value: String(300 + index),
  }));
  const mocks = createMockR1Services(questions, decoys);
  await mocks.grids.generateGrids(false);
  const teams = await mocks.grids.listPreviewTeams();

  const firstGrid = await mocks.grids.getGridForTeam(teams[0].id);
  const secondGrid = await mocks.grids.getGridForTeam(teams[1].id);
  const valuesBelowDecoyRange = (grid: typeof firstGrid) =>
    grid
      .filter((cell) => Number(cell.value) < 300)
      .map((cell) => cell.value)
      .sort();
  const valuesInDecoyRange = (grid: typeof firstGrid) =>
    grid
      .filter((cell) => Number(cell.value) >= 300)
      .map((cell) => cell.value)
      .sort();

  assert.notDeepEqual(
    valuesBelowDecoyRange(firstGrid),
    valuesBelowDecoyRange(secondGrid),
  );
  assert.notDeepEqual(
    valuesInDecoyRange(firstGrid),
    valuesInDecoyRange(secondGrid),
  );
});

test('Supabase grid service calls the exact generation RPC, supports force, and returns team count', async () => {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const fakeSupabase = {
    rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: 4, error: null });
    },
  } as unknown as SupabaseClient;
  const service = createSupabaseGridGenerationService(fakeSupabase);

  assert.equal(await service.generateGrids(false), 4);
  assert.equal(await service.generateGrids(true), 4);
  assert.deepEqual(rpcCalls, [
    { name: 'r1_generate_grids', args: { p_force: false } },
    { name: 'r1_generate_grids', args: { p_force: true } },
  ]);
});

test('Supabase grid service preserves claims-exist and database errors', async () => {
  let rpcError: { code?: string; message: string } | null = {
    code: 'P0001',
    message: 'claims exist',
  };
  const fakeSupabase = {
    rpc() {
      return Promise.resolve({ data: null, error: rpcError });
    },
  } as unknown as SupabaseClient;
  const service = createSupabaseGridGenerationService(fakeSupabase);

  await assert.rejects(() => service.generateGrids(false), /^Error: claims exist$/);

  rpcError = { code: 'XX000', message: 'database unavailable' };
  await assert.rejects(
    () => service.generateGrids(false),
    /^Error: database unavailable$/,
  );
  rpcError = { code: '42501', message: 'permission denied' };
  await assert.rejects(
    () => service.generateGrids(false),
    /Permission denied.*admin/,
  );
});

test('grid preview uses r1_grid and strips claimed-question data from returned cells', async () => {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const rows = Array.from({ length: 15 }, (_, idx) => ({
    idx,
    value: String(300 + idx),
    claimed_question: idx === 0 ? 2 : null,
  }));
  const fakeSupabase = {
    rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: rows, error: null });
    },
  } as unknown as SupabaseClient;
  const service = createSupabaseGridGenerationService(fakeSupabase);

  const grid = await service.getGridForTeam(19);
  assert.equal(grid.length, 15);
  assert.deepEqual(grid[0], { idx: 0, value: '300' });
  assert.equal('claimed_question' in grid[0], false);
  assert.deepEqual(rpcCalls, [{ name: 'r1_grid', args: { p_team: 19 } }]);
});
