// M5 Round 3 database tests: runs supabase/schema.sql + supabase/m5_round3.sql
// in PGlite (Postgres in WebAssembly) and walks the full lot flow as the
// `authenticated` role, so grants and RLS apply.
//
// PGlite is not a project dependency. Install it in any empty folder
// (0.2.17: newer builds crash on RAISE on Windows):
//   mkdir pglite && cd pglite && npm init -y && npm i @electric-sql/pglite@0.2.17
// Then from the repo root:
//   node supabase/tests/m5_round3_test.mjs <path-to-pglite-folder> .
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [pgDir, repo] = process.argv.slice(2);
const { PGlite } = await import(pathToFileURL(path.join(pgDir, 'node_modules/@electric-sql/pglite/dist/index.js')).href);
const db = new PGlite();

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✓', msg); } else { fail++; console.log('  ✗', msg); } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const as = (uid) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
async function err(sql, params) {
  try { await db.query(sql, params); return null; } catch (e) { return e.message; }
}
const expectErr = async (sql, params, frag, msg) => {
  const m = await err(sql, params);
  ok(m && m.includes(frag), `${msg} → ${m ?? 'no error'}`);
};

// --- Supabase stubs ---
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated;
  grant execute on function auth.uid() to authenticated;
  grant usage on schema public to authenticated;
`);
const schema = readFileSync(path.join(repo, 'supabase/schema.sql'), 'utf8');
const m5 = readFileSync(path.join(repo, 'supabase/m5_round3.sql'), 'utf8');
console.log('apply schema.sql');
await db.exec(schema);
console.log('apply m5_round3.sql (twice, idempotent)');
await db.exec(m5);
await db.exec(m5);
console.log('re-run schema.sql then m5 (documented order)');
await db.exec(schema);
await db.exec(m5);

// --- seed ---
const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const AUC = '00000000-0000-0000-0000-0000000000a2';
const T = (n) => `00000000-0000-0000-0000-00000000010${n}`;
await db.exec(`
  insert into auth.users (id) values ('${ADMIN}'), ('${AUC}'), ('${T(1)}'), ('${T(2)}'), ('${T(3)}'), ('${T(4)}'), ('${T(5)}');
  insert into teams (id, code, name, round_reached) values
    (1,'T01','Alpha',3),(2,'T02','Beta',3),(3,'T03','Gamma',3),(4,'T04','Delta',3),(5,'T05','Out',2);
  insert into profiles (id, role, team_id, display_name) values
    ('${ADMIN}','admin',null,'Admin'),('${AUC}','auctioneer',null,'Desk'),
    ('${T(1)}','team',1,'T01'),('${T(2)}','team',2,'T02'),('${T(3)}','team',3,'T03'),('${T(4)}','team',4,'T04'),('${T(5)}','team',5,'T05');
  insert into r3_challenges (id, seq, title, teaser, prompt, lot_type, hint) values
    (1, 1, 'Palindromes', 'Same both ways', 'Find palindrome pairs', 'priority', 'Use a hash map'),
    (2, 2, 'Spiral', 'Round and round', 'Spiral order', 'hint', 'Four boundaries'),
    (3, 3, 'Nohint', '', 'No hint here', 'priority', '');
  update event_state set round = 3 where id = 1;
