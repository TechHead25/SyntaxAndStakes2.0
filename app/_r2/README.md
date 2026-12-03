# Round 2 (M4): Build Under Chaos

Pages: `/admin/r2` (admin), `/team` (team), `/judge` (judge). Shared Round 2 code lives in this private folder (`app/_r2/`, not a route).

| File | Purpose |
|---|---|
| `types.ts` | Shapes from `supabase/schema.sql`: `team_state()`, `r2_*` tables, `r2_leaderboard()` rows |
| `api.ts` | **Every** Round 2 database call (RPC names and arguments as in `supabase/HANDOFF.md`) and readable error messages |
| `m2.tsx` | **Every** touch point with M2's shared code: `usePoll`, `Timer`, `useToast`, `Header` |
| `score.ts` | Score sheet maths (max 60), validation, leaderboard positions, category averages, provisional/final status |
| `time.ts` | IST formatting, the event clock, default drop schedule (4 Dec 2026, 11:40 IST, every 10 min) |
| `hooks.ts` | Polling for table reads, clock tick, server offset, unsaved-changes warning |
| `chime.ts` | Optional new-drop sound (Web Audio, no asset file) |
| `ui/` | Small Round 2 UI primitives (buttons, confirmation dialog, badges, fields, score buttons, tabs, tables) |
| `db/001_r2_control.migration.sql` | **Migration for M1 review, not applied anywhere.** Round 2 control and recovery functions (below) |
| `db/deferred/r2_assigned_scoring.proposal.sql` | **Deferred proposal for M1.** Restricts score sheets to the assigned judge. Not part of 001: it changes a case in M1's `rls_test.sql` |

## Integrating with M2's scaffold

`m2.tsx` uses these exports, checked against M2's `m2-shell` branch. If M2 changes them, change only that file:

- `@/lib/usePoll`: `usePoll(rpcName, args, ms)` returns `{ data, error, refresh }`
- `@/lib/supabase/client`: `createClient()` (used by `api.ts`)
- `@/components/Timer`: `<Timer endsAt pausedAt label serverNow size />`
- `@/components/Toast`: `useToast()` inside the `<ToastProvider>` in M2's root layout. `notify` reaches it through a small bridge component
- `@/components/Header`: the shared header with sign-out (and the admin navigation)

Access is checked by M2's `app/team`, `app/judge` and `app/admin` layouts (`RoleGate`, a server component) and again by the database. The Round 2 pages render per request (`dynamic = "force-dynamic"`). At merge, M2's `.gitkeep` files in `app/team`, `app/judge` and `app/admin/r2` can be deleted; keep M2's `layout.tsx` files.

Imports use the `@/*` alias mapped to the project root (`@/app/_r2/...`).

## Ranking rule

Results use the database's `r2_leaderboard()` order, which the projector board also uses:

1. Higher average total (out of 60, averaged over the judges who scored the team).
2. Equal totals: higher average integration.
3. Still equal: the teams share a rank and are placed by team code (A→Z).

Positions 1, 2, 3… follow that order. Teams with no score get no position and can't qualify. **Finalize** is blocked until every submitted team has at least one score. It then freezes scoring (`set_frozen(2, true)`) and qualifies positions 1–15 (`set_qualified(3, ids)`). Results show as *Provisional* until scoring is frozen and the Round 3 qualifiers match the ranking, then *Final*.

## Admin control centre (`/admin/r2`)

All Round 2 controls live here; M2's Event tab doesn't need to duplicate them. Sections: Overview, Round control, Themes, Drops, Teams, Judges, Results, Recovery centre.

**State machine** (`admin/r2/_components/phase.ts`). The phase is derived from database state only, never stored in the page: `setup → ready → live ⇄ paused → (overtime) → closed → frozen → final`. Each control asks `allowed(action, phase)` before it is offered, and the database enforces the same rules. All timing uses the server clock (`event_now()`); deadlines and drop times are set on the server.

**Shared drops.** There is one global sequence of eight drops (`r2_drops`, ids 1–8). Every team receives the same drop at the same moment, whichever of the five themes it chose. Themes never have their own drops.

## Migration 001 and the Recovery centre

`db/001_r2_control.migration.sql` adds, in one re-runnable transaction: `r2_reset`, `r2_set_theme_selection` (with `event_state.r2_themes_open`, plus updated `r2_choose_theme` and `team_state`), `r2_restart_theme_selection`, `r2_start`, `r2_extend`, `r2_finalize` and `r2_invalidate_score`. All are admin-only and refuse once Round 3 has started where it matters. M1's audit triggers record every change; `r2_invalidate_score` also writes the removed sheet and the reason to `audit_log`. Nothing deletes audit history or touches Round 1 or Round 3 data. Tested in an isolated PGlite database: 43 checks, and M1's `rls_test.sql` still passes 116/116 with it applied.

The page detects whether 001 is installed (`api.ts`, `controlAvailable()`). Without it:
- Start, extend and finalize fall back to M1's existing functions (`round_open`, `timer_start`, `set_frozen`, `set_qualified`); the extension then has minute precision.
- Restart theme selection, open or close selection, invalidate a score sheet and full reset show **Needs migration 001** and change nothing.

Recovery centre actions: 1 restart theme selection (selected teams or all), 2 reset the countdown, 3 restart or resume the round (reschedules unreleased drops), 4 reset a drop, 5 reopen submissions, 6 reopen judging, 7 correct or invalidate an evaluation (with a required reason), 8 full Round 2 reset. The full reset needs the typed phrase `RESET ROUND 2`, a second confirmation, and runs as one database function that the database itself checks.

## Data source

Round 2 has no mock, sample or preview mode. Every screen reads and writes Supabase through `api.ts`, under the signed-in user's session, and the database enforces roles, deadlines and the freeze through M1's RLS policies and functions. An empty database shows empty states, never sample content. When the session ends, requests fail with "Your session has expired. Log in again."; network failures show a connection error and keep the last data that loaded.

Test fixtures (sample teams, scores) live only in the test scripts, outside `app/`.

## Not covered here

- Database enforcement that only the assigned judge can score a team: deferred proposal above. Until then the judge page offers scoring only for assigned teams, and the Judges section flags any stray sheet.
- An admin can't set a team's theme (no database path exists). A team recorded offline with no theme shows "—".
- ZIP upload (stretch) needs a Storage policy from M1 first.
