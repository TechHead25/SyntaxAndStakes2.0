# supabase/ — Database & Security (M1)

Owner: **M1**. M1 and the supervisor sign off on every database change.

| File | Purpose |
|---|---|
| `schema.sql` | The whole database: tables, helpers, RPC functions, RLS policies, grants, audit triggers. One file, safe to re-run. |
| `tests/rls_test.sql` | Security and scoring tests. Impersonates every role in one transaction that always rolls back. |
| `tests/security_checklist.md` | The supervisor's browser-console security test (Thursday). |
| `HANDOFF.md` | What M2–M5 need from the database: tables, RPCs, permissions, dependencies. |
The two admin API routes (`app/api/admin/teams/route.ts`, `app/api/admin/staff/route.ts`) are also M1's and are added once M2's Next.js scaffold is on `main`.

### Event content is not in this folder

M1 ships **structure only**. Nothing in this repo inserts questions, drops or lots. Content is entered through the app by the module that owns it:

| Content | Entered by | Where | Tables |
|---|---|---|---|
| R1 questions, answers, decoys | M3 + question setters | `/admin/r1` | `r1_questions`, `r1_answer_key`, `r1_decoys` |
| R2 themes and drops | M4 + drop master | `/admin/r2` | `r2_themes`, `r2_drops` |
| R3 lots and settings | M5 | `/admin/r3` | `r3_challenges`, `event_state` (credits, increment) |
| Teams and staff accounts | M2 (admin) | `/admin` Teams / Staff tabs | via `/api/admin/teams`, `/api/admin/staff` |

For development, enter a few rows through those pages (or the Supabase table editor, as admin) and delete them before the real content is loaded on Thursday evening.

---

## 1. Project setup (dashboard, once)

1. Create the project in **Mumbai (ap-south-1)**.
2. **Auth → Sign In / Providers → Email**: disable **Allow new users to sign up**. Accounts are only created by the admin API routes.
3. **Auth → Rate Limits**: confirm sign-in limits so 10 wrong access codes in a row are throttled. All lab PCs likely share one public IP, so do not set it so low that 15–30 genuine team logins in a few minutes get blocked (see open decision D1).
4. Environment variables: copy the root `.env.example` to `.env.local` (ignored by git).

   | Variable | Used by | Exposure |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Public |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server | Public (publishable key; RLS protects the data) |
   | `SUPABASE_SERVICE_ROLE_KEY` | `app/api/admin/*` routes only | **Server-side only.** Bypasses RLS; never `NEXT_PUBLIC_`, never imported by client code |
   | `DATABASE_URL` | Applying `schema.sql`, running `tests/rls_test.sql` | **Server-side only.** Local use; not set in Vercel |

5. Post the **Project URL** and **anon key** in the group. DM the **service-role key** to M2 and the supervisor only. Never commit keys; never prefix the service key with `NEXT_PUBLIC_`.

## 2. Apply the schema

Dashboard → **SQL editor** → paste the whole `schema.sql` → Run. Or:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

Keep `DATABASE_URL` in a private file outside the repo (e.g. `~/.config/syntax-stakes/db.env`, `chmod 600`) and use the Session pooler URI with SSL. Never paste it into code, docs or chat.

`schema.sql` runs in one transaction and is safe to re-run: it never drops a table or deletes data. If a function's **argument list or return type** ever changes, add an explicit `drop function if exists public.name(old arg types);` above it (Postgres cannot `create or replace` a different signature). Announce any contract change in the group first.

## 3. First admin

1. Dashboard → **Authentication → Users → Add user**: email + password, tick *Auto confirm*.
2. SQL editor (replace the email):

```sql
insert into public.profiles (id, role, display_name)
select id, 'admin', 'Event Admin' from auth.users where email = 'ADMIN_EMAIL_HERE'
on conflict (id) do update set role = 'admin';
```

All other staff and every team are created through `/api/admin/staff` and `/api/admin/teams`.

## 4. Run the tests

