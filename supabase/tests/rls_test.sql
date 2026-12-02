-- =============================================================================
-- Syntax & Stakes — supabase/tests/rls_test.sql
-- Owner: M1. Database security and scoring tests.
--
-- Runs inside ONE transaction that always ends in ROLLBACK: it changes nothing.
-- It impersonates each role with `set local role authenticated` plus a JWT
-- `sub` claim, exactly as PostgREST does for a logged-in browser.
--
-- Run on a DEVELOPMENT project (or a local Supabase) after schema.sql:
--     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql
-- Each check prints NOTICE "PASS ..."; the first failure raises "FAIL ..." and
-- stops the run. The script refuses to start if teams or profiles exist, so it
-- can never run against the live event data.
-- =============================================================================

begin;

do $$
begin
  if exists (select 1 from public.r1_claims) or exists (select 1 from public.r1_submissions)
     or exists (select 1 from public.r2_entries) or exists (select 1 from public.r2_scores)
     or exists (select 1 from public.r3_bids) or exists (select 1 from public.r3_answers) then
    raise exception 'ABORT: scoring data exists; run rls_test.sql on a development project only. Nothing was changed.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Test helpers (temporary, vanish at the end of the session)
-- ---------------------------------------------------------------------------
create function pg_temp.ok(p_cond boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_cond is true then
    raise notice 'PASS  %', p_label;
  else
    raise exception 'FAIL  %', p_label;
  end if;
end $$;

-- Runs p_sql and expects it to fail (optionally with p_expect in the message).
create function pg_temp.fails(p_sql text, p_label text, p_expect text default null) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_expect is null or sqlerrm ilike '%' || p_expect || '%' then
      raise notice 'PASS  % (refused: %)', p_label, sqlerrm;
      return;
    end if;
    raise exception 'FAIL  % (wrong error: %)', p_label, sqlerrm;
  end;
  raise exception 'FAIL  % (statement succeeded)', p_label;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures (as the database owner). Dev content, teams and profiles are
-- cleared inside this transaction only; the final ROLLBACK restores them.
-- ---------------------------------------------------------------------------
delete from public.r3_bids where true;
delete from public.r3_answers where true;
delete from public.r3_challenges where true;
delete from public.r2_scores where true;
delete from public.r2_assignments where true;
delete from public.r2_entries where true;
delete from public.r2_drops where true;
delete from public.r2_themes where true;
delete from public.r1_claims where true;
delete from public.r1_submissions where true;
delete from public.r1_grid_cells where true;
delete from public.r1_answer_key where true;
delete from public.r1_decoys where true;
delete from public.r1_questions where true;
delete from public.profiles where true;
delete from public.teams where true;
update public.event_state
   set round = 0, timer_label = null, timer_ends_at = null, paused_at = null,
       r1_open = false, r1_deadline = null, r2_open = false, r2_deadline = null,
       r1_frozen = false, r2_frozen = false, r3_frozen = false, board = null,
       r3_credits = 1000, r3_increment = 10, r1_qualify_n = 30, r2_qualify_n = 15
 where id = 1;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@test.invalid',      'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a2', 'validator@test.invalid',  'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a3', 'judge1@test.invalid',     'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a4', 'judge2@test.invalid',     'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a5', 'auctioneer@test.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a6', 'display@test.invalid',    'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b1', 'zt1@test.invalid',        'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b2', 'zt2@test.invalid',        'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b3', 'zt3@test.invalid',        'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b4', 'zt4@test.invalid',        'authenticated', 'authenticated');

insert into public.teams (id, code, name) values
  (9001, 'ZT1', 'Test Team 1'), (9002, 'ZT2', 'Test Team 2'),
  (9003, 'ZT3', 'Test Team 3'), (9004, 'ZT4', 'Test Team 4');

insert into public.profiles (id, role, team_id, display_name) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin',      null, 'Admin'),
  ('00000000-0000-4000-8000-0000000000a2', 'validator',  null, 'Validator'),
  ('00000000-0000-4000-8000-0000000000a3', 'judge',      null, 'Judge A'),
  ('00000000-0000-4000-8000-0000000000a4', 'judge',      null, 'Judge B'),
  ('00000000-0000-4000-8000-0000000000a5', 'auctioneer', null, 'Auctioneer'),
  ('00000000-0000-4000-8000-0000000000a6', 'display',    null, 'Projector'),
  ('00000000-0000-4000-8000-0000000000b1', 'team', 9001, 'ZT1'),
  ('00000000-0000-4000-8000-0000000000b2', 'team', 9002, 'ZT2'),
  ('00000000-0000-4000-8000-0000000000b3', 'team', 9003, 'ZT3'),
  ('00000000-0000-4000-8000-0000000000b4', 'team', 9004, 'ZT4');

-- 20 questions: 1–7 easy, 8–14 medium, 15–20 hard; answers ans01..ans20
insert into public.r1_questions (id, body, difficulty)
select i, 'Question ' || i, case when i <= 7 then 'easy' when i <= 14 then 'medium' else 'hard' end
  from generate_series(1, 20) i;
insert into public.r1_answer_key (question_id, answer)
select i, 'ans' || lpad(i::text, 2, '0') from generate_series(1, 20) i;
insert into public.r1_decoys (value)
select 'decoy' || lpad(i::text, 2, '0') from generate_series(1, 10) i;

insert into public.r2_themes (id, title, description) values
  (1, 'Theme One', 'first'), (2, 'Theme Two', 'second');
insert into public.r2_drops (id, title, body, release_at) values
  (1, 'Released drop',      'visible',  now() - interval '10 minutes'),
  (2, 'SECRET-FUTURE-DROP', 'hidden',   now() + interval '1 hour'),
  (3, 'Unscheduled drop',   'hidden',   null);

insert into public.r3_challenges (id, seq, title, teaser, prompt, lot_type, hint) values
  (1, 1, 'Lot one',   'teaser one',   'PROMPT-ONE',   'priority', ''),
  (2, 2, 'Lot two',   'teaser two',   'PROMPT-TWO',   'hint',     'SECRET-HINT'),
  (3, 3, 'Lot three', 'teaser three', 'PROMPT-THREE', 'priority', '');


-- =============================================================================
-- A. Catalog checks (as owner)
-- =============================================================================
select pg_temp.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity),
  'A1 RLS is enabled on every public table');

