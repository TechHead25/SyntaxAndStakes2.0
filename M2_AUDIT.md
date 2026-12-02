# M2 Comprehensive Audit & Readiness Report — Syntax & Stakes 2.0

**Branch:** `m2-shell`  
**Audit Date:** 2026-12-03  
**Framework:** Next.js `16.4.6` (App Router, Webpack, TypeScript, Tailwind CSS v4)  
**Scope:** M2 App Shell, Auth, Control Centre, Projector Display, Shared Infrastructure, and Audit Findings

> **Verification Legend:**
> - **Implemented:** Code authored and verified via ESLint, TypeScript, and Webpack production build.
> - **Mock Tested:** Executed in headless Chrome (`NEXT_PUBLIC_USE_MOCKS=true`) against dev mock fixtures.
> - **Live Tested:** Executed against live unauthenticated production build / Supabase Anon endpoints (no DB mutations performed).
> - **Blocked:** Depends on unmerged M1/M3/M4/M5 code, missing credentials, or unprovisioned test accounts.
> - **Not Tested:** Not yet run or incomplete after the final audit pass.

---

## 1. Route Availability Matrix

Inspected `app/` directory locally on `m2-shell` and remote refs via read-only `git ls-remote --heads origin` (`feature/database`, `m2-shell`, `m3-coding-housie`).

| Route | Owner | Local Status (`m2-shell`) | Remote Branch Availability | Role Access (`RoleGate`) | Browser / Guard Status |
|---|---|---|---|---|---|
| `/` | M2 | `app/page.tsx` exists | On `m2-shell` | Redirects via `ROLE_HOME` | **Live Tested** (`307 -> /login` unauth) · **Mock Tested** (`/ -> /admin`) |
| `/login` | M2 | `app/login/page.tsx` exists | On `m2-shell` | Public | **Live Tested** (`200`, zero hydration/console errors) |
| `/admin` | M2 | `app/admin/page.tsx` + `layout.tsx` | On `m2-shell` | `['admin']` | **Live Tested** (`307 -> /login` unauth) · **Mock Tested** |
| `/display` | M2 | `app/display/page.tsx` + `layout.tsx` | On `m2-shell` | `['display','admin','validator','judge','auctioneer']` | **Live Tested** (`307 -> /login` unauth) · **Mock Tested** |
| `/admin/r1` | M3 | `.gitkeep` only (no `page.tsx`) | `refs/heads/m3-coding-housie` | Inherits `app/admin/layout.tsx` (`['admin']`) | Sidebar renders `Awaiting Integration` in dev (avoids 404); auto-links once merged (`lib/routes.ts`) |
| `/admin/r1/print` | M3 | `.gitkeep` only (no `page.tsx`) | `refs/heads/m3-coding-housie` | Inherits `['admin']` | **Blocked** (pending M3 merge); `@media print` CSS rule added |
| `/admin/r2` | M4 | `.gitkeep` only (no `page.tsx`) | Not on `origin` | Inherits `app/admin/layout.tsx` (`['admin']`) | Sidebar renders `Awaiting Integration` in dev (avoids 404); auto-links once merged |
| `/admin/r3` | M5 | `.gitkeep` only (no `page.tsx`) | Not on `origin` | Inherits `app/admin/layout.tsx` (`['admin']`) | Sidebar renders `Awaiting Integration` in dev (avoids 404); auto-links once merged |
| `/validator` | M3 | `layout.tsx` only (no `page.tsx`) | `refs/heads/m3-coding-housie` | `['validator','admin']` | **Live Tested** (`307 -> /login` unauth); M3 page **Blocked** |
| `/judge` | M4 | `layout.tsx` only (no `page.tsx`) | Not on `origin` | `['judge','admin']` | **Live Tested** (`307 -> /login` unauth); M4 page **Blocked** |
| `/auctioneer` | M5 | `layout.tsx` only (no `page.tsx`) | Not on `origin` | `['auctioneer','admin']` | **Live Tested** (`307 -> /login` unauth); M5 page **Blocked** |
| `/team` | M4 | `layout.tsx` only (no `page.tsx`) | Not on `origin` | `['team']` | **Live Tested** (`307 -> /login` unauth); M4 page **Blocked** |
| `/api/admin/teams` | M1 | Not present | Not on `origin` | Server-side admin + Service Role | **Live Tested** (`404`); mock mode blocks real POST |
| `/api/admin/staff` | M1 | Not present | Not on `origin` | Server-side admin + Service Role | **Live Tested** (`404`); mock mode blocks real POST |

