# M2 Handoff — App Shell, Auth, Control & Display

Branch: `m2-shell` · Framework: Next.js `16.4.6` (App Router, Webpack build, Tailwind CSS v4, TypeScript)

---

## 1. Completed M2 Features

- **App Shell & Supabase SSR Infrastructure**:
  - Browser & server Supabase clients ([`lib/supabase/client.ts`](lib/supabase/client.ts), [`lib/supabase/server.ts`](lib/supabase/server.ts)).
  - Next.js 16 session refresh & unauthenticated route guard ([`proxy.ts`](proxy.ts)).
  - Shared polling hook ([`lib/usePoll.ts`](lib/usePoll.ts)), RPC wrapper ([`lib/rpc.ts`](lib/rpc.ts)), centralized types ([`lib/types.ts`](lib/types.ts)), and explicit dev-only mocks ([`lib/mock.ts`](lib/mock.ts)).
  - Shared UI components: [`Header`](components/Header.tsx), [`Timer`](components/Timer.tsx), [`RoleGate`](components/RoleGate.tsx), [`Toast` / `ToastProvider` / `useToast`](components/Toast.tsx).
- **Authentication & Role-Based Routing (`/login`, `/`)**:
  - Two-tab `/login` page (`Team Login` and `Staff Login`) with password visibility toggles, loading/disabled states, inline + toast errors, and missing-profile loop prevention.
  - Centralized team email mapping (`<code>@teams.syntax-stakes.example.com`) in [`lib/auth.ts`](lib/auth.ts).
  - Server-side `RoleGate` layouts for `/admin` (inherited by `/admin/r1`, `/admin/r1/print`, `/admin/r2`, `/admin/r3`), `/validator`, `/judge`, `/auctioneer`, `/display`, and `/team`.
- **Admin Control Center (`/admin`)**:
  - Dedicated `240px` left sidebar (`Operations`: `Control Centre` `/admin`, `Teams` `/admin?tab=teams`, `Staff` `/admin?tab=staff`; `Competition`: `01 / Housie`, `02 / Chaos`, `03 / Auction`; `Presentation`: `Open Projector`), collapsible mobile drawer, and slim operational top header.
  - Build-time route detection ([`lib/routes.ts`](lib/routes.ts)): unmerged M3/M4/M5 modules render an inline `Awaiting Integration` panel instead of hitting a 404, and automatically activate as links once merged.
  - `EVENT` section: 3s `display_state()` overview, independent global event clock (`Timer`) + prominent red `PAUSE EVENT` / `RESUME EVENT`, round open/close (`10s` auto-expiring two-click confirm on close), projector board selector + `Open Projector`, qualification preview preserving manual selections on refresh + `0`-team warning + `10s` expiring confirm, and compact freeze strip.
  - `TEAMS` tab: multiline bulk registration with duplicate batch/existing validation, one-time credential reveal + CSV export (`POST /api/admin/teams`, guarded in mock mode), searchable/filterable team table with check-in toggle (`set_checked_in`), and disabled `Reset Code` placeholder pending M1 endpoint.
  - `STAFF` tab: staff creation form (`POST /api/admin/staff`, guarded in mock mode) + read-only staff profiles list.
- **Projector Display (`/display`)**:
  - 2s `display_state()` polling, retro-casino high-contrast full-screen broadcast stage (`1920x1080` and `1280x720`), Fullscreen toggle, stale/disconnected banner preserving last known state, `MOCK SYNC` / `MOCK PREVIEW` vs `LIVE` connection badge, editorial waiting stage, timer, paused, R2 drop, R3 bidding/awarded/solving, and R1/R2/R3 unified flat broadcast scoreboard (Top-3 Gold/Silver/Bronze rails, `✓ QUAL` tags + contiguous-only `Advancing Cutoff` bar, `ArrowLeft`/`ArrowRight` stable pagination, 15 rows/page on smaller viewports and up to 30 rows in 2 columns on large stages).
- **Branded 404 Error Page ([`app/not-found.tsx`](app/not-found.tsx)) & Print Safety ([`app/globals.css`](app/globals.css))**:
  - Global Syntax & Stakes 2.0 404 screen and `@media print` white-paper override preserving M3 printable Round 1 sheets.
- **SSR Timer Hydration Safety** ([`components/Timer.tsx`](components/Timer.tsx)):
  - Uses `useSyncExternalStore` so SSR and initial client hydration produce identical deterministic snapshots (`--:--` or frozen/server-synced snapshot) before starting the 250ms client countdown and `server_now()` synchronization.
- **Production Security Headers** ([`next.config.ts`](next.config.ts)):
  - `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy` (without `unsafe-eval`) applied in `NODE_ENV === 'production'`.

---

## 2. Shared Component Interfaces

