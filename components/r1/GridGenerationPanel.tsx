'use client';

import { useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import type {
  DecoyEntry,
  GridPreviewCell,
  GridPreviewTeam,
  QuestionBankEntry,
} from '@/lib/r1/types';
import { getGridReadinessStatus } from '@/lib/r1/validation';
import type { R1AdminGateway } from '@/lib/r1/client-gateway';

interface GridGenerationPanelProps {
  gateway: R1AdminGateway;
  questions: QuestionBankEntry[];
  decoys: DecoyEntry[];
  loadingBanks: boolean;
}

export function GridGenerationPanel({
  gateway,
  questions,
  decoys,
  loadingBanks,
}: GridGenerationPanelProps) {
  const toast = useToast();
  const readiness = useMemo(
    () => getGridReadinessStatus(questions, decoys),
    [questions, decoys],
  );
  const [generating, setGenerating] = useState(false);
  const [claimsExist, setClaimsExist] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generatedCount, setGeneratedCount] = useState<number | null>(null);
  const [teams, setTeams] = useState<GridPreviewTeam[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [preview, setPreview] = useState<GridPreviewCell[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function loadTeamGrid(teamId: number) {
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const cells = await gateway.grids.getGridForTeam(teamId);
      setPreview(cells);
      setSelectedTeamId(String(teamId));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load the team grid.';
      setPreviewError(message);
      toast.error(message);
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleGenerate(force: boolean) {
    if (generating || loadingBanks || !readiness.ready) return;
    if (
      force &&
      !window.confirm(
        'Force generation will clear existing Round 1 claims and submissions before replacing the grids. Continue?',
      )
    ) {
      return;
    }

    setGenerating(true);
    setGenerationError(null);
    setClaimsExist(false);
    try {
      const count = await gateway.grids.generateGrids(force);
      setGeneratedCount(count);
      setTeams([]);
      setPreview([]);
      setSelectedTeamId('');
      toast.success(`Generated for ${count} teams.`);

      try {
        const availableTeams = await gateway.grids.listPreviewTeams();
        setTeams(availableTeams);
        if (availableTeams.length > 0) {
          await loadTeamGrid(availableTeams[0].id);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load preview teams.';
        setPreviewError(message);
        toast.error(message);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Grid generation failed.';
      setGenerationError(message);
      if (!force && message === 'claims exist') {
        setClaimsExist(true);
      }
      toast.error(message);
    } finally {
      setGenerating(false);
    }
  }

  const answerDuplicateWarning = readiness.duplicateAnswers
    .map(
      (group) =>
        `${group.displayAnswer} (Questions ${group.questionIds.map((id) => `#${id}`).join(', ')})`,
    )
    .join('; ');
  const decoyDuplicateWarning = readiness.duplicateDecoys
    .map(
      (group) =>
        `${group.displayValue} (Decoys ${group.decoyIds.map((id) => `#${id}`).join(', ')})`,
    )
    .join('; ');
  const collisionWarning = readiness.answerDecoyCollisions
    .map(
      (collision) =>
        `Decoy ${collision.decoyValue} matches Question #${collision.questionId}'s answer.`,
    )
    .join(' ');

  return (
    <section
      role="tabpanel"
      aria-label="Generate Grids"
      className="space-y-5 rounded border border-neutral-200 bg-white p-5"
    >
      <header>
        <h2 className="text-lg font-semibold text-neutral-950">
          Generate Grids
        </h2>
        <p className="mt-1 text-sm text-neutral-600">
          Each team grid contains exactly 15 shuffled cells: 7 correct-answer
          values and 8 decoy values. The cell values do not identify which are
          correct.
        </p>
      </header>

      <div className="rounded border border-neutral-200 bg-neutral-50 p-4">
        <h3 className="font-semibold text-neutral-900">Bank readiness</h3>
        {loadingBanks ? (
          <p className="mt-2 text-sm text-neutral-600">Loading bank status…</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <ReadinessMetric
                label="Questions"
                value={readiness.questionCount}
              />
              <ReadinessMetric
                label="Questions with answers"
                value={readiness.answeredQuestionCount}
              />
              <ReadinessMetric
                label="Unique correct answers"
                value={readiness.uniqueAnswerCount}
              />
              <ReadinessMetric label="Decoys" value={readiness.decoyCount} />
              <ReadinessMetric
                label="Unique decoys"
                value={readiness.uniqueDecoyCount}
              />
            </dl>

            {readiness.ready ? (
              <p className="mt-4 rounded border border-emerald-300 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
                Ready to generate. The database will perform final validation.
              </p>
            ) : (
              <div
                role="alert"
                className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900"
              >
                <p className="font-semibold">
                  Fix these items before generating:
                </p>
                <ul className="mt-1 list-inside list-disc space-y-1">
                  {readiness.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            )}

            {answerDuplicateWarning && (
              <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                Duplicate answer warning: {answerDuplicateWarning}
              </p>
            )}
            {decoyDuplicateWarning && (
              <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                Duplicate decoy warning: {decoyDuplicateWarning}
              </p>
            )}
            {collisionWarning && (
              <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                Answer/decoy collision warning: {collisionWarning}
              </p>
            )}
            {readiness.invalidAnswerCount > 0 && (
              <p className="mt-3 text-sm text-red-800">
                Every correct answer must be an integer. Review the Question
                Bank.
              </p>
            )}
            {readiness.invalidDecoyCount > 0 && (
              <p className="mt-1 text-sm text-red-800">
                Every decoy must be an integer. Review Decoy Management.
              </p>
            )}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleGenerate(false)}
          disabled={loadingBanks || generating || !readiness.ready}
          className="rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {generating ? 'Generating…' : 'Generate Grids'}
        </button>
        {generating && (
          <span role="status" className="text-sm text-neutral-600">
            Generating grids for all teams…
          </span>
        )}
      </div>

      {generationError && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {generationError}
        </p>
      )}
      {claimsExist && (
        <div className="space-y-3 rounded border border-red-400 bg-red-50 p-4 text-sm text-red-950">
          <p>
            Existing claims were found. Force generation will clear existing
            claims and submissions before replacing the grids.
          </p>
          <button
            type="button"
            onClick={() => void handleGenerate(true)}
            disabled={generating}
            className="rounded bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Force Generate
          </button>
        </div>
      )}

      {generatedCount !== null && (
        <p
          role="status"
          className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-950"
        >
          Generated for {generatedCount} teams.
        </p>
      )}

      {generatedCount !== null && teams.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="r1-grid-preview-team"
              className="text-sm font-semibold text-neutral-800"
            >
              Preview team
            </label>
            <select
              id="r1-grid-preview-team"
              value={selectedTeamId}
              onChange={(event) => {
                const teamId = Number(event.target.value);
                if (Number.isInteger(teamId)) void loadTeamGrid(teamId);
              }}
              disabled={loadingPreview}
              className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm"
            >
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.code} — {team.name}
                </option>
              ))}
            </select>
            {loadingPreview && (
              <span role="status" className="text-sm text-neutral-600">
                Loading grid…
              </span>
            )}
          </div>
          {previewError && (
            <p role="alert" className="text-sm text-red-800">
              {previewError}
            </p>
          )}
          {preview.length === 15 && (
            <div
              aria-label="Generated grid preview"
              className="grid grid-cols-5 gap-2"
            >
              {preview.map((cell) => (
                <div
                  key={cell.idx}
                  className="flex min-h-16 items-center justify-center rounded border border-neutral-300 bg-white p-3 text-center text-lg font-semibold text-neutral-950"
                >
                  {cell.value}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ReadinessMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-neutral-200 bg-white p-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </dt>
      <dd className="mt-1 text-xl font-bold tabular-nums text-neutral-950">
        {value}
      </dd>
    </div>
  );
}