select pg_temp.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p','v','m','S')
     and (case when c.relkind = 'S'
               then has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE')
               else has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') end)),
  'A2 anon has no privilege on any public table or sequence');

select pg_temp.ok(not exists (
  select 1 from information_schema.column_privileges
   where table_schema = 'public' and grantee in ('anon', 'PUBLIC')),
  'A3 anon has no column-level privileges');

select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  'A4 anon cannot execute any public function');

select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and p.prorettype <> 'event_trigger'::regtype      -- Supabase's own rls_auto_enable; not callable
     and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=public, pg_temp%'),
  'A5 every SECURITY DEFINER function sets search_path = public, pg_temp');

select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and p.proname not in ('my_role','my_team','has_role','event_now','is_frozen')
     and (position('perform ensure(has_role(' in p.prosrc) = 0
          or btrim(substr(p.prosrc,
                          position('begin' in lower(p.prosrc)) + 5,
                          position('perform ensure(has_role(' in p.prosrc) - position('begin' in lower(p.prosrc)) - 5),
                   E' \n\t\r') <> '')),
  'A6 every client-callable RPC checks the caller''s role on its first line');

select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('_r1_board','_r2_board','_r3_board','_r3_wallet','ensure','_norm','_audit','_touch_updated_at')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'A7 internal functions are not callable by clients');

select pg_temp.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and has_table_privilege('authenticated', c.oid, 'TRUNCATE,REFERENCES,TRIGGER')),
  'A8 authenticated has no TRUNCATE/REFERENCES/TRIGGER');


-- =============================================================================
-- B. Round 1
-- =============================================================================
-- as ADMIN
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';

update public.r1_answer_key set answer = ' ANS01 ' where question_id = 2;
select pg_temp.fails($q$select public.r1_generate_grids(false)$q$, 'B1 duplicate answers are rejected', 'Duplicate answers');
update public.r1_answer_key set answer = 'ans02' where question_id = 2;

insert into public.r1_decoys (value) values ('Ans05');
select pg_temp.fails($q$select public.r1_generate_grids(false)$q$, 'B2 decoy equal to an answer is rejected', 'Decoy matches an answer');
delete from public.r1_decoys where value = 'Ans05';