| Symbol | Location | Contract |
|---|---|---|
| `usePoll<T>` | `lib/usePoll.ts` | `usePoll<T>(rpcName: string, args?: Record<string, unknown>, ms = 3000)` → `{ data: T \| null, error: string \| null, refresh: () => Promise<void> }` |
| `callRpc<T>` | `lib/rpc.ts` | `callRpc<T>(rpcName: string, args?: Record<string, unknown>)` → `Promise<T>` (throws readable `error.message`) |
| `Timer` | `components/Timer.tsx` | `{ label?: string \| null; endsAt: string \| null; pausedAt?: string \| null; serverNow?: string \| null; syncServerClock?: boolean; size?: 'compact' \| 'default' \| 'large' \| 'projector'; theme?: 'light' \| 'dark'; className?: string }` |
| `RoleGate` | `components/RoleGate.tsx` | Server Component `{ allowed: readonly Role[]; children: ReactNode; redirectMismatch?: boolean }` (defaults `redirectMismatch = true`) |
| `Header` | `components/Header.tsx` | `{ title?: string; displayName?: string \| null; role?: Role \| null; timer?: { label?: string \| null; endsAt: string \| null; pausedAt?: string \| null; serverNow?: string \| null } \| null; navLinks?: HeaderNavLink[]; showSignOut?: boolean }` |
| `Toast` / `useToast` | `components/Toast.tsx` | `<Toast message variant? onDismiss? />`; `useToast()` → `{ push, info, success, error, dismiss }` |
| `getCurrentUserProfile` | `lib/supabase/server.ts` | `() => Promise<{ userId: string; email: string \| null; profile: ProfileRow \| null; profileError: string \| null } \| null>` |

---

## 3. Configuring `.env.local`

Copy `.env.example` to `.env.local` (gitignored; never commit):

```env
NEXT_PUBLIC_SUPABASE_URL=<your-project-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
NEXT_PUBLIC_USE_MOCKS=false
DATABASE_URL=<local-session-pooler-uri-optional>
```

- Set `NEXT_PUBLIC_USE_MOCKS=false` in `.env.local` for live integration testing.
- `SUPABASE_SERVICE_ROLE_KEY` must only be read in `app/api/admin/*` routes.
- Do **not** set `DATABASE_URL` or `NEXT_PUBLIC_USE_MOCKS=true` in Vercel production.

---

## 4. Starting the Application on Windows (PowerShell)

PowerShell execution policy blocks `.ps1` wrappers; always invoke `.cmd`:

```powershell
npm.cmd install
npm.cmd run dev
```

For production verification locally:

```powershell
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd run build
npm.cmd run start
```

> `package.json` uses `next dev --webpack` and `next build --webpack` with `@tailwindcss/postcss` because Next.js `16.4.6` Turbopack panics spawning loader workers (`evaluate_webpack_loader`) on Windows/Node 24 in this workspace.

---

## 5. Development-Only Mocks

Mocks are strictly gated by `NODE_ENV === 'development' && NEXT_PUBLIC_USE_MOCKS === 'true'` (`isDevMockEnabled()` in `lib/mock.ts`). Never enable in production.

```powershell
$env:NEXT_PUBLIC_USE_MOCKS = "true"
npm.cmd run dev
```

On `/display`, append `?mockScenario=<name>` or use the dev-only dropdown (`waiting`, `timer`, `paused`, `r2_drop`, `r3_bidding`, `r3_awarded`, `r3_awarded_none`, `r3_solving`, `board_r1`, `board_r2`, `board_r3`, `network_error`).

---

## 6. Route Ownership

| Route(s) | Owner | Guard (`layout.tsx`) |
|---|---|---|
| `/`, `/login` | M2 | Public `/login`; `/` redirects by `profiles.role` |
| `/admin` | M2 | `['admin']` |
| `/display` | M2 | `['display', 'admin', 'validator', 'judge', 'auctioneer']` |
| `/admin/r1`, `/admin/r1/print`, `/validator` | M3 | `/admin/*` `['admin']`; `/validator` `['validator', 'admin']` |
| `/admin/r2`, `/judge`, `/team` | M4 | `/admin/*` `['admin']`; `/judge` `['judge', 'admin']`; `/team` `['team']` |
| `/admin/r3`, `/auctioneer` | M5 | `/admin/*` `['admin']`; `/auctioneer` `['auctioneer', 'admin']` |
| `/api/admin/teams`, `/api/admin/staff` | M1 | Server session + admin check + `SUPABASE_SERVICE_ROLE_KEY` |

---

## 7. Confirmed RPC & Table Contracts Used by M2

- **Auth & Overview**: `profiles` (`id, role, team_id, display_name`), `event_state` (`id = 1`, read by staff), `teams` (`id, code, name, members, checked_in, round_reached`).
- **RPCs**: `server_now()`, `display_state()`, `timer_start({ p_label, p_seconds })`, `event_pause()`, `event_resume()`, `round_open({ p_round, p_minutes })`, `round_close({ p_round })`, `set_board({ p_board })`, `set_frozen({ p_round, p_frozen })`, `set_qualified({ p_round, p_team_ids })`, `set_checked_in({ p_team, p_value })`, `r1_leaderboard()`, `r2_leaderboard()`, `r3_leaderboard()`.

---

## 8. Pending M1 API Dependencies