`);

// Run everything else as the 'authenticated' role so grants + RLS apply.
await db.exec(`set role authenticated`);

console.log('\nLot 1: open bidding');
await as(T(1));
await expectErr(`select r3_open_bidding(1, 45)`, [], 'Not allowed', 'team cannot open bidding');
await as(AUC);
ok((await one(`select r3_open_bidding(1, 45) as x`)).x, 'auctioneer opens lot 1');
await expectErr(`select r3_open_bidding(2, 45)`, [], 'still in progress', 'cannot open a second lot');

console.log('\nTeam state during bidding (riddle mode on)');
await as(T(1));
let ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.in_round3 && ts.wallet === 1000, 'T01 in round 3 with 1000 credits');
ok(ts.lot.riddle === 'Same both ways' && ts.lot.title === null && ts.lot.prompt === null && ts.lot.hint === null,
   'riddle shown; title/prompt/hint hidden');
ok(ts.lot.can_bid === true, 'can_bid true');

console.log('\nTeam bids');
ok((await one(`select r3_team_bid(100) as x`)).x === 100, 'T01 bids 100');
await expectErr(`select r3_team_bid(105)`, [], 'multiple of 10', 'wrong increment refused');
await expectErr(`select r3_team_bid(1010)`, [], 'Over wallet', 'over wallet refused');
await as(T(2)); ok((await one(`select r3_team_bid(100) as x`)).x === 100, 'T02 bids 100 (tie)');
await as(T(3)); ok((await one(`select r3_team_bid(50) as x`)).x === 50, 'T03 bids 50');
await as(T(5)); await expectErr(`select r3_team_bid(50)`, [], 'not in Round 3', 'R2-only team refused');
await as(T(1));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.lot.my_bid === 100 && ts.lot.bids_in === 3, 'T01 sees own bid and bid count');
ok(!JSON.stringify(ts).includes('"amount"'), 'no other bid amounts leak to team');
const leak = await q(`select * from r3_bids`);
ok(leak.length === 0, 'team cannot read r3_bids table (RLS)');
await expectErr(`select _r3_lifeline(1, 1, 'hint')`, [], 'permission denied', 'internal helper not callable');

console.log('\nClose bidding → tie → re-bid');
await as(AUC);
ok((await one(`select r3_close_bidding(1, 20) as x`)).x === 'rebid', 'tie triggers rebid');
await as(T(3)); await expectErr(`select r3_team_bid(200)`, [], 'tied teams', 'non-tied team blocked from re-bid');
await as(T(1)); ok((await one(`select r3_team_bid(150) as x`)).x === 150, 'T01 re-bids 150');
await as(T(2)); ok((await one(`select r3_team_bid(120) as x`)).x === 120, 'T02 re-bids 120');
await as(AUC);
ok((await one(`select r3_close_bidding(1, 20) as x`)).x === 'won', 'T01 wins');
await as(T(1));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.wallet === 850 && ts.lot.i_won && ts.lot.winning_bid === 150, 'T01 wallet 850, i_won');

console.log('\nSolving (winner_only)');
await as(AUC);
ok((await one(`select r3_start_solving(1, 300, 60) as x`)).x, 'start solving');
await as(T(2));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.lot.prompt === 'Find palindrome pairs' && ts.lot.title === 'Palindromes', 'question visible to all teams once solving');
ok(ts.lot.can_answer === false && ts.lot.hint === null, 'non-winner cannot answer, no hint');
await expectErr(`select r3_team_answer('x')`, [], 'Only the team that won', 'non-winner answer refused');
await expectErr(`select r3_team_lifeline('hint')`, [], 'Only the team that won', 'non-winner lifeline refused');

console.log('\nLifelines');
await as(T(1));
ok((await one(`select r3_team_lifeline('hint') as x`)).x === 50, 'T01 buys hint for 50');
await expectErr(`select r3_team_lifeline('hint')`, [], 'already used', 'hint twice refused');
ok((await one(`select r3_team_lifeline('time') as x`)).x === 50, 'T01 buys extra time for 50');
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.wallet === 750, 'wallet 1000 − 150 − 50 − 50 = 750');
ok(ts.lot.hint === 'Use a hash map', 'hint revealed to buyer');
ok(new Date(ts.lot.my_deadline) - new Date(ts.lot.solve_ends_at) === 60000, 'deadline extended by 60s');

console.log('\nAnswer + judge');
ok(await one(`select r3_team_answer('first try') as x`), 'T01 answers');
ok(await one(`select r3_team_answer('second try') as x`), 'T01 resubmits before marking');
await as(AUC);
const cs = (await one(`select r3_console_state(null) as s`)).s;
ok(cs.live_id === 1 && cs.answers.length === 1 && cs.answers[0].answer === 'second try', 'console sees latest answer');
ok(cs.lifelines.length === 2 && cs.bids.length === 5, 'console sees 2 lifelines and all 5 bids');
ok(cs.bids.every((b) => b.entered_by), 'bid log has entered_by names');
ok((await one(`select r3_judge(1, 1, 'correct') as x`)).x === 'correct', 'marked correct');
await as(T(1));
await expectErr(`select r3_team_answer('third')`, [], 'already marked', 'resubmit after marking refused');
await as(AUC);
const lb = await q(`select * from r3_leaderboard()`);
const t1 = lb.find((r) => r.code === 'T01');
ok(t1.points === 120 && t1.solves === 1 && t1.credits_left === 750 && t1.rank === 1, 'leaderboard: T01 120 pts, 750 credits, rank 1');
await q(`select r3_close_challenge(1)`);
await as(T(1));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.lot === null && ts.history.length === 1 && ts.history[0].my_verdict === 'correct' && ts.history[0].lifeline_spend === 100,
   'history shows lot 1 correct with 100 lifeline spend');

console.log('\nHint lot: winner gets hint free');
await as(AUC);
await q(`select r3_open_bidding(2, 45)`);
await q(`select r3_place_bid(2, 3, 200)`); // score desk enters a slip for T03
await as(T(3));
await expectErr(`select r3_team_bid(1010)`, [], 'Over wallet', 'T03 cannot exceed 1000');
await as(AUC);
ok((await one(`select r3_close_bidding(2, 20) as x`)).x === 'won', 'T03 wins lot 2 from a slip bid');
await q(`select r3_start_solving(2, 300, null)`);
await as(T(3));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.lot.hint === 'Four boundaries', 'hint-lot winner sees hint free');
await expectErr(`select r3_team_lifeline('hint')`, [], 'already have the hint', 'buying own free hint refused');
await as(AUC);
ok((await one(`select r3_use_lifeline(2, 3, 'time') as x`)).x === 50, 'score desk applies time lifeline for slip team');

console.log('\nAdmin reset refunds bids and lifelines');
await expectErr(`select r3_reset_challenge(2)`, [], 'Not allowed', 'auctioneer cannot reset');
await as(ADMIN);
await q(`select r3_reset_challenge(2)`);
const t3 = (await q(`select * from r3_leaderboard()`)).find((r) => r.code === 'T03');
ok(t3.credits_left === 1000, 'T03 wallet back to 1000 after reset');

console.log('\nSettings (column grants) + riddle mode off + priority_then_all');
await q(`update event_state set r3_riddle_mode = false, r3_answer_mode = 'priority_then_all', r3_hint_cost = 30 where id = 1`);
ok((await one(`select r3_hint_cost from event_state`)).r3_hint_cost === 30, 'admin saves settings');
await expectErr(`update event_state set r3_answer_mode = 'nonsense' where id = 1`, [], 'check constraint', 'invalid answer mode rejected');
await as(T(1));
const blocked = await err(`update event_state set r3_credits = 99999 where id = 1`);
await db.exec(`reset role`);
ok((await one(`select r3_credits from event_state`)).r3_credits === 1000, `team cannot change settings (${blocked ?? 'RLS filtered 0 rows'})`);
await db.exec(`set role authenticated`);
await as(AUC);
await q(`select r3_open_bidding(3, 45)`);
await as(T(2));
ts = (await one(`select r3_team_state() as s`)).s;
ok(ts.lot.riddle === null && ts.lot.title === 'Nohint', 'riddle mode off: title shown during bidding');
await q(`select r3_team_bid(300)`);
await as(AUC);
await q(`select r3_close_bidding(3, 20)`);
await q(`select r3_start_solving(3, 300, 60)`);
await as(T(1));
await expectErr(`select r3_team_answer('sneak')`, [], 'priority window', 'non-winner blocked during priority window');
await expectErr(`select r3_team_lifeline('hint')`, [], 'priority window', 'non-winner lifeline blocked during priority window');
await as(T(2));
ok(await one(`select r3_team_answer('winner answer') as x`), 'winner answers in priority window');
await expectErr(`select r3_team_lifeline('hint')`, [], 'no hint', 'hint lifeline refused when lot has no hint');

console.log('\nBidding timer enforced for team bids');
await as(AUC);
await q(`select r3_close_challenge(3)`);
await as(ADMIN);
await q(`select r3_reset_challenge(2)`);
await as(AUC);
await q(`select r3_open_bidding(2, 1)`);
await db.exec(`reset role`);
await db.exec(`update r3_challenges set bid_ends_at = now() - interval '5 seconds' where id = 2`);
await db.exec(`set role authenticated`);
await as(T(4));
await expectErr(`select r3_team_bid(10)`, [], 'Bidding time is over', 'late team bid refused');
await as(AUC);
ok((await one(`select r3_place_bid(2, 4, 10) as x`)).x === 10, 'score desk can still enter a late slip');

console.log('\nAudit + freeze');
await db.exec(`reset role`);
const audits = await q(`select table_name, count(*)::int as n from audit_log where table_name like 'r3_%' group by 1 order by 1`);
ok(audits.some((a) => a.table_name === 'r3_lifelines' && a.n > 0), `audit log records lifelines (${JSON.stringify(audits)})`);
await db.exec(`set role authenticated`);
await as(ADMIN);
await q(`select set_frozen(3, true)`);
await as(T(4));
await expectErr(`select r3_team_lifeline('time')`, [], 'frozen', 'frozen round blocks lifelines');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