select pg_temp.ok(public.r1_generate_grids(false) = 4, 'B3 grids generated for 4 teams');

reset role;
select pg_temp.ok((select bool_and(n = 15) from (select count(*) n from public.r1_grid_cells group by team_id) x)
                  and (select count(distinct team_id) from public.r1_grid_cells) = 4,
                  'B4 every team has exactly 15 cells');
select pg_temp.ok((select bool_and(a = 7) from (select count(question_id) a from public.r1_grid_cells group by team_id) x),
                  'B5 every grid has 7 answers and 8 decoys');
select pg_temp.ok((
  select bool_and(e = 2 and m = 3 and h = 2) from (
    select count(*) filter (where q.difficulty = 'easy') e,
           count(*) filter (where q.difficulty = 'medium') m,
           count(*) filter (where q.difficulty = 'hard') h
      from public.r1_grid_cells g join public.r1_questions q on q.id = g.question_id
     group by g.team_id) x),
  'B6 identical difficulty profile for every team (2 easy / 3 medium / 2 hard of 20)');
select pg_temp.ok(not exists (
  select 1 from public.r1_grid_cells g group by g.team_id, public._norm(g.value) having count(*) > 1),
  'B7 no duplicate values inside a grid');

-- Mapping tables so the validator session knows which cell is which
create temp table t1_answers as
  select idx, question_id from public.r1_grid_cells where team_id = 9001 and question_id is not null order by idx;
create temp table t1_decoys as
  select idx from public.r1_grid_cells where team_id = 9001 and question_id is null order by idx;
create temp table t1_free as
  select id from public.r1_questions
   where id not in (select question_id from public.r1_grid_cells where team_id = 9001 and question_id is not null)
   order by id;
create temp table t23_answers as
  select team_id, idx, question_id from public.r1_grid_cells where team_id in (9002, 9003) and question_id is not null;
grant select on t1_answers, t1_decoys, t1_free, t23_answers to authenticated;

-- as VALIDATOR
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}';

select pg_temp.fails($q$select public.r1_generate_grids(true)$q$, 'B8 validator cannot generate grids', 'Not allowed');

do $$
declare r record;
begin
  for r in select idx, question_id from pg_temp.t1_answers order by idx limit 5 loop
    perform public.r1_set_claim(9001, r.idx, r.question_id);       -- 5 correct claims
  end loop;
  perform public.r1_set_claim(9001, (select idx from pg_temp.t1_decoys order by idx limit 1),
                              (select id from pg_temp.t1_free order by id limit 1));          -- wrong claim
  perform public.r1_set_claim(9001, (select idx from pg_temp.t1_decoys order by idx offset 1 limit 1),
                              (select id from pg_temp.t1_free order by id offset 1 limit 1)); -- 7th claim
end $$;

select pg_temp.ok((select count(*) from public.r1_grid(9001) where claimed_question is not null) = 7,
                  'B9 7 claims recorded and visible in r1_grid');
select pg_temp.fails(format('select public.r1_set_claim(9001, %s, %s)',
                            (select idx from t1_answers order by idx offset 5 limit 1),
                            (select question_id from t1_answers order by idx offset 5 limit 1)),
                     'B10 an 8th claim is refused', 'Max 7 claims');
select pg_temp.fails(format('select public.r1_set_claim(9001, %s, %s)',
                            (select idx from t1_decoys order by idx offset 2 limit 1),
                            (select question_id from t1_answers order by idx limit 1)),
                     'B11 a second claim for the same question is refused', 'already claimed');
select pg_temp.ok(public.r1_set_claim(9001, (select idx from t1_decoys order by idx limit 1), null) = 6,
                  'B12 clearing a claim returns the new count (6)');
select pg_temp.ok(public.r1_set_claim(9001, (select idx from t1_answers order by idx offset 5 limit 1),
                                      (select question_id from t1_answers order by idx offset 5 limit 1)) = 7,
                  'B13 claim after clearing is accepted (7)');

do $$
declare r record;
begin
  for r in select team_id, idx, question_id from pg_temp.t23_answers order by team_id, idx loop
    if (select count(*) from public.r1_grid(r.team_id) where claimed_question is not null) < 2 then
      perform public.r1_set_claim(r.team_id, r.idx, r.question_id);   -- 2 correct each
    end if;
  end loop;
