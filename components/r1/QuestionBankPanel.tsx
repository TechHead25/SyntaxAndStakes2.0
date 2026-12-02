'use client';

import { useMemo, useState } from 'react';
import {
  DIFFICULTIES,
  MIN_QUESTIONS_FOR_GRIDS,
  TARGET_QUESTION_COUNT,
  type DecoyEntry,
  type Difficulty,
  type QuestionBankEntry,
  type QuestionFieldErrors,
} from '@/lib/r1/types';
import {
  getDecoyAnswerCollisions,
  getDuplicateAnswerGroups,
  getDuplicateAnswerMap,
  getInvalidAnswerQuestions,
  getNextQuestionId,
  hasFieldErrors,
  normalizeNumericValue,
  validateQuestionEntry,
} from '@/lib/r1/validation';
import { PasteManyModal } from './PasteManyModal';

interface QuestionBankPanelProps {
  questions: QuestionBankEntry[];
  decoys: DecoyEntry[];
  loading: boolean;
  onCreate: (entry: QuestionBankEntry) => Promise<void>;
  onUpdate: (entry: QuestionBankEntry) => Promise<void>;
  onBulkImport: (entries: QuestionBankEntry[]) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onDeleteAll: () => Promise<void>;
}

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  easy: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  medium: 'border-amber-200 bg-amber-50 text-amber-800',
  hard: 'border-red-200 bg-red-50 text-red-800',
};

