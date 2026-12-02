'use client';

import { useMemo, useState } from 'react';
import type { DecoyEntry, QuestionBankEntry } from '@/lib/r1/types';
import { parsePasteManyInput } from '@/lib/r1/validation';

interface PasteManyModalProps {
  isOpen: boolean;
  existingQuestions: QuestionBankEntry[];
  existingDecoys: DecoyEntry[];
  onClose: () => void;
  onImport: (entries: QuestionBankEntry[]) => Promise<void>;
}

const DIFFICULTY_BADGE: Record<string, string> = {
  easy: 'bg-emerald-100 text-emerald-800',
  medium: 'bg-amber-100 text-amber-800',
  hard: 'bg-red-100 text-red-800',
};

export function PasteManyModal({
  isOpen,
  existingQuestions,
  existingDecoys,
  onClose,
  onImport,
}: PasteManyModalProps) {
  const [rawText, setRawText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const parsed = useMemo(
    () => parsePasteManyInput(rawText, existingQuestions, existingDecoys),
    [rawText, existingQuestions, existingDecoys],
  );

  if (!isOpen) return null;

  const canImport =
    !submitting && parsed.rows.length > 0 && parsed.errorCount === 0;

  async function handleImport() {
    if (!canImport) return;
    setSubmitting(true);
    try {
      const entries: QuestionBankEntry[] = parsed.rows.map((row) => ({
        id: row.id,
        body: row.body,
        difficulty: row.difficulty,
        answer: row.answer,
      }));
      await onImport(entries);
      setRawText('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-many-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-neutral-300 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-neutral-200 px-6 py-4">
          <div>
            <h2
              id="paste-many-title"
              className="text-lg font-semibold text-neutral-950"
            >
              Paste Many Questions (Tab-Separated)
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              One question per line:{' '}
              <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-800">
                number ⇥ question ⇥ difficulty ⇥ integer_answer
              </code>{' '}
              (answers must be integers).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950"
            aria-label="Close modal"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <label
                htmlFor="paste-many-textarea"
                className="text-xs font-semibold uppercase tracking-wide text-neutral-600"
              >
                Tab-Separated Input
              </label>
              <p
                aria-label="Row format: number, question, difficulty, integer answer, separated by tabs"
                className="text-xs text-neutral-600"
              >
                Format:{' '}
                <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-neutral-800">
                  number
                </code>{' '}
                <span aria-hidden="true">→</span>{' '}
                <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-neutral-800">
                  question
                </code>{' '}
                <span aria-hidden="true">→</span>{' '}
                <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-neutral-800">
                  easy | medium | hard
                </code>{' '}
                <span aria-hidden="true">→</span>{' '}
                <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-neutral-800">
                  integer answer
                </code>
              </p>
            </div>
            <textarea
              id="paste-many-textarea"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Tab' || e.shiftKey) return;
                e.preventDefault();
                const textarea = e.currentTarget;
                const { selectionStart, selectionEnd, value } = textarea;
                const nextValue =
                  value.slice(0, selectionStart) +
                  '\t' +
                  value.slice(selectionEnd);
                setRawText(nextValue);
                requestAnimationFrame(() => {
                  textarea.setSelectionRange(
                    selectionStart + 1,
                    selectionStart + 1,
                  );
                });
              }}
              placeholder={
                '1\tHow many bits are in a byte?\teasy\t8\n2\tWhich HTTP status code means Not Found?\tmedium\t404'
              }
              className="w-full rounded border border-neutral-300 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:bg-white focus:outline-none"
            />
          </div>

          {parsed.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-neutral-800">
                  Preview ({parsed.rows.length} row
                  {parsed.rows.length === 1 ? '' : 's'})
                </span>
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">
                    {parsed.validCount} valid
                  </span>
                  {parsed.errorCount > 0 && (
                    <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">
                      {parsed.errorCount} with errors
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-64 overflow-auto rounded border border-neutral-200">
                <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
                  <thead className="sticky top-0 bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">Question</th>
                      <th className="px-3 py-2 font-semibold">Difficulty</th>
                      <th className="px-3 py-2 font-semibold">Answer</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 bg-white">
                    {parsed.rows.map((row) => {
                      const hasErrors = row.errors.length > 0;
                      return (
                        <tr
                          key={`${row.lineNumber}-${row.id}`}
                          className={hasErrors ? 'bg-red-50/70' : undefined}
                        >
                          <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-neutral-800">
                            {row.id > 0 ? `#${row.id}` : '—'}
                          </td>
                          <td className="max-w-xs truncate px-3 py-2 text-neutral-900">
                            {row.body || (
                              <span className="italic text-red-700">empty</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                DIFFICULTY_BADGE[row.difficulty] ??
                                'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {row.difficulty}
                            </span>
                          </td>
                          <td className="max-w-[160px] truncate px-3 py-2 font-mono text-neutral-900">
                            {row.answer || (
                              <span className="italic text-red-700">empty</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {hasErrors ? (
                              <ul className="space-y-0.5 text-red-700">
                                {row.errors.map((err, idx) => (
                                  <li key={idx}>• {err}</li>
                                ))}
                              </ul>
                            ) : row.warnings.length > 0 ? (
                              <ul className="space-y-0.5 text-amber-800">
                                {row.warnings.map((warn, idx) => (
                                  <li key={idx}>• {warn}</li>
                                ))}
                              </ul>
                            ) : (
                              <span className="font-medium text-emerald-700">
                                Ready
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 bg-neutral-50 px-6 py-4">
          <span className="text-xs text-neutral-600">
            {parsed.errorCount > 0
              ? 'Fix all highlighted errors before importing.'
              : 'Existing question numbers will be updated.'}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleImport}
              className="rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              {submitting
                ? 'Importing…'
                : `Import ${parsed.validCount} Question${
                    parsed.validCount === 1 ? '' : 's'
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