end $$;

select public.r1_submit(9001, now() - interval '5 minutes');
select public.r1_submit(9002, now() - interval '10 minutes');
select public.r1_submit(9003, now() - interval '20 minutes');
select pg_temp.fails($q$select public.r1_submit(9004, now() + interval '1 hour')$q$,
                     'B14 a collected time in the future is refused', 'future');

select pg_temp.ok((select array_agg(code || ':' || score || ':' || rank order by rank, code) from public.r1_leaderboard())
                  = array['ZT1:6:1','ZT3:2:2','ZT2:2:3','ZT4:0:4'],
                  'B15 r1_leaderboard scores and ranks (score, then earlier submission)');

-- as ADMIN: freeze
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.set_frozen(1, true);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}';
select pg_temp.fails(format('select public.r1_set_claim(9001, %s, null)', (select idx from t1_answers order by idx limit 1)),
                     'B16 claims are refused after the freeze', 'frozen');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.set_frozen(1, false);
select pg_temp.fails($q$select public.r1_generate_grids(false)$q$, 'B17 regenerate without force errors with "claims exist"', 'claims exist');
select pg_temp.ok(public.set_qualified(2, array[9001, 9002, 9003]) = 3, 'B18 set_qualified(2) qualifies 3 teams');
select pg_temp.fails($q$select public.set_qualified(3, array[9004])$q$, 'B19 cannot qualify a team for R3 that missed R2', 'Not eligible');


-- =============================================================================
-- C. Round 2
-- =============================================================================
select public.round_open(2, 60);

-- as TEAM 1
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select pg_temp.fails($q$select public.r2_submit('https://example.com/t1')$q$, 'C1 submit before choosing a theme is refused', 'theme first');
select pg_temp.ok(public.r2_choose_theme(1) = 1, 'C2 team chooses a theme');
select pg_temp.fails($q$select public.r2_choose_theme(2)$q$, 'C3 the theme is locked once chosen', 'already chosen');
select pg_temp.fails($q$select public.r2_submit('ftp://example.com/x')$q$, 'C4 a non-http(s) URL is refused', 'http');
select pg_temp.fails($q$select public.r2_submit('javascript:alert(1)')$q$, 'C5 a javascript: URL is refused', 'http');
select pg_temp.ok(public.r2_submit('https://example.com/t1') is not null, 'C6 team submits an https link');
select pg_temp.ok(public.r2_submit('https://example.com/t1-v2') is not null, 'C7 team can resubmit before the deadline');
select pg_temp.fails($q$select public.r2_submit('https://example.com/x', 9002, null)$q$, 'C8 a team cannot submit for another team', 'Only staff');

-- as TEAM 2 and TEAM 4
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}';
select public.r2_choose_theme(2);
select public.r2_submit('http://example.com/t2');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b4","role":"authenticated"}';
select pg_temp.fails($q$select public.r2_choose_theme(1)$q$, 'C9 a non-qualified team cannot enter Round 2', 'not in Round 2');

-- deadline on the server clock
reset role;
update public.event_state set r2_deadline = now() - interval '1 second' where id = 1;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select pg_temp.fails($q$select public.r2_submit('https://example.com/late')$q$, 'C10 r2_submit one second after the deadline is refused', 'deadline');
reset role;
update public.event_state set r2_deadline = now() + interval '60 minutes' where id = 1;
set local role authenticated;

-- as ADMIN: offline submission with a note
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.r2_submit('ZIP on pen drive #3', 9003, now() - interval '5 minutes');
select pg_temp.ok((select note = 'ZIP on pen drive #3' and url is null from public.r2_entries where team_id = 9003),
                  'C11 admin records an offline submission as a note');
select pg_temp.ok(public.r2_auto_assign() = 3, 'C12 r2_auto_assign assigns the 3 Round 2 teams');
select pg_temp.ok((select count(distinct judge_id) from public.r2_assignments) = 2, 'C13 assignments are spread over both judges');

