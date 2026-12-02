"use client";

import { useMemo, useState } from "react";
import type { QuestionBankEntry } from "@/lib/r1/types";
import { parsePasteManyInput } from "@/lib/r1/validation";

interface PasteManyModalProps {
  isOpen: boolean;
  existingQuestions: QuestionBankEntry[];
  onClose: () => void;
  onImport: (entries: QuestionBankEntry[]) => Promise<void>;
}

const DIFFICULTY_BADGE: Record<string, string> = {
  easy: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-800",
  hard: "bg-rose-100 text-rose-800",
};

export function PasteManyModal({
  isOpen,
  existingQuestions,
  onClose,
  onImport,
}: PasteManyModalProps) {
  const [rawText, setRawText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const parsed = useMemo(
    () => parsePasteManyInput(rawText, existingQuestions),
    [rawText, existingQuestions]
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
      setRawText("");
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
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="paste-many-title"
              className="text-lg font-semibold text-slate-900"
            >
              Paste Many Questions (Tab-Separated)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Paste rows directly from Excel or Google Sheets. One question per
              line:{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">
                number ⇥ question ⇥ difficulty ⇥ answer
              </code>{" "}
              (or 3 columns without number).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          <div>
            <label
              htmlFor="paste-many-textarea"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Tab-Separated Input
            </label>
            <textarea
              id="paste-many-textarea"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                "1\tWhat is the time complexity of binary search?\teasy\tO(log n)\n2\tWhich protocol uses port 443 by default?\tmedium\tHTTPS"
              }
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {parsed.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800">
                  Preview ({parsed.rows.length} row
                  {parsed.rows.length === 1 ? "" : "s"})
                </span>
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                    {parsed.validCount} valid
                  </span>
                  {parsed.errorCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                      {parsed.errorCount} with errors
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">Question</th>
                      <th className="px-3 py-2 font-semibold">Difficulty</th>
                      <th className="px-3 py-2 font-semibold">Answer</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {parsed.rows.map((row) => {
                      const hasErrors = row.errors.length > 0;
                      return (
                        <tr
                          key={`${row.lineNumber}-${row.id}`}
                          className={hasErrors ? "bg-rose-50/70" : undefined}
                        >
                          <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-700">
                            {row.id > 0 ? `#${row.id}` : "—"}
                          </td>
                          <td className="max-w-xs truncate px-3 py-2 text-slate-800">
                            {row.body || (
                              <span className="italic text-rose-600">
                                empty
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                DIFFICULTY_BADGE[row.difficulty] ??
                                "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {row.difficulty}
                            </span>
                          </td>
                          <td className="max-w-[160px] truncate px-3 py-2 font-mono text-slate-800">
                            {row.answer || (
                              <span className="italic text-rose-600">
                                empty
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {hasErrors ? (
                              <ul className="space-y-0.5 text-rose-700">
                                {row.errors.map((err, idx) => (
                                  <li key={idx}>• {err}</li>
                                ))}
                              </ul>
                            ) : row.warnings.length > 0 ? (
                              <ul className="space-y-0.5 text-amber-700">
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

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
          <span className="text-xs text-slate-500">
            {parsed.errorCount > 0
              ? "Fix all highlighted errors before importing."
              : "Existing question numbers will be updated."}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleImport}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting
                ? "Importing..."
                : `Import ${parsed.validCount} Question${
                    parsed.validCount === 1 ? "" : "s"
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