export function QuestionBankPanel({
  questions,
  decoys,
  loading,
  onCreate,
  onUpdate,
  onBulkImport,
  onDelete,
  onDeleteAll,
}: QuestionBankPanelProps) {
  const [customNewId, setCustomNewId] = useState<string | null>(null);
  const [newBody, setNewBody] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>('easy');
  const [newAnswer, setNewAnswer] = useState('');
  const [addErrors, setAddErrors] = useState<QuestionFieldErrors>({});
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<Difficulty>('easy');
  const [editAnswer, setEditAnswer] = useState('');
  const [editErrors, setEditErrors] = useState<QuestionFieldErrors>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | Difficulty>(
    'all',
  );
  const [pasteOpen, setPasteOpen] = useState(false);

  const effectiveNewId = customNewId ?? String(getNextQuestionId(questions));

  const duplicateGroups = useMemo(
    () => getDuplicateAnswerGroups(questions),
    [questions],
  );
  const duplicateMap = useMemo(
    () => getDuplicateAnswerMap(questions),
    [questions],
  );
  const invalidAnswerQuestions = useMemo(
    () => getInvalidAnswerQuestions(questions),
    [questions],
  );
  const decoyCollisions = useMemo(
    () => getDecoyAnswerCollisions(decoys, questions),
    [decoys, questions],
  );
  const decoyCollisionByQuestionId = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const collision of decoyCollisions) {
      const list = map.get(collision.questionId) ?? [];
      list.push(collision.decoyValue);
      map.set(collision.questionId, list);
    }
    return map;
  }, [decoyCollisions]);

  const difficultyCounts = useMemo(() => {
    return questions.reduce(
      (acc, q) => {
        acc[q.difficulty] += 1;
        return acc;
      },
      { easy: 0, medium: 0, hard: 0 },
    );
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) {
        return false;
      }
      if (!query) return true;
      return (
        String(q.id).includes(query) ||
        q.body.toLowerCase().includes(query) ||
        q.answer.toLowerCase().includes(query) ||
        normalizeNumericValue(q.answer).includes(query)
      );
    });
  }, [questions, searchQuery, difficultyFilter]);

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedId = Number(effectiveNewId.trim());
    const candidate = {
      id: parsedId,
      body: newBody,
      difficulty: newDifficulty,
      answer: newAnswer,
    };

    const errors = validateQuestionEntry(candidate, questions, 'create', decoys);
    setAddErrors(errors);
    if (hasFieldErrors(errors)) {
      return;
    }

    setAdding(true);
    try {
      await onCreate({
        id: parsedId,
        body: newBody.trim(),
        difficulty: newDifficulty,
        answer: newAnswer.trim(),
      });
      setCustomNewId(null);
      setNewBody('');
      setNewAnswer('');
      setAddErrors({});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to create question.';
      setAddErrors({ general: msg });
    } finally {
      setAdding(false);
    }
  }

  function startEdit(entry: QuestionBankEntry) {
    setConfirmDeleteId(null);
    setEditingId(entry.id);
    setEditBody(entry.body);
    setEditDifficulty(entry.difficulty);
    setEditAnswer(entry.answer);
    setEditErrors({});
  }

  function cancelEdit() {
    setEditingId(null);
    setEditErrors({});
  }

  async function handleSaveEdit(id: number) {
    const candidate = {
      id,
      body: editBody,
      difficulty: editDifficulty,
      answer: editAnswer,
    };

    const errors = validateQuestionEntry(candidate, questions, 'edit', decoys);
    setEditErrors(errors);
    if (hasFieldErrors(errors)) {
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdate({
        id,
        body: editBody.trim(),
        difficulty: editDifficulty,
        answer: editAnswer.trim(),
      });
      setEditingId(null);
      setEditErrors({});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update question.';
      setEditErrors({ general: msg });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
      if (editingId === id) {
        setEditingId(null);
      }
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDeleteAll() {
    if (
      deletingAll ||
      deletingId !== null ||
      adding ||
      savingEdit ||
      questions.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete all ${questions.length} questions and their answer-key entries? Existing grids or claims will not be removed, and may prevent deletion.`,
    );
    if (!confirmed) return;

    setDeletingAll(true);
    setDeleteAllError(null);
    try {
      await onDeleteAll();
      setConfirmDeleteId(null);
      setEditingId(null);
    } catch (err) {
      setDeleteAllError(
        err instanceof Error ? err.message : 'Failed to delete all questions.',
      );
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Total Questions
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-neutral-950">
              {questions.length}
            </span>
            <span className="text-xs text-neutral-500">
              / {TARGET_QUESTION_COUNT} target
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-600">
            {questions.length >= MIN_QUESTIONS_FOR_GRIDS
              ? `Ready for grids (min ${MIN_QUESTIONS_FOR_GRIDS} met)`
              : `Need ${MIN_QUESTIONS_FOR_GRIDS - questions.length} more for grid generation`}
          </p>
        </div>

        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Difficulty Split
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-800">
              Easy: {difficultyCounts.easy}
            </span>
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
              Med: {difficultyCounts.medium}
            </span>
            <span className="rounded border border-red-200 bg-red-50 px-2 py-1 text-red-800">
              Hard: {difficultyCounts.hard}
            </span>
          </div>
        </div>

        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Integer Answer Check
          </p>
          <div className="mt-2">
            {invalidAnswerQuestions.length > 0 ? (
              <span className="inline-flex rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">
                {invalidAnswerQuestions.length} non-integer answer
                {invalidAnswerQuestions.length === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                All answers valid integers
              </span>
            )}
          </div>
        </div>

        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Duplicates &amp; Collisions
          </p>
          <div className="mt-2">
            {duplicateGroups.length > 0 || decoyCollisions.length > 0 ? (
              <span className="inline-flex rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">
                {duplicateGroups.length} dup · {decoyCollisions.length} decoy
                hit{decoyCollisions.length === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                All answers unique
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Warning Banners */}
      {(duplicateGroups.length > 0 ||
        invalidAnswerQuestions.length > 0 ||
        decoyCollisions.length > 0) && (
        <div
          role="alert"
          className="space-y-2 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-950"
        >
          {duplicateGroups.length > 0 && (
            <div>
              <p className="font-semibold">Duplicate Answers Detected</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-red-900">
                {duplicateGroups.map((group) => (
                  <li key={group.normalizedAnswer}>
                    Numeric value{' '}
                    <span className="font-mono font-semibold">
                      {group.normalizedAnswer}
                    </span>{' '}
                    shared by questions{' '}
                    {group.questionIds.map((id) => `#${id}`).join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {invalidAnswerQuestions.length > 0 && (
            <div>
              <p className="font-semibold">Invalid Non-Integer Answers</p>
              <p className="text-xs text-red-900">
                Round 1 requires integer-only answers. Fix questions:{' '}
                {invalidAnswerQuestions.map((q) => `#${q.id}`).join(', ')}.
              </p>
            </div>
          )}

          {decoyCollisions.length > 0 && (
            <div>
              <p className="font-semibold">
                Answers Colliding With Saved Decoys
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-red-900">
                {decoyCollisions.map((c) => (
                  <li key={`${c.questionId}-${c.decoyId}`}>
                    Question #{c.questionId} ({c.questionAnswer}) matches Decoy #
                    {c.decoyId} ({c.decoyValue})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Add Question Form */}
      <form
        onSubmit={handleAddSubmit}
        noValidate
        className="rounded border border-neutral-300 bg-white p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-950">
              Add Question
            </h2>
            <p className="text-xs text-neutral-600">
              Saves to <code className="font-mono">r1_questions</code> and{' '}
              <code className="font-mono">r1_answer_key</code>. Answers must be
              integers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPasteOpen(true)}
            className="rounded border border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-900 hover:bg-neutral-100"
          >
            Paste Many (TSV)
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-2">
            <label
              htmlFor="new-question-id"
              className="mb-1 block text-xs font-semibold text-neutral-700"
            >
              Number (#)
            </label>
            <input
              id="new-question-id"
              type="number"
              min={1}
              step={1}
              value={effectiveNewId}
              onChange={(e) => {
                setCustomNewId(e.target.value);
                if (addErrors.id) setAddErrors((p) => ({ ...p, id: undefined }));
              }}
              className="w-full rounded border border-neutral-300 px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none"
            />
            {addErrors.id && (
              <p className="mt-1 text-xs text-red-700">{addErrors.id}</p>
            )}
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="new-question-body"
              className="mb-1 block text-xs font-semibold text-neutral-700"
            >
              Question Text
            </label>
            <input
              id="new-question-body"
              type="text"
              value={newBody}
              placeholder="e.g. How many bits are in an IPv4 address?"
              onChange={(e) => {
                setNewBody(e.target.value);
                if (addErrors.body)
                  setAddErrors((p) => ({ ...p, body: undefined }));
              }}
              className="w-full rounded border border-neutral-300 px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none"
            />
            {addErrors.body && (
              <p className="mt-1 text-xs text-red-700">{addErrors.body}</p>
            )}
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="new-question-difficulty"
              className="mb-1 block text-xs font-semibold text-neutral-700"
            >
              Difficulty
            </label>
            <select
              id="new-question-difficulty"
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value as Difficulty)}
              className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm capitalize text-neutral-950 focus:border-neutral-900 focus:outline-none"
            >
              {DIFFICULTIES.map((diff) => (
                <option key={diff} value={diff}>
                  {diff}
                </option>
              ))}
            </select>
            {addErrors.difficulty && (
              <p className="mt-1 text-xs text-red-700">
                {addErrors.difficulty}
              </p>
            )}
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="new-question-answer"
              className="mb-1 block text-xs font-semibold text-neutral-700"
            >
              Answer (Integer)
            </label>
            <div className="flex gap-2">
              <input
                id="new-question-answer"
                type="text"
                inputMode="numeric"
                value={newAnswer}
                placeholder="e.g. 32 or -5"
                onChange={(e) => {
                  setNewAnswer(e.target.value);
                  if (addErrors.answer)
                    setAddErrors((p) => ({ ...p, answer: undefined }));
                }}
                className="w-full rounded border border-neutral-300 px-3 py-2 font-mono text-sm text-neutral-950 placeholder:font-sans placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={adding}
                className="shrink-0 rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
              >
                {adding ? 'Adding…' : 'Add'}
              </button>
            </div>
            {addErrors.answer && (
              <p className="mt-1 text-xs text-red-700">{addErrors.answer}</p>
            )}
          </div>
        </div>

        {addErrors.general && (
          <p className="mt-3 text-xs font-medium text-red-700">
            {addErrors.general}
          </p>
        )}
      </form>

      {/* Filter & Table */}
      <div className="overflow-hidden rounded border border-neutral-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', ...DIFFICULTIES] as const).map((level) => {
              const active = difficultyFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficultyFilter(level)}
                  className={`rounded px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    active
                      ? 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search #, question, or integer…"
              aria-label="Search questions"
              className="w-full rounded border border-neutral-300 px-3 py-1.5 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none sm:w-64"
            />
            <button
              type="button"
              onClick={() => void handleDeleteAll()}
              disabled={
                loading ||
                deletingAll ||
                deletingId !== null ||
                adding ||
                savingEdit ||
                questions.length === 0
              }
              className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deletingAll ? 'Deleting all…' : 'Delete all'}
            </button>
          </div>
        </div>

        {deleteAllError && (
          <p
            role="alert"
            className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-900"
          >
            {deleteAllError}
          </p>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            Loading questions…
          </div>
        ) : filteredQuestions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-neutral-800">
              {questions.length === 0
                ? 'No questions in the bank yet.'
                : 'No questions match the current filter.'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              {questions.length === 0
                ? 'Add questions above or use "Paste Many (TSV)" to bulk import.'
                : 'Try clearing the search query or switching difficulty filter.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-neutral-200 text-left text-sm">
                <thead className="bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-600">
                  <tr>
                    <th className="w-16 px-4 py-3">#</th>
                    <th className="px-4 py-3">Question</th>
                    <th className="w-36 px-4 py-3">Difficulty</th>
                    <th className="w-56 px-4 py-3">Answer</th>
                    <th className="w-40 px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredQuestions.map((q) => {
                    const isEditing = editingId === q.id;
                    const conflictingIds = duplicateMap.get(q.id);
                    const decoyMatches = decoyCollisionByQuestionId.get(q.id);
                    const isInvalidAnswer = invalidAnswerQuestions.some(
                      (item) => item.id === q.id,
                    );
                    const hasIssue = Boolean(
                      conflictingIds || decoyMatches || isInvalidAnswer,
                    );

                    if (isEditing) {
                      return (
                        <tr key={q.id} className="bg-neutral-50 align-top">
                          <td className="px-4 py-3 font-mono font-semibold text-neutral-800">
                            #{q.id}
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              aria-label={`Edit question ${q.id} text`}
                              value={editBody}
                              onChange={(e) => {
                                setEditBody(e.target.value);
                                if (editErrors.body)
                                  setEditErrors((p) => ({
                                    ...p,
                                    body: undefined,
                                  }));
                              }}
                              className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none"
                            />
                            {editErrors.body && (
                              <p className="mt-1 text-xs text-red-700">
                                {editErrors.body}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              aria-label={`Edit question ${q.id} difficulty`}
                              value={editDifficulty}
                              onChange={(e) =>
                                setEditDifficulty(e.target.value as Difficulty)
                              }
                              className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-sm capitalize text-neutral-950 focus:border-neutral-900 focus:outline-none"
                            >
                              {DIFFICULTIES.map((diff) => (
                                <option key={diff} value={diff}>
                                  {diff}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Edit question ${q.id} answer`}
                              value={editAnswer}
                              onChange={(e) => {
                                setEditAnswer(e.target.value);
                                if (editErrors.answer)
                                  setEditErrors((p) => ({
                                    ...p,
                                    answer: undefined,
                                  }));
                              }}
                              className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none"
                            />
                            {editErrors.answer && (
                              <p className="mt-1 text-xs text-red-700">
                                {editErrors.answer}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={savingEdit}
                                onClick={() => void handleSaveEdit(q.id)}
                                className="rounded bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
                              >
                                {savingEdit ? 'Saving…' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={q.id}
                        className={
                          hasIssue ? 'bg-red-50/40' : 'hover:bg-neutral-50'
                        }
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-neutral-800">
                          #{q.id}
                        </td>
                        <td className="px-4 py-3 text-neutral-950">{q.body}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded border px-2.5 py-0.5 text-xs font-semibold capitalize ${DIFFICULTY_STYLES[q.difficulty]}`}
                          >
                            {q.difficulty}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            {q.answer.trim().length === 0 ? (
                              <span className="inline-flex rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                                Missing answer
                              </span>
                            ) : (
                              <span className="font-mono text-sm text-neutral-950">
                                {q.answer}
                              </span>
                            )}
                            {isInvalidAnswer && q.answer.trim().length > 0 && (
                              <div>
                                <span className="inline-flex rounded bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                                  Non-integer answer
                                </span>
                              </div>
                            )}
                            {conflictingIds && conflictingIds.length > 0 && (
                              <div>
                                <span className="inline-flex rounded bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                                  Duplicate of{' '}
                                  {conflictingIds
                                    .map((id) => `#${id}`)
                                    .join(', ')}
                                </span>
                              </div>
                            )}
                            {decoyMatches && decoyMatches.length > 0 && (
                              <div>
                                <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                  Matches decoy ({decoyMatches.join(', ')})
                                </span>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {confirmDeleteId === q.id ? (
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === q.id}
                                onClick={() => void handleDelete(q.id)}
                                className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                              >
                                {deletingId === q.id ? 'Deleting…' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(q)}
                                className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setConfirmDeleteId(q.id);
                                }}
                                className="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-neutral-200 md:hidden">
              {filteredQuestions.map((q) => {
                const isEditing = editingId === q.id;
                const conflictingIds = duplicateMap.get(q.id);
                const decoyMatches = decoyCollisionByQuestionId.get(q.id);
                const isInvalidAnswer = invalidAnswerQuestions.some(
                  (item) => item.id === q.id,
                );
                const hasIssue = Boolean(
                  conflictingIds || decoyMatches || isInvalidAnswer,
                );

                if (isEditing) {
                  return (
                    <div key={q.id} className="space-y-3 bg-neutral-50 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-semibold text-neutral-800">
                          Editing #{q.id}
                        </span>
                        <select
                          aria-label={`Edit question ${q.id} difficulty`}
                          value={editDifficulty}
                          onChange={(e) =>
                            setEditDifficulty(e.target.value as Difficulty)
                          }
                          className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs capitalize text-neutral-950"
                        >
                          {DIFFICULTIES.map((diff) => (
                            <option key={diff} value={diff}>
                              {diff}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <input
                          type="text"
                          value={editBody}
                          onChange={(e) => {
                            setEditBody(e.target.value);
                            if (editErrors.body)
                              setEditErrors((p) => ({ ...p, body: undefined }));
                          }}
                          className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        {editErrors.body && (
                          <p className="mt-1 text-xs text-red-700">
                            {editErrors.body}
                          </p>
                        )}
                      </div>
                      <div>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editAnswer}
                          onChange={(e) => {
                            setEditAnswer(e.target.value);
                            if (editErrors.answer)
                              setEditErrors((p) => ({
                                ...p,
                                answer: undefined,
                              }));
                          }}
                          className="w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono text-sm"
                        />
                        {editErrors.answer && (
                          <p className="mt-1 text-xs text-red-700">
                            {editErrors.answer}
                          </p>
                        )}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(q.id)}
                          className="rounded bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {savingEdit ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={q.id}
                    className={`space-y-2 p-4 ${hasIssue ? 'bg-red-50/40' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-neutral-800">
                        #{q.id}
                      </span>
                      <span
                        className={`inline-flex rounded border px-2.5 py-0.5 text-xs font-semibold capitalize ${DIFFICULTY_STYLES[q.difficulty]}`}
                      >
                        {q.difficulty}
                      </span>
                    </div>
                    <p className="text-sm text-neutral-950">{q.body}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs">
                        <span className="text-neutral-500">Answer: </span>
                        <span className="font-mono font-semibold text-neutral-950">
                          {q.answer || 'Missing'}
                        </span>
                        {isInvalidAnswer && (
                          <span className="ml-2 inline-flex rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">
                            Non-integer
                          </span>
                        )}
                        {conflictingIds && conflictingIds.length > 0 && (
                          <span className="ml-2 inline-flex rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">
                            Dup of {conflictingIds.map((id) => `#${id}`).join(', ')}
                          </span>
                        )}
                        {decoyMatches && decoyMatches.length > 0 && (
                          <span className="ml-2 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            Matches decoy
                          </span>
                        )}
                      </div>

                      {confirmDeleteId === q.id ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === q.id}
                            onClick={() => void handleDelete(q.id)}
                            className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            {deletingId === q.id ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(q)}
                            className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(q.id)}
                            className="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <PasteManyModal
        isOpen={pasteOpen}
        existingQuestions={questions}
        existingDecoys={decoys}
        onClose={() => setPasteOpen(false)}
        onImport={onBulkImport}
      />
    </div>
  );
}