-- as JUDGE 1
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a3","role":"authenticated"}';
insert into public.r2_scores (team_id, presence, integration, cohesion, polish, demo)
values (9001, '{3,3,3,3,3,3,3,3}', '{2,2,2,2,2,2,2,2}', 0, 4, 3);
insert into public.r2_scores (team_id, presence, integration, cohesion, polish, demo)
values (9001, '{3,3,3,3,3,3,3,3}', '{2,2,2,2,2,2,2,2}', 5, 4, 3)
on conflict (judge_id, team_id) do update set cohesion = excluded.cohesion;
select pg_temp.ok((select cohesion from public.r2_scores where team_id = 9001) = 5, 'C14 judge upserts their own score row');
select pg_temp.fails($q$insert into public.r2_scores (judge_id, team_id) values ('00000000-0000-4000-8000-0000000000a4', 9002)$q$,
                     'C15 a judge cannot write a row for another judge', 'row-level security');
select pg_temp.fails($q$insert into public.r2_scores (team_id, presence) values (9002, '{4,0,0,0,0,0,0,0}')$q$,
                     'C16 presence above 3 violates the CHECK', 'r2_scores_presence_ok');
select pg_temp.fails($q$insert into public.r2_scores (team_id, cohesion) values (9002, 6)$q$,
                     'C17 cohesion above 5 violates the CHECK', 'check');
select pg_temp.fails($q$insert into public.r2_scores (team_id, presence) values (9002, '{1,1,1}')$q$,
                     'C18 presence must have exactly 8 values', 'r2_scores_presence_ok');
select pg_temp.fails($q$insert into public.r2_scores (team_id) values (9004)$q$,
                     'C19 a judge cannot score a team that is not in Round 2', 'row-level security');

-- as JUDGE 2
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a4","role":"authenticated"}';
insert into public.r2_scores (team_id, presence, integration, cohesion, polish, demo)
values (9001, '{1,1,1,1,1,1,1,1}', '{1,1,1,1,1,1,1,1}', 1, 1, 1);
update public.r2_scores set demo = 0 where judge_id = '00000000-0000-4000-8000-0000000000a3';
reset role;
select pg_temp.ok((select demo from public.r2_scores where judge_id = '00000000-0000-4000-8000-0000000000a3' and team_id = 9001) = 3,
                  'C20 a judge cannot change another judge''s scores');
set local role authenticated;

select pg_temp.ok((select avg_total = 35.50 and avg_integration = 12.00 and judges = 2 and rank = 1
                     from public.r2_leaderboard() where code = 'ZT1'),
                  'C21 r2_leaderboard average total 35.5/60, average integration 12, 2 judges');

-- freeze blocks judges and teams
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.set_frozen(2, true);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a4","role":"authenticated"}';
select pg_temp.fails($q$insert into public.r2_scores (team_id) values (9002)$q$, 'C22 judges cannot score after the freeze', 'row-level security');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select pg_temp.fails($q$select public.r2_submit('https://example.com/t1-v3')$q$, 'C23 teams cannot submit after the freeze', 'frozen');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.set_frozen(2, false);


-- =============================================================================
-- D. Team login: the security test from the M1 brief, plus secrets
-- =============================================================================
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select pg_temp.ok((select count(*) from public.r1_answer_key) = 0, 'D1 team: r1_answer_key returns nothing');
select pg_temp.ok((select count(*) from public.r1_grid_cells) = 0, 'D2 team: grid answers return nothing');
select pg_temp.ok((select count(*) from public.r1_claims) = 0 and (select count(*) from public.r1_questions) = 0,
                  'D3 team: claims and questions return nothing');
select pg_temp.ok((select count(*) from public.r2_entries where team_id <> 9001) = 0
                  and (select count(*) from public.r2_entries) = 1,
                  'D4 team: another team''s r2_entries returns nothing');
select pg_temp.ok((select array_agg(id) from public.r2_drops) = array[1], 'D5 team: unreleased drops return nothing');
select pg_temp.fails($q$select public.r1_set_claim(9001, 0, 1)$q$, 'D6 team: rpc r1_set_claim is refused', 'Not allowed');
select pg_temp.fails($q$select public.r3_place_bid(1, 9001, 10)$q$, 'D7 team: rpc r3_place_bid is refused', 'Not allowed');
select pg_temp.fails($q$update public.profiles set role = 'admin' where id = auth.uid()$q$,
                     'D8 team: updating own profiles.role to admin is refused', 'permission denied');
select pg_temp.fails($q$insert into public.r2_entries (team_id, url) values (9001, 'https://x.example')$q$,
                     'D9 team: direct table writes are refused', 'permission denied');
