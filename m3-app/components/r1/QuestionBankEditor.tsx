"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getQuestionBankGateway,
  type QuestionBankGateway,
} from "@/lib/r1/client-gateway";
import {
  DIFFICULTIES,
  MIN_QUESTIONS_FOR_GRIDS,
  TARGET_QUESTION_COUNT,
  type Difficulty,
  type QuestionBankEntry,
  type QuestionFieldErrors,
  type SessionInfo,
} from "@/lib/r1/types";
import {
  getDuplicateAnswerGroups,
  getDuplicateAnswerMap,
  getNextQuestionId,
  hasFieldErrors,
  validateQuestionEntry,
} from "@/lib/r1/validation";
import { PasteManyModal } from "./PasteManyModal";
import { ToastList, type ToastMessage, type ToastVariant } from "./Toast";

interface QuestionBankEditorProps {
  gateway?: QuestionBankGateway;
}

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  easy: "border-emerald-200 bg-emerald-50 text-emerald-800",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  hard: "border-rose-200 bg-rose-50 text-rose-800",
};

export function QuestionBankEditor({ gateway }: QuestionBankEditorProps) {
  const activeGateway = useMemo(
    () => gateway ?? getQuestionBankGateway(),
    [gateway]
  );

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [questions, setQuestions] = useState<QuestionBankEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add form state
  const [newId, setNewId] = useState("1");
  const [newBody, setNewBody] = useState("");
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>("easy");
  const [newAnswer, setNewAnswer] = useState("");
  const [addErrors, setAddErrors] = useState<QuestionFieldErrors>({});
  const [adding, setAdding] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editDifficulty, setEditDifficulty] = useState<Difficulty>("easy");
  const [editAnswer, setEditAnswer] = useState("");
  const [editErrors, setEditErrors] = useState<QuestionFieldErrors>({});
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Filters & modals
  const [searchQuery, setSearchQuery] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<"all" | Difficulty>(
    "all"
  );
  const [pasteOpen, setPasteOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((variant: ToastVariant, message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, variant, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const fetchBankSnapshot = useCallback(async () => {
    const sessionInfo = await activeGateway.getSessionInfo();
    if (
      sessionInfo.mode === "supabase" &&
      (!sessionInfo.authenticated || sessionInfo.role !== "admin")
    ) {
      return { sessionInfo, list: [] as QuestionBankEntry[] };
    }
    const list = await activeGateway.service.listQuestions();
    return { sessionInfo, list };
  }, [activeGateway]);

  const refreshData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { sessionInfo, list } = await fetchBankSnapshot();
      setSession(sessionInfo);
      setQuestions(list);
      setNewId(String(getNextQuestionId(list)));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load questions.";
      setLoadError(message);
      pushToast("error", message);
    } finally {
      setLoading(false);
    }
  }, [fetchBankSnapshot, pushToast]);

  useEffect(() => {
    let cancelled = false;
    fetchBankSnapshot()
      .then(({ sessionInfo, list }) => {
        if (cancelled) return;
        setSession(sessionInfo);
        setLoadError(null);
        setQuestions(list);
        setNewId(String(getNextQuestionId(list)));
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Failed to load questions.";
        setLoadError(message);
        pushToast("error", message);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchBankSnapshot, pushToast]);

  const duplicateGroups = useMemo(
    () => getDuplicateAnswerGroups(questions),
    [questions]
  );
  const duplicateMap = useMemo(
    () => getDuplicateAnswerMap(questions),
    [questions]
  );

  const missingAnswerCount = useMemo(
    () => questions.filter((q) => q.answer.trim().length === 0).length,
    [questions]
  );

  const difficultyCounts = useMemo(() => {
    return questions.reduce(
      (acc, q) => {
        acc[q.difficulty] += 1;
        return acc;
      },
      { easy: 0, medium: 0, hard: 0 }
    );
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (difficultyFilter !== "all" && q.difficulty !== difficultyFilter) {
        return false;
      }
      if (!query) return true;
      return (
        String(q.id).includes(query) ||
        q.body.toLowerCase().includes(query) ||
        q.answer.toLowerCase().includes(query)
      );
    });
  }, [questions, searchQuery, difficultyFilter]);

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedId = Number(newId.trim());
    const candidate = {
      id: parsedId,
      body: newBody,
      difficulty: newDifficulty,
      answer: newAnswer,
    };

    const errors = validateQuestionEntry(candidate, questions, "create");
    setAddErrors(errors);
    if (hasFieldErrors(errors)) {
      return;
    }

    setAdding(true);
    try {
      const created = await activeGateway.service.createQuestion({
        id: parsedId,
        body: newBody.trim(),
        difficulty: newDifficulty,
        answer: newAnswer.trim(),
      });
      const nextList = [...questions, created].sort((a, b) => a.id - b.id);
      setQuestions(nextList);
      setNewId(String(getNextQuestionId(nextList)));
      setNewBody("");
      setNewAnswer("");
      setAddErrors({});
      pushToast("success", `Question #${created.id} added.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to create question.";
      setAddErrors({ general: msg });
      pushToast("error", msg);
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

    const errors = validateQuestionEntry(candidate, questions, "edit");
    setEditErrors(errors);
    if (hasFieldErrors(errors)) {
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await activeGateway.service.updateQuestion({
        id,
        body: editBody.trim(),
        difficulty: editDifficulty,
        answer: editAnswer.trim(),
      });
      setQuestions((prev) =>
        prev.map((q) => (q.id === updated.id ? updated : q))
      );
      setEditingId(null);
      setEditErrors({});
      pushToast("success", `Question #${updated.id} updated.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update question.";
      setEditErrors({ general: msg });
      pushToast("error", msg);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await activeGateway.service.deleteQuestion(id);
      const nextList = questions.filter((q) => q.id !== id);
      setQuestions(nextList);
      setNewId(String(getNextQuestionId(nextList)));
      setConfirmDeleteId(null);
      if (editingId === id) {
        setEditingId(null);
      }
      pushToast("success", `Question #${id} deleted.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to delete question.";
      pushToast("error", msg);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleBulkImport(entries: QuestionBankEntry[]) {
    try {
      await activeGateway.service.bulkUpsertQuestions(entries);
      const refreshed = await activeGateway.service.listQuestions();
      setQuestions(refreshed);
      setNewId(String(getNextQuestionId(refreshed)));
      pushToast(
        "success",
        `Imported ${entries.length} question${entries.length === 1 ? "" : "s"}.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Bulk import failed.";
      pushToast("error", msg);
      throw err;
    }
  }

  async function handleSignOut() {
    try {
      await activeGateway.signOut();
      await refreshData();
      pushToast("info", "Signed out.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign out failed.";
      pushToast("error", msg);
    }
  }

  // Auth / Role gates for live Supabase mode
  if (!loading && session?.mode === "supabase" && !session.authenticated) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Admin Sign-In Required
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Supabase Row Level Security blocks anonymous access to{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
            r1_questions
          </code>{" "}
          and{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
            r1_answer_key
          </code>
          . Sign in with an admin account to manage the Question Bank.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          Go to Admin Login
        </Link>
      </div>
    );
  }

  if (
    !loading &&
    session?.mode === "supabase" &&
    session.authenticated &&
    session.role !== "admin"
  ) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
        <h2 className="text-lg font-semibold text-amber-900">
          Admin Role Required
        </h2>
        <p className="mt-2 text-sm text-amber-800">
          Signed in as{" "}
          <span className="font-semibold">
            {session.email ?? session.displayName ?? "current user"}
          </span>{" "}
          with role{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">
            {session.role ?? "none"}
          </code>
          . Only users with <code className="font-mono">admin</code> role can
          edit Round 1 questions and answers.
        </p>
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-5 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-900 transition hover:bg-amber-100"
        >
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Connection / Mode Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {session?.mode === "mock" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-semibold text-amber-800">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Local Mock Mode (configure .env.local for live Supabase)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Supabase Connected
              {session?.email ? ` · ${session.email}` : ""}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          {session?.mode === "supabase" && session.authenticated && (
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Summary & Validation Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Questions
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {questions.length}
            </span>
            <span className="text-xs text-slate-500">
              / {TARGET_QUESTION_COUNT} target
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {questions.length >= MIN_QUESTIONS_FOR_GRIDS
              ? `Ready for grids (min ${MIN_QUESTIONS_FOR_GRIDS} met)`
              : `Need ${MIN_QUESTIONS_FOR_GRIDS - questions.length} more for grid generation`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Difficulty Split
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-800">
              Easy: {difficultyCounts.easy}
            </span>
            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
              Med: {difficultyCounts.medium}
            </span>
            <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-rose-800">
              Hard: {difficultyCounts.hard}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Answer Key Integrity
          </p>
          <div className="mt-2">
            {missingAnswerCount > 0 ? (
              <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                {missingAnswerCount} missing answer
                {missingAnswerCount === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                All answers present
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Duplicate Answers
          </p>
          <div className="mt-2">
            {duplicateGroups.length > 0 ? (
              <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                Warning: {duplicateGroups.length} duplicate group
                {duplicateGroups.length === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                All answers unique
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Duplicate Answer Warning Banner */}
      {duplicateGroups.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <div className="flex items-center gap-2 font-semibold">
            <span>Duplicate Answers Detected</span>
          </div>
          <p className="mt-1 text-xs text-rose-800">
            Grid generation rejects duplicate answers (case- and
            whitespace-insensitive). Resolve these collisions:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {duplicateGroups.map((group) => (
              <li key={group.normalizedAnswer}>
                <span className="font-mono font-semibold">
                  &ldquo;{group.displayAnswer}&rdquo;
                </span>{" "}
                shared by questions{" "}
                {group.questionIds.map((id) => `#${id}`).join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          {loadError}
        </div>
      )}

      {/* Add Question Form */}
      <form
        onSubmit={handleAddSubmit}
        noValidate
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Add Question
            </h2>
            <p className="text-xs text-slate-500">
              Saves directly to <code className="font-mono">r1_questions</code>{" "}
              and <code className="font-mono">r1_answer_key</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPasteOpen(true)}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            Paste Many (TSV)
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-2">
            <label
              htmlFor="new-question-id"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Number (#)
            </label>
            <input
              id="new-question-id"
              type="number"
              min={1}
              step={1}
              value={newId}
              onChange={(e) => {
                setNewId(e.target.value);
                if (addErrors.id) setAddErrors((p) => ({ ...p, id: undefined }));
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {addErrors.id && (
              <p className="mt-1 text-xs text-rose-600">{addErrors.id}</p>
            )}
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="new-question-body"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Question Text
            </label>
            <input
              id="new-question-body"
              type="text"
              value={newBody}
              placeholder="e.g. What is the output of 1 + '1' in JS?"
              onChange={(e) => {
                setNewBody(e.target.value);
                if (addErrors.body)
                  setAddErrors((p) => ({ ...p, body: undefined }));
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {addErrors.body && (
              <p className="mt-1 text-xs text-rose-600">{addErrors.body}</p>
            )}
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="new-question-difficulty"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Difficulty
            </label>
            <select
              id="new-question-difficulty"
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value as Difficulty)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm capitalize text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {DIFFICULTIES.map((diff) => (
                <option key={diff} value={diff}>
                  {diff}
                </option>
              ))}
            </select>
            {addErrors.difficulty && (
              <p className="mt-1 text-xs text-rose-600">
                {addErrors.difficulty}
              </p>
            )}
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="new-question-answer"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Answer
            </label>
            <div className="flex gap-2">
              <input
                id="new-question-answer"
                type="text"
                value={newAnswer}
                placeholder="Exact answer"
                onChange={(e) => {
                  setNewAnswer(e.target.value);
                  if (addErrors.answer)
                    setAddErrors((p) => ({ ...p, answer: undefined }));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="submit"
                disabled={adding}
                className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {adding ? "Adding..." : "Add"}
              </button>
            </div>
            {addErrors.answer && (
              <p className="mt-1 text-xs text-rose-600">{addErrors.answer}</p>
            )}
          </div>
        </div>

        {addErrors.general && (
          <p className="mt-3 text-xs font-medium text-rose-600">
            {addErrors.general}
          </p>
        )}
      </form>

      {/* Filter Toolbar + Question Bank Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", ...DIFFICULTIES] as const).map((level) => {
              const active = difficultyFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficultyFilter(level)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    active
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search #, question, or answer..."
            aria-label="Search questions"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-64"
          />
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading questions...
          </div>
        ) : filteredQuestions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {questions.length === 0
                ? "No questions in the bank yet."
                : "No questions match the current filter."}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {questions.length === 0
                ? 'Add questions above or use "Paste Many (TSV)" to bulk import.'
                : "Try clearing the search query or switching difficulty filter."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="w-16 px-4 py-3">#</th>
                    <th className="px-4 py-3">Question</th>
                    <th className="w-36 px-4 py-3">Difficulty</th>
                    <th className="w-56 px-4 py-3">Answer</th>
                    <th className="w-40 px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQuestions.map((q) => {
                    const isEditing = editingId === q.id;
                    const conflictingIds = duplicateMap.get(q.id);
                    const hasMissingAnswer = q.answer.trim().length === 0;

                    if (isEditing) {
                      return (
                        <tr key={q.id} className="bg-indigo-50/40 align-top">
                          <td className="px-4 py-3 font-mono font-semibold text-slate-800">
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
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                            {editErrors.body && (
                              <p className="mt-1 text-xs text-rose-600">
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
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm capitalize text-slate-900 focus:border-indigo-500 focus:outline-none"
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
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                            />
                            {editErrors.answer && (
                              <p className="mt-1 text-xs text-rose-600">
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
                                className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {savingEdit ? "Saving..." : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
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
                          conflictingIds || hasMissingAnswer
                            ? "bg-rose-50/40"
                            : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-700">
                          #{q.id}
                        </td>
                        <td className="px-4 py-3 text-slate-900">{q.body}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${DIFFICULTY_STYLES[q.difficulty]}`}
                          >
                            {q.difficulty}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            {hasMissingAnswer ? (
                              <span className="inline-flex rounded bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">
                                Missing answer
                              </span>
                            ) : (
                              <span className="font-mono text-sm text-slate-900">
                                {q.answer}
                              </span>
                            )}
                            {conflictingIds && conflictingIds.length > 0 && (
                              <div>
                                <span className="inline-flex rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                                  Duplicate of{" "}
                                  {conflictingIds
                                    .map((id) => `#${id}`)
                                    .join(", ")}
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
                                className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                              >
                                {deletingId === q.id
                                  ? "Deleting..."
                                  : "Confirm"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(q)}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setConfirmDeleteId(q.id);
                                }}
                                className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-50"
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

            {/* Mobile Card List */}
            <div className="divide-y divide-slate-200 md:hidden">
              {filteredQuestions.map((q) => {
                const isEditing = editingId === q.id;
                const conflictingIds = duplicateMap.get(q.id);
                const hasMissingAnswer = q.answer.trim().length === 0;

                if (isEditing) {
                  return (
                    <div key={q.id} className="space-y-3 bg-indigo-50/40 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-semibold text-slate-800">
                          Editing #{q.id}
                        </span>
                        <select
                          aria-label={`Edit question ${q.id} difficulty`}
                          value={editDifficulty}
                          onChange={(e) =>
                            setEditDifficulty(e.target.value as Difficulty)
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs capitalize text-slate-900"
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
                          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                        {editErrors.body && (
                          <p className="mt-1 text-xs text-rose-600">
                            {editErrors.body}
                          </p>
                        )}
                      </div>
                      <div>
                        <input
                          type="text"
                          value={editAnswer}
                          onChange={(e) => {
                            setEditAnswer(e.target.value);
                            if (editErrors.answer)
                              setEditErrors((p) => ({
                                ...p,
                                answer: undefined,
                              }));
                          }}
                          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                        />
                        {editErrors.answer && (
                          <p className="mt-1 text-xs text-rose-600">
                            {editErrors.answer}
                          </p>
                        )}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(q.id)}
                          className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {savingEdit ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={q.id}
                    className={`space-y-2 p-4 ${
                      conflictingIds || hasMissingAnswer ? "bg-rose-50/40" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-700">
                        #{q.id}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${DIFFICULTY_STYLES[q.difficulty]}`}
                      >
                        {q.difficulty}
                      </span>
                    </div>
                    <p className="text-sm text-slate-900">{q.body}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs">
                        <span className="text-slate-500">Answer: </span>
                        {hasMissingAnswer ? (
                          <span className="font-semibold text-rose-700">
                            Missing
                          </span>
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {q.answer}
                          </span>
                        )}
                        {conflictingIds && conflictingIds.length > 0 && (
                          <span className="ml-2 inline-flex rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">
                            Matches{" "}
                            {conflictingIds.map((id) => `#${id}`).join(", ")}
                          </span>
                        )}
                      </div>

                      {confirmDeleteId === q.id ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === q.id}
                            onClick={() => void handleDelete(q.id)}
                            className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            {deletingId === q.id ? "Deleting..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(q)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(q.id)}
                            className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700"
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
        onClose={() => setPasteOpen(false)}
        onImport={handleBulkImport}
      />

      <ToastList toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
