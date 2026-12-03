# Round 2 database contract report (for M1 review)

Status on 3 Dec 2026. Nothing in this folder has been applied to the live database.

## Live database: what exists

Checked against the live project with the publishable key only, without signing in and without writing (a call to a missing function returns "not found"; a call to an existing one is refused for anonymous callers).

| Contract | Live | Used by |
|---|---|---|
| `team_state`, `server_now` | present | Team portal, all clocks |
| `r2_choose_theme`, `r2_submit` | present | Team portal; admin offline submission |
| `r2_schedule_drops`, `r2_release_now` | present | Drops |
| `r2_auto_assign`, `r2_leaderboard` | present | Judges, Results |
| `round_open`, `round_close`, `event_pause`, `event_resume`, `timer_start` | present | Round control (fallback start/extend, close, pause, resume) |
| `set_frozen`, `set_qualified` | present | Freeze, reopen judging, finalize (fallback) |
| Tables `event_state`, `r2_themes`, `r2_drops`, `r2_entries`, `r2_scores`, `r2_assignments`, `audit_log`, `teams`, `profiles` and every column M4 reads | present | All sections |
| Anonymous access to any of the above | refused | — |
| Migration 001 functions (7) and `event_state.r2_themes_open` | **missing** | See below |

The same list is checked automatically against M1's `schema.sql` (233 checks: function names, argument names, columns, RLS enabled, `authenticated`-only execute).

## Migration 001: `001_r2_control.migration.sql` (needs approval)

One transaction, re-runnable, admin-only functions, no change to existing policies or to audit history.

| Adds | Why it is needed | Without it |
|---|---|---|
| `r2_reset(p_confirm)` | Full reset needs DELETE on `r2_entries`/`r2_scores`, which clients don't have (correctly) | Full reset disabled ("Needs migration 001") |
| `event_state.r2_themes_open`, `r2_set_theme_selection(p_open)`, updated `r2_choose_theme` and `team_state` | Theme selection window separate from the round | Selection is open whenever Round 2 is open; the switch is disabled |
| `r2_restart_theme_selection(p_team_ids)` | Clients can't update `r2_entries.theme_id` | Restart theme selection disabled |
| `r2_start(p_minutes, p_restart)` | Atomic start: round, deadline and shared timer in one call, duplicate start refused | Falls back to `round_open` + `timer_start` (two calls) |
| `r2_extend(p_minutes)` | Second-precision extension from the current deadline, on the server | Falls back to `round_open` + `timer_start`, minute precision |
| `r2_finalize()` | Server checks judging is complete, then freezes and qualifies in one transaction | Falls back to `set_frozen` + `set_qualified` with the page's ranking (the page also checks completeness) |
| `r2_invalidate_score(p_judge, p_team, p_reason)` | Admins have no DELETE on `r2_scores`; the reason must be kept in `audit_log` | Invalidate disabled |

Tested in an isolated PGlite database with M1's unchanged `schema.sql`: 43/43 checks; M1's `rls_test.sql` passes 116/116 with and without it.

Also verified end to end through the real app in an isolated local Supabase-compatible stack (Postgres 17, Supabase Auth v2.180.0, PostgREST 14.1, M1's `schema.sql` unchanged, test-only local accounts): with 001 applied locally, 35/35 signed-in checks, including:
- a second `r2_start` from another admin session refused ("Round 2 is already running");
- an extension of exactly 600 s;
- restart theme selection keeping the link;
- invalidation keeping the sheet and reason in `audit_log`;
- `r2_finalize` qualifying the leaderboard's top 15;
- the full reset clearing Round 2 only, with `audit_log` growing and never shrinking.

Without 001 (today's live configuration), 93/93 signed-in checks pass, using the fallbacks.

### Impact of applying 001

- **Schema:** one new column, `event_state.r2_themes_open boolean not null default true`. Existing rows get `true`, which is today's behaviour.
- **Existing functions replaced (same signatures):**
  - `r2_choose_theme` adds one check ("Theme selection is closed");
  - `team_state` adds `event.r2_themes_open` and lists themes only while selection is open; it keeps the `r1` result/leaderboard block that M3 added to `schema.sql`.
  - The M3/M5 pages and M2's display don't use these fields.
- **New functions:** seven, `security definer`, admin-only through `has_role('admin')`; execute is revoked from `public` and `anon` and granted to `authenticated`.
- **RLS policies:** none changed. Grants: no table grant changed.
- **Audit:** M1's triggers record every row change. `r2_invalidate_score` adds one `INVALIDATE` row with the removed sheet and reason. Nothing deletes from `audit_log`.
- **Other rounds:** no Round 1 or Round 3 table or column is written. `r2_reset` and `r2_finalize` refuse once Round 3 has started.
- **Rollback:** drop the seven functions and the column, then restore M1's original `r2_choose_theme` and `team_state` from `schema.sql`. The app detects the missing functions and returns to the fallbacks.

## Deferred: `deferred/r2_assigned_scoring.proposal.sql` (not part of 001)

Restricts `r2_scores` insert/update to the judge assigned to the team. Today any judge can score any Round 2 team at the database level; the judge page only offers assigned teams and the admin Judges section flags any stray sheet. Applying it changes the outcome of one case in M1's `rls_test.sql`, so it needs M1's own decision. Kept deferred.

## No other gaps

No other function, column, policy or grant is required by the Round 2 pages.