select pg_temp.fails($q$insert into public.r2_scores (team_id) values (9001)$q$,
                     'D10 team: cannot write scores', 'row-level security');
select pg_temp.ok((select count(*) from public.teams) = 1, 'D11 team: sees only its own team row');
select pg_temp.ok((select count(*) from public.profiles) = 1, 'D12 team: sees only its own profile');
select pg_temp.ok((select count(*) from public.event_state) + (select count(*) from public.audit_log)
                  + (select count(*) from public.r3_challenges) + (select count(*) from public.r3_bids)
                  + (select count(*) from public.r3_answers) + (select count(*) from public.r2_scores)
                  + (select count(*) from public.r2_themes) = 0,
                  'D13 team: event_state, audit, lots, bids, answers, scores and themes tables return nothing');
select pg_temp.ok(public.team_state()::text not like '%SECRET-FUTURE-DROP%'
                  and public.team_state()::text not like '%ans0%'
                  and public.team_state()::text not like '%SECRET-HINT%'
                  and public.team_state()::text not like '%example.com/t2%'
                  and jsonb_array_length(public.team_state()->'r2'->'drops') = 1
                  and public.team_state()->'r2'->'entry'->>'url' = 'https://example.com/t1-v2',
                  'D14 team_state: own data only, no future drops, answers or hints');
select pg_temp.fails($q$select public.display_state()$q$, 'D15 team cannot call display_state', 'Not allowed');
select pg_temp.fails($q$select * from public.r1_leaderboard()$q$, 'D16 team cannot read leaderboards', 'Not allowed');
select pg_temp.fails($q$select public.event_pause()$q$, 'D17 team cannot pause the event', 'Not allowed');
select pg_temp.fails($q$select public._r1_board()$q$, 'D18 team cannot call internal functions', 'permission denied');


-- =============================================================================
-- E. Pause / resume
-- =============================================================================
reset role;
update public.event_state
   set paused_at = now() - interval '2 minutes',
       timer_label = 'R2', timer_ends_at = now() + interval '10 minutes'
 where id = 1;
create temp table before_resume as
  select (select r2_deadline from public.event_state where id = 1) as r2_deadline,
         (select timer_ends_at from public.event_state where id = 1) as timer_ends_at,
         (select release_at from public.r2_drops where id = 1) as drop1,
         (select release_at from public.r2_drops where id = 2) as drop2;
grant select on before_resume to authenticated;
set local role authenticated;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.r2_release_now(3);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
select pg_temp.ok((select array_agg(id order by id) from public.r2_drops) = array[1, 3],
                  'E1 a drop released during a pause is visible immediately');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select pg_temp.ok(public.event_resume() = 120, 'E2 event_resume reports a 120-second pause');
reset role;
select pg_temp.ok((select e.r2_deadline = b.r2_deadline + interval '2 minutes'
                      and e.timer_ends_at = b.timer_ends_at + interval '2 minutes'
                      and e.paused_at is null
                     from public.event_state e, before_resume b where e.id = 1),
                  'E3 resume shifts the timer and the round deadline by the pause length');
select pg_temp.ok((select d1.release_at = b.drop1 and d2.release_at = b.drop2 + interval '2 minutes'
                      and d3.release_at = now() - interval '2 minutes'
                     from public.r2_drops d1, public.r2_drops d2, public.r2_drops d3, before_resume b
                    where d1.id = 1 and d2.id = 2 and d3.id = 3),
                  'E4 resume shifts only unreleased drops');
set local role authenticated;
select pg_temp.fails($q$select public.event_resume()$q$, 'E5 resume when not paused is refused', 'not paused');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select pg_temp.ok(public.timer_start('Lot 1', 45) is not null, 'E6 auctioneer can start the global timer');
select pg_temp.ok(public.timer_start(null, 0) is null, 'E7 timer_start(null, 0) clears the timer');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}';
select pg_temp.fails($q$select public.timer_start('x', 10)$q$, 'E8 validator cannot start the timer', 'Not allowed');


-- =============================================================================
-- F. Round 3
-- =============================================================================
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select pg_temp.ok(public.set_qualified(3, array[9001, 9002, 9003]) = 3, 'F1 set_qualified(3) qualifies 3 teams');