On a **development** project (or local Supabase), after `schema.sql`:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql
```

Last run: **116/116 passed** on the event project (2 Dec 2026), followed by a read-only check that the live tables, columns, policies, functions and triggers match `schema.sql` exactly.

Every check prints `NOTICE: PASS …`; the first failure stops with `FAIL …`. The script ends in `ROLLBACK` and refuses to start if any scoring data exists. Use `psql` rather than the SQL editor (the editor hides NOTICE output).

Then the supervisor runs `tests/security_checklist.md` in a browser.

## 5. Backup (Thursday, after code freeze)

Dashboard → **Database → Backups**, or `pg_dump "$DATABASE_URL" -Fc -f syntax-stakes-$(date +%F).dump`. Store it off the laptop.

---

## 6. Contract notes for M2–M5

All RPCs: `supabase.rpc('name', { p_arg: value })`. Errors come back as readable messages in `error.message`; show them in a toast. Names, arguments and return columns match the Master Build Plan exactly. Where the plan left the return value open, these are returned:

| RPC | Returns |
|---|---|
| `timer_start(p_label, p_seconds)` | new `ends_at`. **`p_seconds <= 0` or null clears the timer** (admin Clear button). |
| `event_pause()` / `event_resume()` | pause time / pause length in seconds |
| `round_open(p_round, p_minutes)` | — R1/R2 set `rN_open` + deadline (`p_minutes` 0/null = no deadline). R3 only sets the current round; lots have their own timers. |
| `round_close(p_round)` | — `p_minutes` is accepted and ignored |
| `set_qualified(p_round, p_team_ids)` | number of teams now qualified for `p_round` |
| `r1_generate_grids(p_force)` | number of teams. Errors with exactly **`claims exist`** when claims/submissions exist and `p_force` is false |
| `r1_set_claim(...)` | the team's claim count (for "claims 5/7") |
| `r1_submit`, `r2_submit`, `r3_submit_answer` | the recorded time |
| `r2_choose_theme` | theme id |
| `r2_schedule_drops` / `r2_auto_assign` | rows changed |
| `r2_release_now` | release time |
| `r3_open_bidding` / `r3_start_solving` | timer end |
| `r3_place_bid` | amount |
| `r3_close_bidding` | `'won'`, `'rebid'` or `'none'` |

Lot status strings (M2's display and M5's console): `draft`, `bidding`, `awarded`, `solving`, `closed`.

**Direct table access** (admin only unless noted): `r1_questions`, `r1_answer_key`, `r1_decoys`, `r2_themes`, `r2_drops` (incl. `asset_url`), `r2_assignments` (manual override: one row per team), `r3_challenges` content columns (`seq, title, teaser, prompt, lot_type, hint, bid_seconds, solve_seconds`), `event_state` settings columns (`r3_credits, r3_increment, r1_qualify_n, r2_qualify_n`). Judges upsert `r2_scores` with `onConflict: 'judge_id,team_id'`. Read-only for staff: `teams`, `r1_grid_cells` (admin, print page), `r2_entries` (admin/judge), `r3_bids`, `r3_answers`, `audit_log` (admin).

### `team_state()` shape (M4)

```json
{
  "server_now": "2026-12-04T11:40:00+05:30",
  "team":  { "id": 7, "code": "T07", "name": "…", "round_reached": 2 },
  "event": { "round": 2, "paused_at": null, "r2_open": true, "r2_deadline": "…", "r2_frozen": false },
  "timer": { "label": "Round 2", "ends_at": "…", "paused_at": null },
  "r2": {
    "qualified": true,
    "themes": [ { "id": 1, "title": "…", "description": "…" } ],
    "drops":  [ { "id": 3, "title": "…", "body": "…", "asset_url": null, "release_at": "…" } ],
    "drops_total": 8,
    "entry": { "theme_id": 1, "theme_title": "…", "url": "https://…", "note": null, "submitted_at": "…" }
  }
}
```
`themes` is filled only while Round 2 is open; `drops` holds released drops only, newest first; `entry` is null until a theme is chosen.

### `display_state()` shape (M2)

```json
{
  "server_now": "…",
  "event": { "round": 3, "paused_at": null, "r1_open": false, "r1_deadline": null,
             "r2_open": false, "r2_deadline": null, "board": "r3" },
  "timer": { "label": "…", "ends_at": "…", "paused_at": null },
  "drops": { "latest": { "id": 4, "title": "…", "body": "…", "release_at": "…" }, "total": 8, "next_at": "…" },
  "lot": { "id": 2, "seq": 2, "lot_type": "priority", "status": "solving", "teaser": "…",
           "bid_round": 1, "bid_ends_at": "…",
           "winner": { "code": "T03", "name": "…" }, "winning_bid": 150,
           "title": "…", "prompt": "…", "solve_ends_at": "…", "priority_ends_at": "…" },
  "leaderboard": { "board": "r1", "qualify_n": 30,
                   "rows": [ { "rank": 1, "code": "T07", "name": "…", "score": 6, "submitted_at": "…", "qualified": true } ] }
}
```
`lot` is null when no lot is live. `winner`/`winning_bid` appear from `awarded`; `title`/`prompt`/solve timers only during `solving`. Hints and other bids are never included. Board rows (max 30): R1 `score, submitted_at, qualified`; R2 `theme, avg_total, avg_integration, judges, qualified` (no links); R3 `points, solves, credits_left`.

Timer rule for `components/Timer.tsx`: remaining = `ends_at − (paused_at ?? clientNow + offset)`, where `offset` comes from `server_now`.

---

## 7. Rules implemented where the documents were silent

These follow the briefs as closely as possible. Each needs the supervisor's confirmation; each is a small change if decided otherwise.

| # | Rule as implemented | Where |
|---|---|---|
| D1 | Login rate limiting relies on Supabase Auth's built-in limits (dashboard). The lab's shared IP may make per-IP limits too strict or too loose. | dashboard |
| D2 | All deadlines use the **event clock** `coalesce(paused_at, now())`, matching the drops policy, so a pause never makes a submission late. | `event_now()` |
| D3 | Admin offline R2 record: a non-URL `p_url` is stored as a note (contract has no note argument). Admin records ignore the deadline; `p_at` may not be in the future. | `r2_submit` |
| D4 | One judge per team in `r2_assignments` (M4: "a dropdown for each team"); judges may still score any R2 team ("all teams" toggle). `avg_integration` = average over judges of each judge's integration sum. | `r2_auto_assign`, `_r2_board` |
| D5 | Themes are revealed to teams only while Round 2 is open. A team must pick a theme before submitting. | `team_state`, `r2_submit` |
| D6 | R3 bids must be > 0. A repeated entry for the same team in the same bid round replaces the earlier one (audit log keeps both). The bid timer is advisory (slips are entered after it ends). | `r3_place_bid` |
| D7 | `'none'` (no bids) → lot becomes `awarded` with no winner; it can then be solved with no priority window, or closed. | `r3_close_bidding` |
| D8 | A tie in a re-bid triggers another re-bid (no automatic tie-break). Reset is the escape hatch. | `r3_close_bidding` |
| D9 | Priority window applies only to `priority` lots with a winner; `hint` lots have none. Answers collected after `solve_ends_at` are refused. | `r3_start_solving`, `r3_submit_answer` |
| D10 | Fastest-correct bonus: every correct answer with the earliest collected time gets +20. | `_r3_board` |
| D11 | R1 matching ignores case and extra spaces. `r1_set_claim` checks only the freeze, not the R1 deadline (paper sheets are entered after the round). | `_norm`, `r1_set_claim` |
| D12 | Qualifier lines: `r1_qualify_n` = 30, `r2_qualify_n` = 15 (editable settings). | `event_state` |
| D13 | Staff (validator, judge, auctioneer) can read staff names and roles, for "entered by" in the bid log. Team profiles stay private. | RLS `profiles_select_staff` |
| D14 | `timer_start(label, 0)` clears the timer (no separate clear function in the contract). | `timer_start` |
| D15 | **Risk for the admin API routes:** on this project, Supabase Auth's public signup endpoint rejects `…@teams.syntax-stakes.example.com` with `email_address_invalid` (`example.com` is a reserved domain). Whether `auth.admin.createUser` accepts it must be tested first thing in Phase 2; if not, the supervisor must approve a different team email domain. | `/api/admin/teams` |

Not built (stretch, needs a decision after CP3): the `r2-submissions` Storage bucket policy for ZIP upload; team-callable R3 functions for a team bidding screen.
