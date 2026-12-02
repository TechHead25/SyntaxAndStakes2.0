# Database handoff — M1 → M2, M3, M4, M5

Status: `schema.sql` is **live** on the event project. 18 tables, 33 RLS policies, 32 contract RPCs. `tests/rls_test.sql` passes 116/116 against it. The database holds **no content**: each module enters its own (see `README.md`). Full JSON shapes and implemented rules are in `README.md` §6–7.

## Rules for everyone

- **Call functions** with `supabase.rpc('name', { p_arg: value })`. On failure `error.message` is a readable sentence (e.g. "Max 7 claims per team"): show it in a toast as-is.
- **The database is the authority.** Role, round state, freeze and deadlines are checked server-side on the server clock. Never re-implement them as the only check in the UI.
- **Never use the device clock** for deadlines. Use `server_now` (also included in `team_state` / `display_state`).
- **A table you are not listed for returns `[]` or `permission denied`.** That's RLS working, not a bug.
- **Anonymous (logged-out) requests get nothing.** Every page except `/login` needs a session.
- **Roles** (`profiles.role`): `admin`, `validator`, `judge`, `auctioneer`, `display`, `team`. Team login email = `<code>@teams.syntax-stakes.example.com` (see open risk D15).
- **Contract changes** (name, arguments, return columns) need the supervisor's approval and go through M1's `schema.sql`.

---

## M2 — shell, admin Event / Teams / Staff, display

| Need | Use | Allowed roles |
|---|---|---|
| Role after login (`/` redirect, header) | `from('profiles').select('role, display_name, team_id')`: the user's own row | everyone |
| Timer sync | `rpc('server_now')` → timestamptz | all roles |
| Global timer | `rpc('timer_start', { p_label, p_seconds })`. **`p_seconds: 0` = Clear** | admin, auctioneer |
| Pause / Resume | `rpc('event_pause')`, `rpc('event_resume')` → pause length (s). Resume shifts all deadlines | admin |
| Rounds | `rpc('round_open', { p_round, p_minutes })`, `rpc('round_close', { p_round })` | admin |
| Board / Freeze | `rpc('set_board', { p_board: 'r1' \| 'r2' \| 'r3' \| null })`, `rpc('set_frozen', { p_round, p_frozen })` | admin |
| Event tab state | `from('event_state').select('*')` (single row) | staff |
| Teams list (check-in, round reached) | `from('teams').select('*')`; `rpc('set_checked_in', { p_team, p_value })` | admin (+ validator for check-in) |
| Create teams / staff | `POST /api/admin/teams`, `POST /api/admin/staff` (M1, Phase 2) | admin |
| Projector | `rpc('display_state')` every 2 s | display, staff |
| Audit viewer (stretch) | `from('audit_log').select('*').order('at', { ascending: false })` | admin |

**M2 owes M1:**
- The Next.js scaffold on `main`, so the admin routes can be added.
- `lib/supabase/server.ts` (the routes reuse it).
- The env vars in Vercel.
- When scaffolding, merge `create-next-app`'s entries (`node_modules`, `.next`, …) into the existing root `.gitignore`. Keep its secrets section.
- `lib/mock.ts` shapes that match README §6.

`Timer`: remaining = `ends_at − (paused_at ?? Date.now() + offset)`; show PAUSED when `paused_at` is set.

## M3 — Round 1

| Need | Use | Allowed roles |
|---|---|---|
| Question bank | `from('r1_questions')` `{ id (question number), body, difficulty: easy\|medium\|hard }`; `from('r1_answer_key')` `{ question_id, answer }`: insert/update/delete | admin |
| Decoys | `from('r1_decoys')` `{ value }` | admin |
| Generate | `rpc('r1_generate_grids', { p_force })` → number of teams. Error text exactly **`claims exist`** → show the red Force button | admin |
| Print page | `from('r1_grid_cells').select('team_id, idx, value')` + `from('teams')`. **Do not select `question_id` on screen** | admin |
| Validator grid | `rpc('r1_grid', { p_team })` → `[{ idx, value, claimed_question }]` | admin, validator |
| Claim | `rpc('r1_set_claim', { p_team, p_idx, p_question })` (`null` clears) → claim count for "claims n/7" | admin, validator |
| Submit sheet | `rpc('r1_submit', { p_team, p_at })` (`p_at` optional) | admin, validator |
| Results | `rpc('r1_leaderboard')` → `team_id, code, name, score, submitted_at, rank`. "Sheets entered" = rows with `submitted_at` | admin, validator |
| Qualify | `rpc('set_qualified', { p_round: 2, p_team_ids: [...] })` | admin |
| Team search | `from('teams').select('id, code, name')` | admin, validator |