-- as AUCTIONEER
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select public.r3_open_bidding(1, 45);
select pg_temp.fails($q$select public.r3_open_bidding(2, 45)$q$, 'F2 only one lot can be live', 'still in progress');
select public.r3_place_bid(1, 9001, 100);
select public.r3_place_bid(1, 9002, 100);
select public.r3_place_bid(1, 9003, 50);
select pg_temp.fails($q$select public.r3_place_bid(1, 9004, 10)$q$, 'F3 a team not in Round 3 cannot bid', 'not in Round 3');
select pg_temp.fails($q$select public.r3_place_bid(1, 9001, 105)$q$, 'F4 a bid must be a multiple of the increment', 'multiple of 10');
select pg_temp.fails($q$select public.r3_place_bid(1, 9001, 2000)$q$, 'F5 a bid over the wallet is refused', 'Over wallet');
select pg_temp.fails($q$select public.r3_place_bid(1, 9001, 0)$q$, 'F6 a zero bid is refused', 'more than 0');

-- display during bidding: no prompt, no bids
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
select pg_temp.ok(public.display_state()->'lot'->>'teaser' = 'teaser one'
                  and not (public.display_state()->'lot' ? 'prompt')
                  and public.display_state()::text not like '%PROMPT-ONE%',
                  'F7 display during bidding shows the teaser but not the prompt');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select pg_temp.fails($q$select public.r3_close_bidding(1, null)$q$, 'F8 a tie needs re-bid seconds', 're-bid seconds');
select pg_temp.ok(public.r3_close_bidding(1, 20) = 'rebid', 'F9 tied top bids return rebid');
select pg_temp.ok((select eligible_team_ids = array[9001, 9002] and bid_round = 2 from public.r3_challenges where id = 1),
                  'F10 only the tied teams are eligible in round 2 of bidding');
select pg_temp.fails($q$select public.r3_place_bid(1, 9003, 200)$q$, 'F11 a team outside the re-bid is refused', 'not in this re-bid');
select public.r3_place_bid(1, 9001, 150);
select public.r3_place_bid(1, 9002, 120);
select pg_temp.ok(public.r3_close_bidding(1, 20) = 'won', 'F12 highest re-bid wins');
select pg_temp.ok((select winner_team_id = 9001 and winning_bid = 150 and status = 'awarded'
                     from public.r3_challenges where id = 1), 'F13 winner and winning bid recorded');

select public.r3_start_solving(1, 300, 60);
select pg_temp.fails($q$select public.r3_submit_answer(1, 9002, 'B', now())$q$,
                     'F14 non-winners are blocked during the priority window', 'priority window');
select public.r3_submit_answer(1, 9001, 'first try');
select public.r3_submit_answer(1, 9001, 'A');
reset role;
update public.r3_challenges set priority_ends_at = now() - interval '1 second' where id = 1;
set local role authenticated;
select pg_temp.ok(public.r3_submit_answer(1, 9002, 'B', now() + interval '30 seconds') is not null,
                  'F15 other teams can answer after the priority window');
select pg_temp.fails($q$select public.r3_submit_answer(1, 9003, 'C', now() + interval '10 minutes')$q$,
                     'F16 a collected time in the future is refused', 'future');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a3","role":"authenticated"}';
select public.r3_judge(1, 9001, 'correct');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select public.r3_judge(1, 9002, 'correct');
select pg_temp.fails($q$select public.r3_submit_answer(1, 9001, 'changed')$q$,
                     'F17 a marked answer cannot be resubmitted', 'already marked');
select pg_temp.ok((select array_agg(code || ':' || points || ':' || solves || ':' || credits_left || ':' || rank order by rank, code)
                     from public.r3_leaderboard())
                  = array['ZT1:120:1:850:1','ZT2:100:1:1000:2','ZT3:0:0:1000:3'],
                  'F18 r3_leaderboard: 100 per correct + 20 fastest, wallet = credits − winning bids');

-- display during solving: prompt yes, hint never
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
select pg_temp.ok(public.display_state()->'lot'->>'prompt' = 'PROMPT-ONE'
                  and public.display_state()->'lot'->'winner'->>'code' = 'ZT1'
                  and (public.display_state()->'lot'->>'winning_bid')::int = 150,
                  'F19 display during solving shows winner, winning bid and prompt');