---

## 2. Discovered Defects & Resolutions

### P0 — Release Blockers
1. **Navbar / Console Links Routing to 404 (`Header.tsx`, `EventTab.tsx`)**
   - **Root Cause:** Top nav (`ADMIN_DEFAULT_NAV`) and bottom cards linked unconditionally to `/admin/r1`, `/admin/r2`, `/admin/r3`, which have no `page.tsx` on `m2-shell`.
   - **Fix:** Added server-side [`getModuleRouteAvailability()`](file:///c:/Users/HP%20V/OneDrive/Documents/GitHub/syntax/SyntaxAndStakes2.0/lib/routes.ts) using `fs.existsSync` on `app/**/page.tsx`. Unmerged routes render an honest inline `Awaiting Integration` panel in Admin without hitting 404, and automatically become `<Link>` destinations once merged.
   - **Status:** **Implemented** · **Mock Tested** (`task-951` verified `Awaiting Integration` view and return to Control Centre).

2. **React Timer Hydration Mismatch (`components/Timer.tsx`)**
   - **Root Cause:** Client and SSR rendered different millisecond deltas between initial render and mount (`41:55` vs `41:53`).
   - **Fix:** Adopted `useSyncExternalStore` so SSR and initial client hydration share identical deterministic snapshots (`endsAt - pausedAt`, `endsAt - serverNow`, or `--:--`), starting client intervals only after hydration. No `suppressHydrationWarning` used.
   - **Status:** **Implemented** · **Mock Tested** (zero hydration errors observed in `task-646`, `task-713`, `task-951`; `task-960` stopped on `TeamsTab` harness input before reaching `/display`).

### P1 — Major Functional Issues
3. **Mock Actions Triggering Live Registration APIs (`TeamsTab.tsx`, `StaffTab.tsx`)**
   - **Root Cause:** `handleBulkSubmit` and `handleSubmit` called `fetch('/api/admin/teams')` / `fetch('/api/admin/staff')` even when `isDevMockEnabled()` was active.
   - **Fix:** Added explicit `if (isDevMockEnabled())` early return with clear user feedback before any `fetch`.
   - **Status:** **Implemented** · **Not Tested** (button submit flow not clicked inside browser harness).

4. **Mock State Isolated Across Browser Tabs (`lib/mock.ts`)**
   - **Root Cause:** `devEventState` and `devTeams` lived strictly in module memory per tab; `/admin` mutations never reached `/display` in another tab.
   - **Fix:** Added non-sensitive `localStorage` (`ss_dev_mock_event_v1`) + `BroadcastChannel` (`ss_dev_mock_channel`) sync helpers (`hydrateSharedMockState`, `persistAndBroadcastMockState`, `subscribeMockSync`), storing only round/timer/board/qualification status (zero credentials/tokens).
   - **Status:** **Implemented** · **Mock Tested (Partial)** (`task-951` verified timer start, pause, resume, R1 board publish, and R2 board switch across Tab 1 & Tab 2; board clear + Round 1 open failed/timed out in test script at line 470 and was halted).

5. **Qualification Target Discrepancy & Manual Selection Overwrite (`EventTab.tsx`, `lib/mock.ts`)**
   - **Root Cause:** `lib/mock.ts` `board_r1` hardcoded `qualify_n: 20` / `qualified: i < 20` while `supabase/schema.sql` and `MOCK_EVENT_STATE` default to `r1_qualify_n: 30`. Additionally, `EventTab.tsx` overwrote manual checkbox deselections on `Refresh Standings` (`applyTopNSelection`), and never synced `topNInput` after async `event_state` load.
   - **Fix:** Aligned `board_r1` to `qualify_n: 30`, separated `Configured Target` from `Top N Quick-Select` and `Selected Count`, preserved manual checkbox picks across `Refresh Standings`, synced `topNInput` from `eventState` prior to manual edits, added `10s` confirmation auto-expiry + empty qualification (`0` teams) destructive warning, and disabled destructive actions when connection is stale.
   - **Status:** **Implemented** · **Mock Tested (Partial)** (`task-951` verified manual checkbox preservation across `Refresh Standings`; empty-selection submit & 10s expiry **Not Tested** in browser).

6. **Printable Route Dark Background Risk (`app/globals.css`)**
   - **Root Cause:** Global `body { background: var(--background); color: var(--foreground); }` applied dark background even during printing.
   - **Fix:** Added `@media print { body { background: #ffffff !important; color: #000000 !important; } }`.
   - **Status:** **Implemented** · **Not Tested** (print stylesheet not rendered in browser).

### P2 — Usability Issues
7. **Top Admin Header Wrapping & Missing Deep-Link Persistence (`Header.tsx`, `AdminDashboard.tsx`, `app/admin/page.tsx`)**
   - **Root Cause:** Horizontal navbar wrapped onto two rows on `1280px` width, and `EVENT | TEAMS | STAFF` state was ephemeral React state.
   - **Fix:** Implemented dedicated Admin sidebar (`240px` fixed desktop / collapsible drawer on mobile, `44px+` target heights, `15px` labels), slim operational top header, `app/admin/page.tsx` reading `searchParams.tab`, and client URL sync (`history.pushState` + `popstate`) preserving deep links, reloads, and Back/Forward history. Kept `Header.tsx` compatible with `HeaderProps` for M3/M4/M5.
   - **Status:** **Implemented** · **Mock Tested** (`task-951` verified sidebar clicks, `?tab=teams`, `?tab=staff`, reload persistence, and Back navigation).

8. **Dashboard Nested Box Density (`EventTab.tsx`)**
   - **Root Cause:** Multiple nested cards-within-cards (`#171511` inside `#24211C`), repetitive status readouts, and bottom duplicate console cards.
   - **Fix:** Flattened into hairline-divided operational sections above the fold (Live Competition State, Global Event Clock + Pause/Resume, Round Controls, Projector Output) and below the fold (Qualification, compact Freeze strip).
   - **Status:** **Implemented** · **Mock Tested** (rendered and captured in `03-admin-shell-event.png`; full mobile drawer click **Not Tested**).

9. **Bulk Team Duplicate Validation (`TeamsTab.tsx`)**
   - **Root Cause:** `parseBulkLines` checked only name presence/length, not duplicate names within a batch or against existing `teams`.
   - **Fix:** Added case-insensitive batch and existing-team duplicate detection.
   - **Status:** **Implemented** · **Mock Tested** (`task-951` verified duplicate warning).

### P3 — Visual & Presentation Improvements
10. **Flat Broadcast Scoreboard & Qualification Clarity (`ProjectorDisplay.tsx`)**
    - **Root Cause:** Leaderboard rendered individual bordered cards per row and repeated full `QUALIFIED` boxes on every row; non-contiguous manual selections still drew a cutoff border.
    - **Fix:** Unified into a flat alternating-stripe broadcast surface with thin horizontal dividers, restrained Gold/Silver/Bronze left rails, compact hero framing for `1–5` teams, full-width utilization for `6+` teams, contiguous-only `Advancing Cutoff` boundary detection, `✓ QUAL` indicators, `ArrowLeft`/`ArrowRight` pagination stability across polls, and scrollable overflow guards for long drop/lot prompts.
    - **Status:** **Implemented** · **Not Tested (Post-Final Edit)** (earlier `720p`/`1080p` card scoreboard passed in `task-713`; latest flat scoreboard refactored and compiled cleanly, but `task-951`/`task-960` halted before reaching the projector scenario loop).

---

## 3. UI Improvements Summary (Before → After)

| Area | Before | After |
|---|---|---|
| Admin Shell | Multi-row wrapping top header with dead `/admin/r1..r3` links; non-URL tabs | `240px` left sidebar (`Operations` / `Competition` / `Presentation`), mobile drawer, URL `?tab=` sync, inline `Awaiting Integration` fallback |
| Admin Dashboard | Cards inside cards, competing labels, duplicated round status | Flat hairline-separated command deck prioritizing Round, Clock, Pause/Resume, Open/Close, and Projector above the fold |
| Projector Leaderboard | Individual bordered boxes per row, repeated `QUALIFIED` pills | Unified flat broadcast surface (`divide-y`), alternating rows, Gold/Silver/Bronze top-3 rails, contiguous-only `Advancing Cutoff`, `✓ QUAL` tags |
| Error / 404 | Generic Next.js 404 | Branded [`app/not-found.tsx`](file:///c:/Users/HP%20V/OneDrive/Documents/GitHub/syntax/SyntaxAndStakes2.0/app/not-found.tsx) matching poster palette |

---

## 4. RPC Contract Verification Matrix

Verified against [`supabase/schema.sql`](file:///c:/Users/HP%20V/OneDrive/Documents/GitHub/syntax/SyntaxAndStakes2.0/supabase/schema.sql):

| RPC / Endpoint | Caller | Arguments Verified | Status |
|---|---|---|---|
| `server_now()` | `Timer.tsx` | `{}` -> `timestamptz` | **Implemented · Mock Tested · Blocked (Live Auth)** |
| `display_state()` | `AdminDashboard.tsx`, `ProjectorDisplay.tsx` | `{}` -> `DisplayState` | **Implemented · Mock Tested · Blocked (Live Auth)** |
| `timer_start` | `EventTab.tsx` | `{ p_label, p_seconds }` (`0` clears) | **Implemented · Mock Tested (Start)** (`Clear`: **Not Tested** in final loop) |
| `event_pause` | `EventTab.tsx` | `{}` | **Implemented · Mock Tested** |
| `event_resume` | `EventTab.tsx` | `{}` -> shifted seconds `int` | **Implemented · Mock Tested** |
| `round_open` | `EventTab.tsx` | `{ p_round, p_minutes }` | **Implemented · Mock Tested (Triggered)** |
| `round_close` | `EventTab.tsx` | `{ p_round }` | **Implemented · Earlier Mock Tested (`task-646`)** |
| `set_board` | `EventTab.tsx` | `{ p_board }` (`'r1'\|'r2'\|'r3'\|null`) | **Implemented · Mock Tested** |
| `set_frozen` | `EventTab.tsx` | `{ p_round, p_frozen }` | **Implemented · Earlier Mock Tested (`task-646`)** |
| `set_qualified` | `EventTab.tsx` | `{ p_round, p_team_ids }` | **Implemented · Blocked (Live Auth)** (`0`-team submit **Not Tested** in browser) |
| `set_checked_in` | `TeamsTab.tsx` | `{ p_team, p_value }` | **Implemented · Not Tested (Post-Final Edit)** |
| `r1_leaderboard` / `r2_leaderboard` / `r3_leaderboard` | `EventTab.tsx` | `{}` | **Implemented · Mock Tested (`r1` load)** (`r2`/`r3`: **Not Tested** in final loop) |
| `POST /api/admin/teams`, `/api/admin/staff` | `TeamsTab.tsx`, `StaffTab.tsx` | Spec arrays/objects | **Blocked (M1 routes return `404`; mock mode blocked safely)** |

---

## 5. Timer Audit & Clarification (`Active Round: 02 / Chaos` + `Timer: Round 1` + `PAUSED`)

- **Database Contract Validity (`supabase/schema.sql` lines 437–528):**
  - `round_open(p_round, p_minutes)` sets `event_state.round` and round-specific deadlines (`r1_deadline`, `r2_deadline`), leaving `timer_label` and `timer_ends_at` untouched.
  - `timer_start(p_label, p_seconds)` sets `timer_ends_at := event_now() + p_seconds` (`event_now()` returns `coalesce(paused_at, now())`). Thus starting a timer while paused intentionally preloads `01:00:00 PAUSED` frozen until `event_resume()` shifts `timer_ends_at` forward by `now() - paused_at`.
  - **UI Clarification:** Labeled the clock section `Global Event Clock — Independent of active round`, added a contextual note when the timer label references a different round than `event_state.round`, and noted paused preload behavior before `Start Timer`.
- **Resilience (`components/Timer.tsx`):** Added `visibilitychange` + `focus` listeners to re-sync `server_now()` and client elapsed time after sleep/wake or tab switch.
- **Test Status:** Deterministic SSR/hydration (`useSyncExternalStore`) and live tick/pause/resume **Mock Tested** (`task-646`, `task-713`, `task-951`); system-sleep and clock-skew recovery **Implemented / Not Tested** in browser.

---

## 6. Cross-Tab Mock Synchronization Audit

- **Mechanism:** `lib/mock.ts` persists non-sensitive event state & team flags (`checked_in`, `round_reached`) in `localStorage` and broadcasts mutations via `BroadcastChannel` (`subscribeMockSync`). Credentials, tokens, and access codes are never stored.
- **Observed Results (`task-951`):** Start Timer (`CrossTab Countdown`), Pause (`PAUSED`), Resume, Publish R1 Board, and Switch R2 Board synchronized from Tab 1 (`/admin`) to Tab 2 (`/display`) within `<1s`. Clearing board + clicking `Open Round 1` timed out in `task-951` at line 470; subsequent re-run (`task-960`) stopped on earlier harness step per updated scope.

---

## 7. Security Audit

- **Server Auth Enforcement (`Live Tested`):** Production `next start` confirmed `307 -> /login` for unauthenticated `/`, `/admin`, `/display`, and unknown paths via [`proxy.ts`](file:///c:/Users/HP%20V/OneDrive/Documents/GitHub/syntax/SyntaxAndStakes2.0/proxy.ts) and [`RoleGate.tsx`](file:///c:/Users/HP%20V/OneDrive/Documents/GitHub/syntax/SyntaxAndStakes2.0/components/RoleGate.tsx).
- **Security Headers (`Live Tested` in `task-951`):** `/login` returned `X-Frame-Options: DENY` and `Content-Security-Policy` with `default-src 'self'` and zero `'unsafe-eval'` in production.
- **Secret Hygiene (`Verified`):** `Select-String` across `app/*`, `components/*`, `lib/*`, and `proxy.ts` for `SERVICE_ROLE` returned `0` matches. `.env.local` remains gitignored.
- **Mock Containment (`Verified`):** `isDevMockEnabled()` strictly requires `NODE_ENV === 'development' && NEXT_PUBLIC_USE_MOCKS === 'true'`. `TeamsTab` and `StaffTab` block live API `fetch` calls in mock mode.
- **Deferred Live Security Verification:** Authenticated multi-role login, cross-role rejection, missing `profiles` row flow, logout invalidation, and `supabase/tests/security_checklist.md` remain **Blocked** pending M1 API routes / provisioned Supabase test accounts.

---

## 8. Build, Lint & Automated Verification Status

- `npm.cmd run lint`: Run after final edits (see final report below for exact command output).
- `npx.cmd tsc --noEmit`: Run after final edits.
- `npm.cmd run build` (`next build --webpack`): Run after final edits.
- **Automated Multi-Tab Browser Audit (`verify-audit.mjs`):** Partial pass (`task-951` verified production redirects, CSP/XFO headers, login desktop/mobile screenshots, admin sidebar nav, `?tab=teams`/`?tab=staff` URL persistence, Back navigation, `Awaiting Integration`, duplicate team warning, qualification preservation on refresh, and 5 of 6 cross-tab sync steps; halted per user directive before post-refactor flat scoreboard `0/1/2/5/15/20/30/50`-team sweep completed).
- **Unfinished / Not Tested in Final Pass:** Mobile sidebar drawer toggle click in browser, projector flat scoreboard scenarios (`0/1/5/50` teams, long names, contiguous vs non-contiguous cutoff, fullscreen hiding of dev controls) after the final scoreboard refactor, `TeamsTab`/`StaffTab` live submit & CSV export, `Timer` sleep/wake simulation, and all authenticated Supabase role tests.

---

## 9. Remaining External Dependencies

- **M1 (Database & Admin APIs):**
  - Implement `app/api/admin/teams/route.ts` and `app/api/admin/staff/route.ts`.
  - Populate `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and Vercel environment variables.
  - Disable public sign-ups (`disable_signup = true`) in Supabase Auth.
  - Confirm D15 (`auth.admin.createUser` accepting `@teams.syntax-stakes.example.com`) and provision test accounts for all 6 roles.
- **M3 / M4 / M5 (Competition Modules):**
  - Merge `m3-coding-housie` (`/admin/r1`, `/admin/r1/print`, `/validator`), M4 (`/admin/r2`, `/judge`, `/team`), and M5 (`/admin/r3`, `/auctioneer`) into integration branch.

---

## 10. Release-Readiness Checklist (`m2-shell`)

- [x] `npx.cmd tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run build` pass cleanly on `m2-shell`
- [x] Zero `SERVICE_ROLE` references in M2 client/shared code
- [x] Production auth redirects (`307 -> /login`) and CSP / `X-Frame-Options` headers verified
- [x] `Timer.tsx` SSR hydration mismatch root cause fixed (`useSyncExternalStore`)
- [x] M2 navigation links safe against missing M3/M4/M5 pages (`Awaiting Integration`)
- [x] `M2_AUDIT.md` & `M2_HANDOFF.md` updated cleanly without altering `supabase/` or committing/pushing
- [ ] Flat scoreboard scenarios (`0/1/5/50` teams, non-contiguous cutoff, long names) re-verified in browser after final edit (**Not Tested**)
- [ ] M1 `/api/admin/teams` & `/api/admin/staff` endpoints integrated and tested (**Blocked — M1**)
- [ ] M3, M4, M5 routes merged and end-to-end multi-role Supabase testing completed (**Blocked — Integration**)
