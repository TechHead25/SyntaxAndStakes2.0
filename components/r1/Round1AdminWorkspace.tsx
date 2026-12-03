'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import { getR1AdminGateway, type R1AdminGateway } from '@/lib/r1/client-gateway';
import type { DecoyEntry, QuestionBankEntry } from '@/lib/r1/types';
import { DecoyManagerPanel } from './DecoyManagerPanel';
import { GridGenerationPanel } from './GridGenerationPanel';
import { QuestionBankPanel } from './QuestionBankPanel';

type ActiveTab = 'questions' | 'decoys' | 'grids';

interface Round1AdminWorkspaceProps {
  gateway?: R1AdminGateway;
}

export function Round1AdminWorkspace({ gateway }: Round1AdminWorkspaceProps) {
  const toast = useToast();
  const activeGateway = useMemo(
    () => gateway ?? getR1AdminGateway(),
    [gateway],
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('questions');
  const [questions, setQuestions] = useState<QuestionBankEntry[]>([]);
  const [decoys, setDecoys] = useState<DecoyEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    const [questionList, decoyList] = await Promise.all([
      activeGateway.questions.listQuestions(),
      activeGateway.decoys.listDecoys(),
    ]);
    return { questionList, decoyList };
  }, [activeGateway]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { questionList, decoyList } = await fetchAll();
      setQuestions(questionList);
      setDecoys(decoyList);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to load Round 1 data.';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [fetchAll, toast]);

  useEffect(() => {
    let cancelled = false;
    fetchAll()
      .then(({ questionList, decoyList }) => {
        if (cancelled) return;
        setQuestions(questionList);
        setDecoys(decoyList);
        setLoadError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : 'Failed to load Round 1 data.';
        setLoadError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchAll, toast]);

  async function handleCreateQuestion(entry: QuestionBankEntry) {
    try {
      const created = await activeGateway.questions.createQuestion(entry);
      setQuestions((prev) =>
        [...prev, created].sort((a, b) => a.id - b.id),
      );
      toast.success(`Question #${created.id} added.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to add question.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleUpdateQuestion(entry: QuestionBankEntry) {
    try {
      const updated = await activeGateway.questions.updateQuestion(entry);
      setQuestions((prev) =>
        prev.map((q) => (q.id === updated.id ? updated : q)),
      );
      toast.success(`Question #${updated.id} updated.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update question.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleBulkImportQuestions(entries: QuestionBankEntry[]) {
    try {
      await activeGateway.questions.bulkUpsertQuestions(entries);
      const refreshed = await activeGateway.questions.listQuestions();
      setQuestions(refreshed);
      toast.success(
        `Imported ${entries.length} question${entries.length === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk import failed.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleDeleteQuestion(id: number) {
    try {
      await activeGateway.questions.deleteQuestion(id);
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      toast.success(`Question #${id} deleted.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete question.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleDeleteAllQuestions() {
    try {
      await activeGateway.questions.deleteAllQuestions();
      setQuestions([]);
      toast.success('All questions and answer-key entries deleted.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete all questions.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleAddDecoys(values: string[]) {
    try {
      const added = await activeGateway.decoys.addDecoys(values);
      setDecoys((prev) => [...prev, ...added].sort((a, b) => a.id - b.id));
      toast.success(
        `Saved ${added.length} decoy${added.length === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save decoys.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleUpdateDecoy(id: number, value: string) {
    try {
      const updated = await activeGateway.decoys.updateDecoy(id, value);
      setDecoys((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      toast.success(`Decoy #${updated.id} updated.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update decoy.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleDeleteDecoy(id: number) {
    try {
      await activeGateway.decoys.deleteDecoy(id);
      setDecoys((prev) => prev.filter((d) => d.id !== id));
      toast.success(`Decoy #${id} deleted.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete decoy.';
      toast.error(msg);
      throw err;
    }
  }

  async function handleDeleteAllDecoys() {
    try {
      await activeGateway.decoys.deleteAllDecoys();
      setDecoys([]);
      toast.success('All decoys deleted.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete all decoys.';
      toast.error(msg);
      throw err;
    }
  }

  return (
    <main className="r1-admin-theme mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            M3 — Round 1 Coding Housie
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-neutral-950">
            Round 1 Administration
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeGateway.mode === 'mock' ? (
            <span className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
              Dev Mock Mode (NEXT_PUBLIC_USE_MOCKS=true)
            </span>
          ) : (
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
              Supabase Live
            </span>
          )}
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Round 1 Tabs */}
      <div
        role="tablist"
        aria-label="Round 1 Admin Sections"
        className="flex flex-wrap items-center gap-2 border-b border-neutral-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'questions'}
          onClick={() => setActiveTab('questions')}
          className={`rounded px-3.5 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'questions'
              ? 'bg-neutral-900 text-white'
              : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          Question Bank ({questions.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'decoys'}
          onClick={() => setActiveTab('decoys')}
          className={`rounded px-3.5 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'decoys'
              ? 'bg-neutral-900 text-white'
              : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          Decoys ({decoys.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grids'}
          onClick={() => setActiveTab('grids')}
          className={`rounded px-3.5 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'grids'
              ? 'bg-neutral-900 text-white'
              : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          Generate Grids
        </button>

        <Link
          href="/admin/r1/print"
          className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
        >
          Print Team Grids
        </Link>
        <Link
          href="/admin/r1/results"
          className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
        >
          Enter Results
        </Link>

        {(['Leaderboard'] as const).map((label) => (
          <span
            key={label}
            title="Upcoming stage"
            className="cursor-not-allowed rounded border border-dashed border-neutral-300 bg-neutral-100 px-3 py-2 text-xs font-medium text-neutral-400"
          >
            {label}
          </span>
        ))}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          {loadError}
        </div>
      )}

      {activeTab === 'questions' ? (
        <QuestionBankPanel
          questions={questions}
          decoys={decoys}
          loading={loading}
          onCreate={handleCreateQuestion}
          onUpdate={handleUpdateQuestion}
          onBulkImport={handleBulkImportQuestions}
          onDelete={handleDeleteQuestion}
          onDeleteAll={handleDeleteAllQuestions}
        />
      ) : activeTab === 'decoys' ? (
        <DecoyManagerPanel
          decoys={decoys}
          questions={questions}
          loading={loading}
          onAddDecoys={handleAddDecoys}
          onUpdateDecoy={handleUpdateDecoy}
          onDeleteDecoy={handleDeleteDecoy}
          onDeleteAllDecoys={handleDeleteAllDecoys}
        />
      ) : (
        <GridGenerationPanel
          gateway={activeGateway}
          questions={questions}
          decoys={decoys}
          loadingBanks={loading}
        />
      )}
    </main>
  );
}