Generation rejects duplicate answers, decoys equal to an answer (case/space-insensitive), fewer than 7 questions or 8 decoys. Claims are refused after `set_frozen(1, true)`.

## M4 — Round 2

| Need | Use | Allowed roles |
|---|---|---|
| Themes | `from('r2_themes')` `{ title, description }` | admin write; judge read |
| Drops | `from('r2_drops')` `{ id 1–8, title, body, asset_url, release_at }` | admin write; judge read; team reads released only |
| Schedule / release | `rpc('r2_schedule_drops', { p_start, p_interval_min })` (send `p_start` with `+05:30`); `rpc('r2_release_now', { p_id })` | admin |
| Team portal | `rpc('team_state')` every 3 s (shape in README §6) | team |
| Pick theme | `rpc('r2_choose_theme', { p_theme })`, once only | team |
| Submit link | `rpc('r2_submit', { p_url })`, http(s) only, before `r2_deadline` | team |
| Offline record | `rpc('r2_submit', { p_url: 'https://…' or 'ZIP on pen drive #3', p_team, p_at })` | admin |
| Judge lists | `from('r2_assignments')` (own), `from('r2_entries')`, `from('teams')`, `from('r2_themes')` | judge |
| Scores | `from('r2_scores').upsert({ team_id, presence: [8×0–3], integration: [8×0–3], cohesion 0–5, polish 0–4, demo 0–3, notes }, { onConflict: 'judge_id,team_id' })`. `judge_id` defaults to the caller | judge |
| Assign | `rpc('r2_auto_assign')`; override with `from('r2_assignments').upsert({ team_id, judge_id })` (one judge per team) | admin |
| Results / qualify | `rpc('r2_leaderboard')` → `team_id, code, name, theme, url, avg_total, avg_integration, judges, rank`; `rpc('set_qualified', { p_round: 3, p_team_ids })` | admin, judge / admin |

Themes appear in `team_state` only while Round 2 is open. A team must pick a theme before submitting. Judges are refused after `set_frozen(2, true)`. ZIP upload (stretch) needs a Storage policy from M1: ask before building it.

## M5 — Round 3

| Need | Use | Allowed roles |
|---|---|---|
| Lots | `from('r3_challenges')`: write only `seq, title, teaser, prompt, lot_type ('priority'\|'hint'), hint, bid_seconds, solve_seconds`; delete only drafts. Status/winner/timers are read-only | admin write; auctioneer read |
| Settings | `from('event_state').update({ r3_credits, r3_increment }).eq('id', 1)` | admin |
| Flow | `r3_open_bidding { p_ch, p_seconds }` → `r3_place_bid { p_ch, p_team, p_amount }` → `r3_close_bidding { p_ch, p_rebid_seconds }` returns `'won' \| 'rebid' \| 'none'` → `r3_start_solving { p_ch, p_solve_seconds, p_priority_seconds }` → `r3_submit_answer { p_ch, p_team, p_answer, p_at }` → `r3_judge { p_ch, p_team, p_verdict: 'correct' \| 'incorrect' \| null }` → `r3_close_challenge { p_ch }` | auctioneer, admin (judge may `r3_judge`) |
| Undo | `rpc('r3_reset_challenge', { p_ch })` | **admin only** |
| Right panel / board | `rpc('r3_leaderboard')` → `team_id, code, name, points, solves, credits_left, rank` (wallet = `credits_left`) | auctioneer, admin, judge |
| Bid log | `from('r3_bids').select('*').eq('challenge_id', id)` + `from('profiles')` for "entered by" names | auctioneer, admin |
| Answers | `from('r3_answers')` | auctioneer, admin, judge |

`p_ch` is `r3_challenges.id`; `seq` is the lot number shown to people. Only one lot can be live at a time. On `'rebid'`, `eligible_team_ids` lists the tied teams. Hint lots have no priority window. Tell M2 before changing anything about lot status (the projector reads it).

---

## Open items (supervisor)

- **D1–D15** in `README.md` §7 are rules M1 had to fill in. They need confirming.
- **Public sign-ups are still ON.** Turn them off under Auth → Sign In / Providers → Email.
- **D15:** Supabase rejects `example.com` addresses on public sign-up. The admin create-user call must be tested in Phase 2 before team accounts are generated.
