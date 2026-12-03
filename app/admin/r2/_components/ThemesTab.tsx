"use client";

import { Fragment, useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useAction } from "@/app/_r2/hooks";
import { Button } from "@/app/_r2/ui/Button";
import { ConfirmButton } from "@/app/_r2/ui/ConfirmButton";
import { Field, inputClass, controlHeight } from "@/app/_r2/ui/Field";
import { Empty, Panel } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, th, thNum, tdNum, thead } from "@/app/_r2/ui/table";
import type { Theme } from "@/app/_r2/types";
import type { AdminData } from "./useAdminData";

export function ThemesTab({ data, refresh }: { data: AdminData; refresh: () => Promise<void> }) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const { busy, run } = useAction();
  const picks = new Map<number, number>();
  for (const e of data.entries) if (e.theme_id) picks.set(e.theme_id, (picks.get(e.theme_id) ?? 0) + 1);

  const remove = (t: Theme) =>
    run(`del-${t.id}`, async () => {
      await r2().deleteTheme(t.id);
      await refresh();
      notify.success(`Deleted “${t.title}”`);
    }, notify.error);

  return (
    <Panel
      title="Themes"
      description="Teams see these only while Round 2 is open, and each team picks one (final)."
      actions={
        <Button variant="primary" size="sm" onClick={() => setEditing("new")} disabled={editing === "new"}>
          Add theme
        </Button>
      }
    >
      {data.themes.length !== 5 && (
        <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-900">
          Round 2 uses five themes. There {data.themes.length === 1 ? "is" : "are"} {data.themes.length}.
        </p>
      )}
      {editing === "new" && (
        <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-4">
          <ThemeEditor
            onCancel={() => setEditing(null)}
            onSave={async (t) => {
              await r2().createTheme(t);
              setEditing(null);
              await refresh();
              notify.success(`Added “${t.title}”`);
            }}
          />
        </div>
      )}
      {data.themes.length === 0 ? (
        <Empty title="No themes yet">Add the five Round 2 themes before the round opens.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className={table}>
            <thead className={thead}>
              <tr>
                <th className={cx(th, "w-12")}>#</th>
                <th className={cx(th, "w-64")}>Title</th>
                <th className={th}>Description</th>
                <th className={cx(thNum, "w-28")}>Chosen by</th>
                <th className={cx(th, "w-44 text-right")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.themes.map((t, i) => (
                <Fragment key={t.id}>
                  <tr className={cx(editing === t.id && "bg-zinc-50")}>
                    <td className={cx(td, "font-semibold tabular-nums text-zinc-500")}>{i + 1}</td>
                    <td className={cx(td, "font-medium text-zinc-900")}>{t.title}</td>
                    <td className={cx(td, "py-2 text-zinc-600")}>{t.description || <span className="italic text-zinc-400">No description</span>}</td>
                    <td className={tdNum}>
                      {picks.get(t.id) ?? 0} {(picks.get(t.id) ?? 0) === 1 ? "team" : "teams"}
                    </td>
                    <td className={cx(td, "text-right")}>
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(editing === t.id ? null : t.id)}>
                          {editing === t.id ? "Close" : "Edit"}
                        </Button>
                        <ConfirmButton
                          size="sm"
                          variant="ghost"
                          confirmLabel="Delete theme"
                          disabled={(picks.get(t.id) ?? 0) > 0}
                          title={(picks.get(t.id) ?? 0) > 0 ? "A team has chosen this theme" : undefined}
                          loading={busy === `del-${t.id}`}
                          onConfirm={() => remove(t)}
                        >
                          Delete
                        </ConfirmButton>
                      </div>
                    </td>
                  </tr>
                  {editing === t.id && (
                    <tr>
                      <td colSpan={5} className="border-b border-zinc-200 bg-zinc-50 px-4 py-4">
                        <ThemeEditor
                          initial={t}
                          onCancel={() => setEditing(null)}
                          onSave={async (v) => {
                            await r2().updateTheme(t.id, v);
                            setEditing(null);
                            await refresh();
                            notify.success(`Saved “${v.title}”`);
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function ThemeEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Theme;
  onSave: (t: Omit<Theme, "id">) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [touched, setTouched] = useState(false);
  const { busy, run } = useAction();
  const key = initial ? `theme-${initial.id}` : "theme-new";
  const titleErr = title.trim() ? null : "Enter a title";

  return (
    <form
      noValidate
      className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (titleErr) return;
        void run("save", () => onSave({ title: title.trim(), description: description.trim() }), notify.error);
      }}
    >
      <Field label="Title" htmlFor={`${key}-title`} error={touched ? titleErr : null}>
        <input
          id={`${key}-title`}
          className={cx(inputClass, controlHeight)}
          value={title}
          maxLength={80}
          aria-invalid={touched && !!titleErr}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
      </Field>
      <Field label="Description" htmlFor={`${key}-desc`} hint="One or two sentences. Teams read this when choosing.">
        <textarea
          id={`${key}-desc`}
          rows={3}
          className={cx(inputClass, "py-2 leading-relaxed")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="flex gap-2 md:col-span-2">
        <Button type="submit" variant="primary" loading={busy === "save"}>
          {initial ? "Save theme" : "Add theme"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
