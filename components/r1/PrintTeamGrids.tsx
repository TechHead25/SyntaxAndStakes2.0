'use client';

import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { getR1AdminGateway } from '@/lib/r1/client-gateway';
import { buildPrintGridSheets } from '@/lib/r1/print-grids';
import type { PrintableTeamGrid } from '@/lib/r1/types';

export function PrintTeamGrids() {
  const [grids, setGrids] = useState<PrintableTeamGrid[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qrCodes, setQrCodes] = useState<Map<number, string>>(new Map());
  const [qrError, setQrError] = useState<string | null>(null);
  const [includeSpareCopies, setIncludeSpareCopies] = useState(false);
  const [spareCopyCount, setSpareCopyCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getR1AdminGateway()
      .grids.listPrintableGrids()
      .then((printableGrids) => {
        if (!cancelled) setGrids(printableGrids);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Unable to load generated team grids.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (grids.length === 0) return;

    Promise.all(
      grids.map(async ({ team }) => [
        team.id,
        await QRCode.toDataURL(team.code, {
          errorCorrectionLevel: 'M',
          margin: 1,
          width: 256,
          color: { dark: '#000000', light: '#ffffff' },
        }),
      ] as const),
    )
      .then((codes) => {
        if (!cancelled) setQrCodes(new Map(codes));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setQrError(
            error instanceof Error
              ? error.message
              : 'Unable to generate team QR codes.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [grids]);

  const sheets = useMemo(
    () =>
      buildPrintGridSheets(
        grids,
        includeSpareCopies ? spareCopyCount : 0,
      ).map((sheet) => ({
        ...sheet,
        qrCode: sheet.teamId === null ? '' : qrCodes.get(sheet.teamId) ?? '',
      })),
    [grids, includeSpareCopies, qrCodes, spareCopyCount],
  );

  const canPrint =
    !loading &&
    !loadError &&
    !qrError &&
    grids.length > 0 &&
    qrCodes.size === grids.length;

  return (
    <main className="r1-print-page">
      <section className="r1-print-controls" aria-label="Print controls">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              M3 — Round 1 Coding Housie
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-neutral-950">
              Print Team Grids
            </h1>
          </div>
          <Link
            href="/admin/r1"
            className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-50"
          >
            Return to Round 1 Admin
          </Link>
        </div>

        {loading ? (
          <p role="status" className="mt-4 text-sm text-neutral-700">
            Loading existing generated grids…
          </p>
        ) : loadError ? (
          <p
            role="alert"
            className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          >
            {loadError}
          </p>
        ) : grids.length === 0 ? (
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            No generated grids were found. Generate the team grids from Round 1
            Admin before printing.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded border border-neutral-200 bg-white p-4">
              <p className="text-sm font-medium text-neutral-800">
                Teams to print:{' '}
                <span className="font-bold tabular-nums">{grids.length}</span>
              </p>
              <p className="text-sm font-medium text-neutral-800">
                Spare copies:{' '}
                <span className="font-bold tabular-nums">
                  {includeSpareCopies ? spareCopyCount : 0}
                </span>
              </p>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-neutral-800">
                <input
                  type="checkbox"
                  checked={includeSpareCopies}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setIncludeSpareCopies(checked);
                    if (checked && spareCopyCount === 0) {
                      setSpareCopyCount(1);
                    }
                    if (!checked) setSpareCopyCount(0);
                  }}
                  className="size-4 accent-neutral-900"
                />
                Include Spare Copies
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-neutral-700">
                Number of spare copies
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={spareCopyCount}
                  disabled={!includeSpareCopies}
                  onChange={(event) => {
                    const count = Number(event.target.value);
                    if (Number.isSafeInteger(count) && count >= 0) {
                      setSpareCopyCount(count);
                    }
                  }}
                  className="w-20 rounded border border-neutral-300 px-2 py-1 text-sm disabled:bg-neutral-100"
                />
              </label>
              <button
                type="button"
                disabled={!canPrint}
                onClick={() => window.print()}
                className="rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {qrError ? 'QR generation failed' : 'Print'}
              </button>
            </div>
            {qrError && (
              <p role="alert" className="mt-3 text-sm text-red-800">
                {qrError}
              </p>
            )}
          </>
        )}
      </section>

      {!loading && !loadError && grids.length > 0 && (
        <section
          className="r1-print-sheets"
          aria-label={`${sheets.length} printable team sheets`}
        >
          {sheets.map((sheet) => (
            <article key={sheet.id} className="r1-print-sheet">
              <header className="r1-print-sheet-header">
                <div className="r1-print-team-details">
                  <p className="r1-print-event-name">SYNTAX &amp; STAKES 2.0</p>
                  <p className="r1-print-team-code" aria-label="Team code">
                    {sheet.teamCode}
                  </p>
                  <p className="r1-print-team-name" aria-label="Team name">
                    {sheet.teamName}
                  </p>
                </div>
                {sheet.qrCode ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="r1-print-qr"
                    src={sheet.qrCode}
                    alt={`QR code for team ${sheet.teamCode}`}
                  />
                ) : (
                  <div className="r1-print-qr r1-print-qr-empty" aria-hidden="true" />
                )}
              </header>

              <p className="r1-print-instructions">
                Cross a cell and write the question number it answers. Max 7.
              </p>

              <div
                className="r1-print-grid"
                aria-label={`3 by 5 grid for ${sheet.teamCode || 'spare copy'}`}
              >
                {sheet.cells.map((cell) => (
                  <div key={cell.idx} className="r1-print-cell">
                    <div className="r1-print-cell-value">{cell.value}</div>
                    <div
                      className="r1-print-writing-space"
                      aria-label="Space to write a question number"
                    />
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
