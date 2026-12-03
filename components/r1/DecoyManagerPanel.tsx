'use client';

import { useMemo, useState } from 'react';
import {
  MIN_DECOYS_FOR_GRIDS,
  type DecoyEntry,
  type QuestionBankEntry,
} from '@/lib/r1/types';
import {
  getDecoyAnswerCollisions,
  getDecoyRequirementStatus,
  getDuplicateDecoyMap,
  getInvalidDecoys,
  parseDecoyLinesInput,
  validateDecoyValue,
} from '@/lib/r1/validation';

interface DecoyManagerPanelProps {
  decoys: DecoyEntry[];
  questions: QuestionBankEntry[];
  loading: boolean;
  onAddDecoys: (values: string[]) => Promise<void>;
  onUpdateDecoy: (id: number, value: string) => Promise<void>;
  onDeleteDecoy: (id: number) => Promise<void>;
  onDeleteAllDecoys: () => Promise<void>;
}

export function DecoyManagerPanel({
  decoys,
  questions,
  loading,
  onAddDecoys,
  onUpdateDecoy,
  onDeleteDecoy,
  onDeleteAllDecoys,
}: DecoyManagerPanelProps) {
  const [textareaValue, setTextareaValue] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState<string | null>(null);

  const parsedBatch = useMemo(
    () => parseDecoyLinesInput(textareaValue, decoys, questions),
    [textareaValue, decoys, questions],
  );

  const requirementStatus = useMemo(
    () => getDecoyRequirementStatus(decoys, questions),
    [decoys, questions],
  );

  const duplicateDecoyMap = useMemo(
    () => getDuplicateDecoyMap(decoys),
    [decoys],
  );
  const answerCollisions = useMemo(
    () => getDecoyAnswerCollisions(decoys, questions),
    [decoys, questions],
  );
  const collisionByDecoyId = useMemo(() => {
    const map = new Map<number, { questionId: number; answer: string }>();
    for (const collision of answerCollisions) {
      map.set(collision.decoyId, {
        questionId: collision.questionId,
        answer: collision.questionAnswer,
      });
    }
    return map;
  }, [answerCollisions]);
  const invalidDecoys = useMemo(() => getInvalidDecoys(decoys), [decoys]);

  const canSaveBatch =
    !submittingBatch &&
    parsedBatch.validValues.length > 0 &&
    parsedBatch.errorCount === 0;

  async function handleSaveDecoys(e: React.FormEvent) {
    e.preventDefault();
    setBatchError(null);

    if (parsedBatch.lines.length === 0) {
      setBatchError('Enter at least one integer decoy (one per line).');
      return;
    }

    if (parsedBatch.errorCount > 0) {
      setBatchError('Resolve the highlighted line errors before saving.');
      return;
    }

    setSubmittingBatch(true);
    try {
      await onAddDecoys(parsedBatch.validValues);
      setTextareaValue('');
      setBatchError(null);
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : 'Failed to save decoys.',
      );
    } finally {
      setSubmittingBatch(false);
    }
  }

  function startEdit(entry: DecoyEntry) {
    setConfirmDeleteId(null);
    setEditingId(entry.id);
    setEditValue(entry.value);
    setEditError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError(null);
  }

  async function handleSaveEdit(id: number) {
    const validationError = validateDecoyValue(
      editValue,
      decoys,
      questions,
      id,
    );
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateDecoy(id, editValue);
      setEditingId(null);
      setEditError(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Failed to update decoy.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await onDeleteDecoy(id);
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
      submittingBatch ||
      savingEdit ||
      decoys.length === 0
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete all ${decoys.length} decoys? Existing generated grid values will remain unchanged.`,
    );
    if (!confirmed) return;

    setDeletingAll(true);
    setDeleteAllError(null);
    try {
      await onDeleteAllDecoys();
      setConfirmDeleteId(null);
      setEditingId(null);
    } catch (err) {
      setDeleteAllError(
        err instanceof Error ? err.message : 'Failed to delete all decoys.',
      );
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Status & Requirement Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Saved Decoys
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-neutral-950">
              {requirementStatus.totalCount}
            </span>
            <span className="text-xs text-neutral-500">
              ({requirementStatus.uniqueValidCount} valid unique)
            </span>
          </div>
          <p
            className={`mt-1 text-xs font-semibold ${
              requirementStatus.meetsMinimum
                ? 'text-emerald-700'
                : 'text-amber-800'
            }`}
          >
            Need at least {MIN_DECOYS_FOR_GRIDS} decoys
          </p>
        </div>

        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Grid Readiness
          </p>
          <div className="mt-2">
            {requirementStatus.meetsMinimum ? (
              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                {requirementStatus.message}
              </span>
            ) : (
              <span className="inline-flex rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                {requirementStatus.message}
              </span>
            )}
          </div>
        </div>

        <div className="rounded border border-neutral-300 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Collision &amp; Format Check
          </p>
          <div className="mt-2">
            {duplicateDecoyMap.size > 0 ||
            answerCollisions.length > 0 ||
            invalidDecoys.length > 0 ? (
              <span className="inline-flex rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">
                {answerCollisions.length} answer collision
                {answerCollisions.length === 1 ? '' : 's'} ·{' '}
                {duplicateDecoyMap.size} duplicate
                {duplicateDecoyMap.size === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                No collisions or invalid integers
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Saved Decoys Collision / Error Alert */}
      {(answerCollisions.length > 0 ||
        duplicateDecoyMap.size > 0 ||
        invalidDecoys.length > 0) && (
        <div
          role="alert"
          className="space-y-2 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-950"
        >
          {answerCollisions.length > 0 && (
            <div>
              <p className="font-semibold">
                Decoys Matching Correct Answers (r1_answer_key)
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-red-900">
                {answerCollisions.map((c) => (
                  <li key={`${c.decoyId}-${c.questionId}`}>
                    Decoy #{c.decoyId} (
                    <span className="font-mono font-semibold">
                      {c.decoyValue}
                    </span>
                    ) matches Question #{c.questionId}&apos;s answer (
                    <span className="font-mono">{c.questionAnswer}</span>).
                  </li>
                ))}
              </ul>
            </div>
          )}

          {duplicateDecoyMap.size > 0 && (
            <p className="text-xs font-medium text-red-900">
              Duplicate decoys detected in <code className="font-mono">r1_decoys</code>. Edit or delete colliding rows below.
            </p>
          )}

          {invalidDecoys.length > 0 && (
            <p className="text-xs font-medium text-red-900">
              Non-integer decoys detected:{' '}
              {invalidDecoys.map((d) => `"${d.value}"`).join(', ')}. Round 1
              decoys must be whole integers.
            </p>
          )}
        </div>
      )}

      {/* Multi-line Textarea Input */}
      <form
        onSubmit={handleSaveDecoys}
        noValidate
        className="rounded border border-neutral-300 bg-white p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-neutral-950">
              Add Decoys (One Integer Per Line)
            </h2>
            <p className="text-xs text-neutral-600">
              Saves to <code className="font-mono">r1_decoys.value</code>.
              Positive and negative integers allowed; decimals, letters,
              duplicates, and real answers are rejected.
            </p>
          </div>
          <span className="rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-semibold text-neutral-700">
            Need at least {MIN_DECOYS_FOR_GRIDS} decoys · Have{' '}
            {requirementStatus.uniqueValidCount}
          </span>
        </div>

        <label htmlFor="decoy-lines-textarea" className="sr-only">
          Decoy integers, one per line
        </label>
        <textarea
          id="decoy-lines-textarea"
          rows={5}
          value={textareaValue}
          onChange={(e) => {
            setTextareaValue(e.target.value);
            if (batchError) setBatchError(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Tab' || e.shiftKey) return;
            e.preventDefault();
            const textarea = e.currentTarget;
            const { selectionStart, selectionEnd, value } = textarea;
            const nextValue =
              value.slice(0, selectionStart) +
              '\t' +
              value.slice(selectionEnd);
            setTextareaValue(nextValue);
            if (batchError) setBatchError(null);
            requestAnimationFrame(() => {
              textarea.setSelectionRange(
                selectionStart + 1,
                selectionStart + 1,
              );
            });
          }}
          placeholder={'101\n-7\n256\n512'}
          className="w-full rounded border border-neutral-300 bg-neutral-50 p-3 font-mono text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:bg-white focus:outline-none"
        />
        <p className="mt-1 text-xs text-neutral-500">
          Tab inserts a tab character; use Enter to separate decoys. Tabs
          between digits make that line invalid.
        </p>

        {parsedBatch.lines.length > 0 && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">
                {parsedBatch.validValues.length} valid integer
                {parsedBatch.validValues.length === 1 ? '' : 's'}
              </span>
              {parsedBatch.errorCount > 0 && (
                <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">
                  {parsedBatch.errorCount} line error
                  {parsedBatch.errorCount === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {parsedBatch.errorCount > 0 && (
              <ul className="space-y-1 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                {parsedBatch.lines
                  .filter((line) => line.errors.length > 0)
                  .map((line) => (
                    <li key={line.lineNumber}>
                      <span className="font-mono font-semibold">
                        Line {line.lineNumber} (&ldquo;{line.rawValue}&rdquo;):
                      </span>{' '}
                      {line.errors.join(' ')}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}

        {batchError && (
          <p className="mt-2 text-xs font-medium text-red-700">{batchError}</p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-neutral-500">
            Numeric normalization treats <code className="font-mono">05</code>{' '}
            and <code className="font-mono">5</code> as identical.
          </span>
          <button
            type="submit"
            disabled={!canSaveBatch}
            className="rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {submittingBatch
              ? 'Saving Decoys…'
              : `Save ${parsedBatch.validValues.length} Decoy${
                  parsedBatch.validValues.length === 1 ? '' : 's'
                }`}
          </button>
        </div>
      </form>

      {/* Saved Decoys List */}
      <div className="overflow-hidden rounded border border-neutral-300 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-neutral-950">
            Saved Decoys ({decoys.length})
          </h3>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span className="text-xs text-neutral-500">
              Stored in <code className="font-mono">r1_decoys</code>
            </span>
            <button
              type="button"
              onClick={() => void handleDeleteAll()}
              disabled={
                loading ||
                deletingAll ||
                deletingId !== null ||
                submittingBatch ||
                savingEdit ||
                decoys.length === 0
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
            Loading decoys…
          </div>
        ) : decoys.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-neutral-800">
              No decoys saved yet.
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Enter integer decoys above (need at least {MIN_DECOYS_FOR_GRIDS}).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 text-left text-sm">
              <thead className="bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-600">
                <tr>
                  <th className="w-20 px-4 py-3">ID</th>
                  <th className="px-4 py-3">Decoy Value</th>
                  <th className="px-4 py-3">Validation Status</th>
                  <th className="w-40 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {decoys.map((decoy) => {
                  const isEditing = editingId === decoy.id;
                  const dupIds = duplicateDecoyMap.get(decoy.id);
                  const collision = collisionByDecoyId.get(decoy.id);
                  const isInvalidInt = invalidDecoys.some(
                    (d) => d.id === decoy.id,
                  );
                  const hasIssue = Boolean(dupIds || collision || isInvalidInt);

                  if (isEditing) {
                    return (
                      <tr key={decoy.id} className="bg-neutral-50 align-top">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-neutral-700">
                          #{decoy.id}
                        </td>
                        <td className="px-4 py-3" colSpan={2}>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Edit decoy ${decoy.id} value`}
                            value={editValue}
                            onChange={(e) => {
                              setEditValue(e.target.value);
                              if (editError) setEditError(null);
                            }}
                            className="w-full max-w-xs rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none"
                          />
                          {editError && (
                            <p className="mt-1 text-xs text-red-700">
                              {editError}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit(decoy.id)}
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
                      key={decoy.id}
                      className={
                        hasIssue ? 'bg-red-50/50' : 'hover:bg-neutral-50'
                      }
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-neutral-600">
                        #{decoy.id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-neutral-950">
                        {decoy.value}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {!hasIssue ? (
                          <span className="inline-flex rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            Valid integer
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {isInvalidInt && (
                              <span className="inline-flex rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                                Non-integer
                              </span>
                            )}
                            {dupIds && dupIds.length > 0 && (
                              <span className="inline-flex rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                                Duplicate decoy
                              </span>
                            )}
                            {collision && (
                              <span className="inline-flex rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                                Matches Q#{collision.questionId} (
                                {collision.answer})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {confirmDeleteId === decoy.id ? (
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === decoy.id}
                              onClick={() => void handleDelete(decoy.id)}
                              className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                            >
                              {deletingId === decoy.id ? 'Deleting…' : 'Confirm'}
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
                              onClick={() => startEdit(decoy)}
                              className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(decoy.id);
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
        )}
      </div>
    </div>
  );
}
