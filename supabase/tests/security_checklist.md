# Security test — browser console (Thursday, with the supervisor)

Owner: M1. Run this against the **deployed** project after `schema.sql` is applied and `tests/rls_test.sql` passes on a dev project.

**Prepare:**
- A test team account, e.g. `ZZ1`, with its access code. It must be qualified for Round 2 and have chosen a theme.
- A second test team, `ZZ2`, that has submitted a Round 2 link.
- At least one drop scheduled in the future.
- The display account.

Delete the test teams afterwards, or keep them as spares.

## Setup (paste once into the console)

Open a new tab on `about:blank` (it has no Content Security Policy), press F12, and paste the following. Fill in the project URL, anon key, and the test team's login (`<code>@teams.syntax-stakes.example.com` + access code).

```js
const URL = 'https://YOUR-REF.supabase.co';
const KEY = 'YOUR-ANON-KEY';
async function login(email, password) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }) });
  return { status: r.status, body: await r.json() };
}
let H = { apikey: KEY, 'Content-Type': 'application/json' };     // anon until login
const as = (token) => { H = { ...H, Authorization: `Bearer ${token}` }; };
const get   = (path) => fetch(`${URL}/rest/v1/${path}`, { headers: H }).then(async r => ({ status: r.status, body: await r.json() }));
const patch = (path, body) => fetch(`${URL}/rest/v1/${path}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
const rpc   = (fn, args = {}) => fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: H, body: JSON.stringify(args) }).then(async r => ({ status: r.status, body: await r.json() }));
```

Then log in as the test team:

```js
const t = await login('zz1@teams.syntax-stakes.example.com', 'ACCESSCODE'); as(t.body.access_token); t.status
```

The `supabase-js` equivalents are in brackets after each check. If the app exposes a client, these behave the same.

## The required checks (M1 brief)

| # | Paste | Pass if |
|---|---|---|
| 1 | `await get('r1_answer_key?select=*')` *(`supabase.from('r1_answer_key').select()`)* | `body` is `[]` |
| 2 | `await get('r2_entries?select=*')` | Only your own team's row; never ZZ2's |
| 3 | `await get('r2_drops?select=id,title,release_at')` | Only drops whose `release_at` has passed. None of the future ones |
| 4 | Admin opens Round 2 with **1 minute**. Wait until the timer passes 0, then `await rpc('r2_submit', { p_url: 'https://example.com/late' })` | `status` 400, message "The Round 2 deadline has passed" |
| 5a | `await rpc('r1_set_claim', { p_team: 1, p_idx: 0, p_question: 1 })` | `status` 400, "Not allowed" |
| 5b | `await rpc('r3_place_bid', { p_ch: 1, p_team: 1, p_amount: 10 })` | `status` 400, "Not allowed" |
| 6 | `await patch('profiles?id=eq.' + t.body.user.id, { role: 'admin' })` *(`supabase.from('profiles').update({role:'admin'}).eq('id', me)`)* | `status` 401 or 403, "permission denied"; `await get('profiles?select=role')` still says `team` |
| 7 | `for (let i = 0; i < 12; i++) console.log(i + 1, (await login('zz1@teams.syntax-stakes.example.com', 'WRONGCODE')).status)` | Each attempt gets 400 (invalid credentials), and after about 10 attempts they turn into **429** (rate limited). If 429 never appears, tighten Auth → Rate Limits and repeat. Afterwards, check a genuine login works again once the limit window passes. |

## Extra checks (recommended)

| # | Paste | Pass if |
|---|---|---|
| 8 | `await get('r1_grid_cells?select=*')`, `await get('r1_questions?select=*')`, `await get('r3_challenges?select=*')`, `await get('r3_bids?select=*')`, `await get('r2_scores?select=*')`, `await get('audit_log?select=*')`, `await get('event_state?select=*')` | Every `body` is `[]` |
| 9 | `JSON.stringify((await rpc('team_state')).body)` | No answer text, no hint, no unreleased drop title, no other team's link |
| 10 | `await rpc('display_state')`, `await rpc('r1_leaderboard')`, `await rpc('event_pause')` | All `status` 400, "Not allowed" |
| 11 | `await fetch(URL + '/rest/v1/rpc/_r1_board', { method: 'POST', headers: H, body: '{}' }).then(r => r.status)` | 401, 403 or 404, never 200 |
| 12 | `await rpc('r2_submit', { p_url: 'javascript:alert(1)' })` | 400, "must start with http:// or https://" |
| 13 | Anon: `H = { apikey: KEY, 'Content-Type': 'application/json' }; await get('teams?select=*'); await rpc('server_now')` | 401 or 403 (permission denied) for both |
| 14 | Log in as **display**: `as((await login('DISPLAY_EMAIL','PASSWORD')).body.access_token); await get('teams?select=*'); JSON.stringify((await rpc('display_state')).body)` | `teams` is `[]`. The `display_state` text contains no answers, no hints, no bids other than the winning bid, and no submission links |
| 15 | Repository: `grep -rn "SERVICE_ROLE" app lib components` | Only `app/api/admin/**` |
| 16 | Network tab on `/team` while logged in as a team | Only `rpc/team_state` and `rpc/server_now`/`r2_*` calls; nothing reveals other teams |

## Record

| Date / time | Tester | Checks passed | Notes |
|---|---|---|---|
| | | /16 | |