1. `POST /api/admin/teams` — Request: `[{ name, members }]` → Response: `[{ code, access_code }]`.
2. `POST /api/admin/staff` — Request: `{ email, password, role, display_name }`.
3. **Access code reset** — Not present in M1's contract; `/admin` keeps `Reset Code` disabled until M1 defines an endpoint.
4. **D15 domain confirmation** — Confirm `auth.admin.createUser` accepts `@teams.syntax-stakes.example.com` (centralized in `lib/auth.ts`).

---

## 9. Vercel Deployment Instructions

1. Merge `m2-shell` (and M1's `/api/admin/*` routes) into `main` per team Git workflow.
2. In Vercel Project Settings → Environment Variables (Production & Preview), configure:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (Server-only; never `NEXT_PUBLIC_`)
3. Build command: `npm run build` (`next build --webpack`); Framework: Next.js.
4. Verify production response headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy`) after deploy.

---

## 10. Live Integration Test Checklist

- [ ] Disable public email sign-ups in Supabase Auth dashboard.
- [ ] Verify D15 (`auth.admin.createUser` with `@teams.syntax-stakes.example.com`).
- [ ] Create one test account per role (`admin`, `validator`, `judge`, `auctioneer`, `display`, `team`) and verify login + `ROLE_HOME` redirect + cross-role redirect + logout.
- [ ] Verify missing `profiles` row displays the warning banner + Sign out button on `/login` without looping.
- [ ] Exercise `/admin` mutations (`round_open`, `round_close`, `timer_start`, `event_pause`, `event_resume`, `set_board`, `set_frozen`, `set_qualified`, `set_checked_in`) against live Supabase and observe updates on `/display` within 2s.
- [ ] Execute M1's `supabase/tests/security_checklist.md` against the deployed project.

---

## 11. Known Limitations & Live Integration Status

- **Live integration verified (anon & unauthenticated)**:
  - `.env.local` has `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_USE_MOCKS=false`; `/login` renders with zero configuration warnings and reaches Supabase Auth (`/auth/v1/token`, `/auth/v1/settings`).
  - All 11 protected routes (`/`, `/admin`, `/admin/r1`, `/admin/r1/print`, `/admin/r2`, `/admin/r3`, `/validator`, `/judge`, `/auctioneer`, `/display`, `/team`) redirect unauthenticated requests (`307` → `/login`).
  - Live anon PostgREST probes return `401` on protected tables and `401 (42501 permission denied)` across all M2 RPC signatures.
- **Final Audit Report**: See [`M2_AUDIT.md`](M2_AUDIT.md) for the route availability matrix, P0–P3 findings, RPC verification status, timer/qualification audits, and untested items deferred to tomorrow's integrated testing.
- **Static & Security Checks**: `npm.cmd run lint`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` (`next build --webpack`) passed cleanly (`0` errors); `0` `SERVICE_ROLE` hits in M2 source files.
- **Remaining blockers before Vercel deployment**:
  - `SUPABASE_SERVICE_ROLE_KEY` is still missing/empty in `.env.local` (required by M1's upcoming `/api/admin/*` routes and Vercel env vars).
  - Supabase Auth public sign-ups are still ON (`disable_signup: false` on `/auth/v1/settings`) and must be disabled in Supabase Auth → Sign In / Providers → Email.
  - M1's `app/api/admin/teams/route.ts` and `app/api/admin/staff/route.ts` are not yet present locally or on remote branches (`feature/database`, `m2-shell`, `m3-coding-housie`).
  - Authenticated multi-role login/mutation testing and D15 (`@teams.syntax-stakes.example.com` via `auth.admin.createUser`) still require M1's API routes and provisioned test accounts.
- CSP uses `'unsafe-inline'` for `script-src` and `style-src` to allow Next.js App Router hydration and Tailwind styles without per-request nonce middleware; `'unsafe-eval'` is disallowed in production.
- Turbopack builds panic on Windows/Node 24 in this workspace; Webpack (`--webpack`) is used instead.

---

## 12. Shared Event Design System (`app/globals.css`)

M2 establishes a retro-casino competitive programming visual identity derived from the official Syntax & Stakes 2.0 event poster without breaking M3/M4/M5 pages (no unlayered global element resets or broad style overrides):

- **Color Tokens (`:root` / `@theme inline`)**:
  - `--background: #171511` (warm carbon black primary stage)
  - `--surface: #24211C` (card / console panel surface)
  - `--surface-elevated: #302B24` (table headers, chips, elevated rows)
  - `--foreground: #EBD3AF` (warm cream primary ink)
  - `--muted: #9C8F7D` (muted sand secondary text)
  - `--brand-red: #C43D32` (casino crimson / primary danger & live CTA)
  - `--gold: #C6A269` (aged gold primary highlights, team codes, `#1` rank, winning bids)
  - `--success: #43866A` (casino table emerald / active, qualified, resume)
  - `--border: #51463A` (crisp subtle hairline borders)
- **Utility Classes**:
  - `.ss-font-display`: bold condensed display typography with `tabular-nums` (`Anton`, `Oswald`, `Arial Narrow`, `Impact`, sans-serif) for headers, round banners, and scoreboard titles.
  - `.ss-checkerboard`: subtle retro checkered divider accent (`#EBD3AF` / `#171511`).
