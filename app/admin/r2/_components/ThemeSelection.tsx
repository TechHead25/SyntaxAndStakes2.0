"use client";

import { r2 } from "@/app/_r2/api";
import { Badge } from "@/app/_r2/ui/Badge";
import { Panel } from "@/app/_r2/ui/States";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import type { AdminData } from "./useAdminData";
import type { SectionId } from "./AdminR2";
import { ActionButton } from "./ActionButton";
import { allowed, type Phase } from "./phase";

/** Theme selection window and live monitoring of team choices. */
export function ThemeSelection({ data: d, phase, refresh, go }: { data: AdminData; phase: Phase; refresh: () => Promise<void>; go: (id: SectionId) => void }) {
  const entryBy = new Map(d.entries.map((e) => [e.team_id, e]));
  const open = d.event.r2_themes_open !== false;
  const chosen = d.teams.filter((t) => entryBy.get(t.id)?.theme_id);
  const missing = d.teams.filter((t) => !entryBy.get(t.id)?.theme_id);
  const perTheme = d.themes.map((t) => ({ theme: t, teams: chosen.filter((c) => entryBy.get(c.id)?.theme_id === t.id) }));
  const max = Math.max(1, ...perTheme.map((p) => p.teams.length));
  const gate = allowed(open ? "themes-close" : "themes-open", phase.id);
  const roundOpen = d.event.r2_open;

  return (
    <Panel
      title="Theme selection"
      description="Each team picks one of the five themes. The choice locks immediately; only an admin can unlock it (Recovery centre)."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={!roundOpen ? "neutral" : open ? "success" : "warning"} dot>
            {!roundOpen ? "Opens with Round 2" : open ? "Selection open" : "Selection closed"}
          </Badge>
          <ActionButton
            size="sm"
            label={open ? "Close selection" : "Open selection"}
            disabled={!d.control || !gate.ok}
            disabledReason={!d.control ? "Needs migration 001." : gate.why}
            title={open ? "Close theme selection?" : "Open theme selection?"}
            confirmLabel={open ? "Close selection" : "Open selection"}
            body={
              open ? (
                <>
                  <p>Teams that haven&apos;t chosen can no longer pick a theme. Chosen themes stay locked. Submissions and drops are not affected.</p>
                  {missing.length > 0 && (
                    <p className="font-medium text-amber-800">
                      {missing.length} teams have no theme yet: {missing.map((t) => t.code).join(", ")}. They won&apos;t be able to submit until selection reopens.
                    </p>
                  )}
                </>
              ) : (
                <p>Teams without a theme can pick one again while Round 2 is open. Teams that already chose keep their theme.</p>
              )
            }
            onRun={async () => {
              await r2().setThemeSelection(!open);
              await refresh();
            }}
            success={open ? "Theme selection closed." : "Theme selection opened."}
          />
        </div>
      }
    >
      <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider text-zinc-500">
            Choices · {chosen.length} of {d.teams.length} teams
          </p>
          <ul className="mt-2 space-y-2">
            {perTheme.map(({ theme, teams }) => (
              <li key={theme.id} className="text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{theme.title}</span>
                  <span className="tabular-nums text-zinc-600">{teams.length}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-zinc-100" aria-hidden>
                  <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${(teams.length / max) * 100}%` }} />
                </div>
                {teams.length > 0 && <p className="mt-1 truncate text-[12px] text-zinc-500">{teams.map((t) => t.code).join(" · ")}</p>}
              </li>
            ))}
            {d.themes.length === 0 && <li className="text-sm text-zinc-500">No themes yet.</li>}
          </ul>
        </div>
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider text-zinc-500">No theme yet · {missing.length}</p>
          {missing.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-600">Every Round 2 team has chosen.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {missing.map((t) => (
                <li key={t.id}>
                  <Badge tone="neutral">{t.code}</Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-[13px] text-zinc-600">
            Wrong choice or a selection that must start again?{" "}
            <button type="button" onClick={() => go("recovery")} className={cx("rounded font-medium text-blue-700 hover:underline", focusRing)}>
              Restart theme selection in the Recovery centre →
            </button>
          </p>
          {!d.control && <p className="mt-2 text-[12px] text-zinc-500">Opening and closing selection separately from the round needs migration 001. Until then, selection is open whenever Round 2 is open.</p>}
        </div>
      </div>
    </Panel>
  );
}
