"use client";

import { useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { Button } from "@/app/_r2/ui/Button";
import { inputClass } from "@/app/_r2/ui/Field";
import { cx } from "@/app/_r2/ui/cx";
import { fmtTime, fmtTimeShort } from "@/app/_r2/time";
import type { TeamEntry } from "@/app/_r2/types";
import type { SubmitState } from "./phase";

const URL_RE = /^https?:\/\/[^\s]+$/i;

export function SubmitPanel({
  entry,
  submitState,
  deadline,
  onSubmitted,
}: {
  entry: TeamEntry | null;
  submitState: SubmitState;
  deadline: string | null;
  onSubmitted: () => void | Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitted = !!entry?.submitted_at;
  const open = submitState === "open";

  const submit = async () => {
    const v = url.trim();
    if (!v) return setError("Paste your project link first.");
    if (!URL_RE.test(v)) return setError("The link must start with http:// or https:// and contain no spaces.");
    setSaving(true);
    setError(null);
    try {
      const at = await r2().submitLink(v);
      notify.success(`Submitted at ${fmtTime(at)}`);
      setUrl("");
      await onSubmitted();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn’t submit. Try again.";
      setError(msg);
      notify.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="submit-heading" className="rounded-md border border-zinc-200 bg-white">
      <header className="border-b border-zinc-200 px-5 py-3">
        <h2 id="submit-heading" className="text-base font-semibold text-zinc-900">
          Your submission
        </h2>
      </header>

      <div className="space-y-4 px-5 py-4">
        {submitted ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <circle cx="8" cy="8" r="7" fill="#059669" />
                <path d="M4.8 8.3l2.1 2.1 4.3-4.6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Submitted at <span className="tabular-nums">{fmtTime(entry!.submitted_at)}</span>
            </p>
            {entry!.url && (
              <a href={entry!.url} target="_blank" rel="noopener noreferrer" className="mt-1.5 block break-all text-sm text-blue-700 hover:underline">
                {entry!.url}
              </a>
            )}
            {entry!.note && <p className="mt-1.5 text-sm text-emerald-900">Recorded by the organisers: {entry!.note}</p>}
          </div>
        ) : (
          <p className="rounded-md border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
            {open ? "Nothing submitted yet." : "Your team didn’t submit a link."}
          </p>
        )}

        {open ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            noValidate
          >
            <label htmlFor="project-url" className="text-sm font-medium text-zinc-900">
              {submitted ? "Update your project link" : "Project link"}
            </label>
            <input
              id="project-url"
              type="url"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="https://github.com/your-team/project"
              className={cx(inputClass, "mt-1.5 h-11 text-[15px]")}
              value={url}
              aria-invalid={!!error}
              aria-describedby={error ? "project-url-error" : "project-url-hint"}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError(null);
              }}
            />
            {error ? (
              <p id="project-url-error" className="mt-1.5 text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : (
              <p id="project-url-hint" className="mt-1.5 text-[13px] text-zinc-500">
                A repository, live site or shared folder. Make sure judges can open it.
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" loading={saving} className="mt-3 w-full">
              {submitted ? "Update link" : "Submit link"}
            </Button>
            <p className="mt-2.5 text-center text-[13px] tabular-nums text-zinc-600">
              {deadline ? (
                <>
                  You can {submitted ? "update" : "submit"} until <span className="font-semibold text-zinc-900">{fmtTimeShort(deadline)}</span>.
                </>
              ) : (
                <>You can update your link until the organisers close the round.</>
              )}
            </p>
          </form>
        ) : (
          <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800" role="status">
            {submitState === "deadline" && <>Submissions closed at {fmtTimeShort(deadline)}.</>}
            {submitState === "frozen" && <>Round 2 is closed for judging. Submissions can’t be changed.</>}
            {submitState === "closed" && <>Round 2 has ended. Submissions are closed.</>}
          </p>
        )}
      </div>
    </section>
  );
}