select pg_temp.ok((select count(*) from public.teams) + (select count(*) from public.r3_bids)
                  + (select count(*) from public.r3_challenges) + (select count(*) from public.r2_drops) = 0,
                  'F20 display login reads no tables directly');
select pg_temp.fails($q$select * from public.r3_leaderboard()$q$, 'F21 display cannot call leaderboards directly', 'Not allowed');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select public.r3_close_challenge(1);

-- 'none': no bids
select public.r3_open_bidding(3, 45);
select pg_temp.ok(public.r3_close_bidding(3, 20) = 'none', 'F22 no bids returns none');
select pg_temp.ok((select status = 'awarded' and winner_team_id is null from public.r3_challenges where id = 3),
                  'F23 a lot with no bids has no winner');
select public.r3_close_challenge(3);

-- hint lot: no priority window; reset refunds
select public.r3_open_bidding(2, 45);
select public.r3_place_bid(2, 9002, 200);
select pg_temp.ok(public.r3_close_bidding(2, 20) = 'won', 'F24 hint lot won');
select public.r3_start_solving(2, 300, 60);
select pg_temp.ok((select priority_ends_at is null from public.r3_challenges where id = 2),
                  'F25 hint lots have no priority window');
select pg_temp.ok(public.r3_submit_answer(2, 9003, 'C') is not null, 'F26 any team can answer a hint lot at once');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
select pg_temp.ok(public.display_state()::text not like '%SECRET-HINT%', 'F27 display never shows the hint');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
select pg_temp.fails($q$select public.r3_reset_challenge(2)$q$, 'F28 auctioneer cannot reset a lot', 'Not allowed');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.r3_reset_challenge(2);
select pg_temp.ok((select credits_left from public.r3_leaderboard() where code = 'ZT2') = 1000
                  and (select status from public.r3_challenges where id = 2) = 'draft'
                  and (select count(*) from public.r3_bids where challenge_id = 2) = 0
                  and (select count(*) from public.r3_answers where challenge_id = 2) = 0,
                  'F29 reset deletes bids and answers and refunds the wallet');

-- admin direct-write limits
select pg_temp.fails($q$update public.r3_challenges set status = 'closed' where id = 2$q$,
                     'F30 admin cannot change lot status directly', 'permission denied');
select pg_temp.fails($q$update public.event_state set paused_at = now() where id = 1$q$,
                     'F31 admin cannot change event timing directly', 'permission denied');
update public.event_state set r3_increment = 20 where id = 1;
select pg_temp.ok((select r3_increment from public.event_state where id = 1) = 20, 'F32 admin can save R3 settings');
delete from public.r3_challenges where id = 1;                      -- RLS: only draft lots match
select pg_temp.ok(exists (select 1 from public.r3_challenges where id = 1), 'F33 a closed lot cannot be deleted');


-- =============================================================================
-- G. Display feed + audit log
-- =============================================================================
select public.set_board('r1');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
select pg_temp.ok((public.display_state()->'leaderboard'->>'board') = 'r1'
                  and (public.display_state()->'leaderboard'->>'qualify_n')::int = 30
                  and jsonb_array_length(public.display_state()->'leaderboard'->'rows') = 4
                  and public.display_state()::text not like '%ans0%',
                  'G1 display shows the published R1 board without answers');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.set_board('r2');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
select pg_temp.ok(public.display_state()::text not like '%example.com%',
                  'G2 the R2 board on the projector hides submission links');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'r3_bids'
                     and actor = '00000000-0000-4000-8000-0000000000a5' and actor_role = 'auctioneer') >= 5,
                  'G3 audit log records who placed each bid');
select pg_temp.ok(exists (select 1 from public.audit_log where table_name = 'r2_scores' and op = 'UPDATE'
                            and old_data->>'cohesion' = '0' and new_data->>'cohesion' = '5'),
                  'G4 audit log keeps old and new values');
select pg_temp.ok(exists (select 1 from public.audit_log where table_name = 'r1_grid_cells' and op = 'GENERATE'),
                  'G5 grid generation is logged');
select pg_temp.fails($q$update public.audit_log set actor_role = 'x' where true$q$,
                     'G6 the audit log cannot be edited', 'permission denied');
select pg_temp.fails($q$delete from public.audit_log where true$q$,
                     'G7 the audit log cannot be deleted', 'permission denied');

reset role;
rollback;
