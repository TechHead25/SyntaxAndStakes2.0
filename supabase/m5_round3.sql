-- =============================================================================
-- M5 — Round 3 Auction Battle: team panel, lifelines, riddle mode, console feed
--
-- STATUS: proposal for M1 review. Run AFTER supabase/schema.sql, and run it
-- again every time schema.sql is re-run (schema.sql re-creates _r3_wallet and
-- _r3_board without lifeline costs and revokes every function grant).
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/m5_round3.sql
--
-- Safe to re-run: additive columns/tables, create-or-replace functions.
--
-- What it adds
--   1. Settings on event_state: riddle mode, answer mode, lifeline prices,
--      default timers (bid, re-bid, priority, solve).
--   2. r3_lifelines: a team buys a hint or extra time on the live lot.
--      Wallet = r3_credits − winning bids − lifeline costs (still never stored,
--      so resetting a lot refunds bids AND lifelines).
--   3. Team-side RPCs: r3_team_state(), r3_team_bid(), r3_team_answer(),
--      r3_team_lifeline(). Each acts only for the caller's own team.
--   4. Staff RPCs: r3_console_state(p_ch) (one feed for the auctioneer/admin
--      console), r3_use_lifeline() (score desk applies a lifeline for a slip team).
--   5. r3_submit_answer keeps its contract but now honours answer mode and
--      a team's extra-time lifeline. r3_reset_challenge keeps its contract
--      but also deletes the lot's lifelines (so they are refunded).
--
-- Tested with supabase/tests/m5_round3_test.mjs (61 checks, PGlite).
--
-- Contract notes for M2 (projector): lot status values are unchanged. The
-- projector still reads `teaser` from display_state(); with riddle mode off,
-- leave teasers empty or show the title (see r3_team_state for the team view).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Settings
-- -----------------------------------------------------------------------------
alter table public.event_state
  add column if not exists r3_riddle_mode      boolean not null default true,
  add column if not exists r3_answer_mode      text    not null default 'winner_only',
  add column if not exists r3_lifelines_on     boolean not null default true,
  add column if not exists r3_hint_cost        int     not null default 50,
  add column if not exists r3_time_cost        int     not null default 50,
  add column if not exists r3_time_seconds     int     not null default 60,
  add column if not exists r3_bid_seconds      int     not null default 45,
  add column if not exists r3_rebid_seconds    int     not null default 20,
  add column if not exists r3_priority_seconds int     not null default 60,
  add column if not exists r3_solve_seconds    int     not null default 300;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'event_state_r3_settings_chk') then
    alter table public.event_state add constraint event_state_r3_settings_chk check (
      r3_answer_mode in ('winner_only','priority_then_all')
      and r3_hint_cost >= 0 and r3_time_cost >= 0
      and r3_time_seconds > 0 and r3_bid_seconds > 0 and r3_rebid_seconds > 0
      and r3_priority_seconds >= 0 and r3_solve_seconds > 0);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Lifelines
-- -----------------------------------------------------------------------------
create table if not exists public.r3_lifelines (
  challenge_id  int  not null references public.r3_challenges (id) on delete cascade,
  team_id       int  not null references public.teams (id) on delete cascade,
  kind          text not null check (kind in ('hint','time')),
  cost          int  not null check (cost >= 0),
  extra_seconds int  not null default 0 check (extra_seconds >= 0),
  used_at       timestamptz not null default now(),
  entered_by    uuid,
  primary key (challenge_id, team_id, kind)
);

drop trigger if exists audit_r3_lifelines on public.r3_lifelines;
create trigger audit_r3_lifelines after insert or update or delete on public.r3_lifelines
  for each row execute function public._audit();

alter table public.r3_lifelines enable row level security;
drop policy if exists r3_lifelines_select_staff on public.r3_lifelines;
create policy r3_lifelines_select_staff on public.r3_lifelines for select to authenticated
  using ((select has_role('admin','auctioneer','judge')));

-- -----------------------------------------------------------------------------
-- 3. Wallet and board now subtract lifeline costs (same signatures)
-- -----------------------------------------------------------------------------
create or replace function public._r3_wallet(p_team int)
returns int
language sql stable security definer set search_path = public, pg_temp
as $$
  select (select e.r3_credits from public.event_state e where e.id = 1)
       - coalesce((select sum(c.winning_bid) from public.r3_challenges c
                    where c.winner_team_id = p_team), 0)::int
       - coalesce((select sum(l.cost) from public.r3_lifelines l
                    where l.team_id = p_team), 0)::int
$$;

create or replace function public._r3_board()
returns table (team_id int, code text, name text, points int, solves int, credits_left int, rank int)
language sql stable security definer set search_path = public, pg_temp
as $$
  with correct as (
    select a.challenge_id, a.team_id,
           a.answered_at = min(a.answered_at) over (partition by a.challenge_id) as fastest
      from public.r3_answers a
     where a.verdict = 'correct'
  ), p as (
    select c.team_id, count(*)::int as solves, (count(*) filter (where c.fastest))::int as fast
      from correct c group by c.team_id
  ), spent as (
    select c.winner_team_id as team_id, sum(c.winning_bid)::int as s
      from public.r3_challenges c where c.winner_team_id is not null group by 1
  ), lifeline as (
    select l.team_id, sum(l.cost)::int as s from public.r3_lifelines l group by 1
  ), b as (
    select t.id, t.code, t.name,
           100 * coalesce(p.solves, 0) + 20 * coalesce(p.fast, 0) as points,
           coalesce(p.solves, 0) as solves,
           ev.r3_credits - coalesce(spent.s, 0) - coalesce(lifeline.s, 0) as credits_left
      from public.teams t
      cross join public.event_state ev
      left join p on p.team_id = t.id
      left join spent on spent.team_id = t.id
      left join lifeline on lifeline.team_id = t.id
     where ev.id = 1 and t.round_reached >= 3
  )
  select b.id, b.code, b.name, b.points, b.solves, b.credits_left,
         (rank() over (order by b.points desc, b.solves desc, b.credits_left desc))::int
    from b
   order by 7, 2
$$;

-- Extra seconds a team bought on a lot (0 if none).
create or replace function public._r3_extra(p_ch int, p_team int)
returns int
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce((select sum(l.extra_seconds) from public.r3_lifelines l
                    where l.challenge_id = p_ch and l.team_id = p_team), 0)::int
$$;

-- The live lot (one at a time), or null.
create or replace function public._r3_live_lot()
returns int
language sql stable security definer set search_path = public, pg_temp
as $$
  select c.id from public.r3_challenges c
   where c.status in ('bidding','awarded','solving')
   order by c.updated_at desc limit 1
$$;

-- May this team answer this lot at time p_at? Returns null if yes, else the reason.
create or replace function public._r3_answer_block(p_ch int, p_team int, p_at timestamptz)
returns text
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_ch   r3_challenges%rowtype;
  v_mode text;
begin
  select * into v_ch from r3_challenges where id = p_ch;
  if not found then return 'Lot not found'; end if;
  if v_ch.status <> 'solving' then return 'This lot is not in solving'; end if;
  if not exists (select 1 from teams where id = p_team and round_reached >= 3) then
    return 'Team is not in Round 3';
  end if;
  select r3_answer_mode into v_mode from event_state where id = 1;
  if v_mode = 'winner_only' then
    if v_ch.winner_team_id is distinct from p_team then
      return 'Only the team that won this lot may answer';
    end if;
  elsif v_ch.priority_ends_at is not null and p_at < v_ch.priority_ends_at
        and p_team is distinct from v_ch.winner_team_id then
    return 'Only the winning team may answer during the priority window';
  end if;
  if v_ch.solve_ends_at is not null
     and p_at > v_ch.solve_ends_at + make_interval(secs => _r3_extra(p_ch, p_team)) then
    return 'Answer was collected after the solve time ended';
  end if;
  return null;
end;
$$;

-- Shared answer write (role checked by callers).
create or replace function public._r3_answer(p_ch int, p_team int, p_answer text, p_at timestamptz)
returns timestamptz
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_verdict text;
begin
  perform ensure(not is_frozen(3), 'Round 3 is frozen');
  perform 1 from r3_challenges where id = p_ch for update;
  perform ensure(found, 'Lot not found');
  perform ensure(length(trim(coalesce(p_answer, ''))) > 0, 'Enter the answer');
  perform ensure(p_at <= now() + interval '1 minute', 'Collected time is in the future');
  perform ensure(_r3_answer_block(p_ch, p_team, p_at) is null, _r3_answer_block(p_ch, p_team, p_at));

  select a.verdict into v_verdict from r3_answers a where a.challenge_id = p_ch and a.team_id = p_team;
  perform ensure(v_verdict is null, 'This answer is already marked; clear the verdict first');

  insert into r3_answers (challenge_id, team_id, answer, answered_at, entered_by)
  values (p_ch, p_team, trim(p_answer), p_at, auth.uid())
  on conflict (challenge_id, team_id) do update
    set answer = excluded.answer, answered_at = excluded.answered_at,
        entered_by = excluded.entered_by, updated_at = now();
  return p_at;
end;
$$;

-- Same contract as schema.sql; now also deletes the lot's lifelines, so the
-- wallet refunds lifeline costs too.
create or replace function public.r3_reset_challenge(p_ch int)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(not is_frozen(3), 'Round 3 is frozen');
  perform 1 from r3_challenges where id = p_ch for update;
  perform ensure(found, 'Lot not found');
  delete from r3_bids where challenge_id = p_ch;
  delete from r3_answers where challenge_id = p_ch;
  delete from r3_lifelines where challenge_id = p_ch;
  update r3_challenges
     set status = 'draft', bid_round = 1, eligible_team_ids = null,
         winner_team_id = null, winning_bid = null,
         bid_ends_at = null, solve_ends_at = null, priority_ends_at = null, updated_at = now()
   where id = p_ch;
end;
$$;

-- Same contract as schema.sql; now honours answer mode and extra time.
create or replace function public.r3_submit_answer(p_ch int, p_team int, p_answer text, p_at timestamptz default null)
returns timestamptz
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform ensure(has_role('auctioneer','admin'), 'Not allowed');
  return _r3_answer(p_ch, p_team, p_answer, coalesce(p_at, now()));
end;
$$;

-- Shared lifeline purchase (role checked by callers).
create or replace function public._r3_lifeline(p_ch int, p_team int, p_kind text)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_ch   r3_challenges%rowtype;
  v_ev   event_state%rowtype;
  v_cost int;
  v_secs int := 0;
  v_block text;
begin
  perform ensure(not is_frozen(3), 'Round 3 is frozen');
  select * into v_ev from event_state where id = 1;
  perform ensure(v_ev.r3_lifelines_on, 'Lifelines are switched off');
  perform ensure(p_kind in ('hint','time'), 'Lifeline must be hint or time');
  select * into v_ch from r3_challenges where id = p_ch for update;
  perform ensure(found, 'Lot not found');
  perform ensure(v_ch.status = 'solving', 'Lifelines can only be used while solving');
  v_block := _r3_answer_block(p_ch, p_team, now());
  if v_block like 'Answer was collected%' then
    v_block := 'Solve time is over';
  end if;
  perform ensure(v_block is null, v_block);
  perform ensure(not exists (select 1 from r3_answers a where a.challenge_id = p_ch
                              and a.team_id = p_team and a.verdict is not null),
                 'This answer is already marked');
  perform ensure(not exists (select 1 from r3_lifelines l where l.challenge_id = p_ch
                              and l.team_id = p_team and l.kind = p_kind),
                 format('The %s lifeline is already used on this lot', p_kind));
  if p_kind = 'hint' then
    perform ensure(length(trim(v_ch.hint)) > 0, 'This lot has no hint');
    perform ensure(not (v_ch.lot_type = 'hint' and v_ch.winner_team_id = p_team),
                   'You already have the hint for this lot');
    v_cost := v_ev.r3_hint_cost;
  else
    v_cost := v_ev.r3_time_cost;
    v_secs := v_ev.r3_time_seconds;
  end if;
  perform ensure(v_cost <= _r3_wallet(p_team),
                 format('Not enough credits: %s left, lifeline costs %s', _r3_wallet(p_team), v_cost));

  insert into r3_lifelines (challenge_id, team_id, kind, cost, extra_seconds, entered_by)
  values (p_ch, p_team, p_kind, v_cost, v_secs, auth.uid());
  return v_cost;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Team RPCs (act only for the caller's own team)
-- -----------------------------------------------------------------------------
create or replace function public.r3_team_bid(p_amount int)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_team   int := my_team();
  v_ch     r3_challenges%rowtype;
  v_inc    int;
  v_wallet int;
begin
  perform ensure(has_role('team') and v_team is not null, 'Not allowed');
  perform ensure(not is_frozen(3), 'Round 3 is frozen');
  perform ensure(exists (select 1 from teams where id = v_team and round_reached >= 3),
                 'Your team is not in Round 3');
  select * into v_ch from r3_challenges where id = _r3_live_lot() for update;
  perform ensure(found and v_ch.status = 'bidding', 'Bidding is not open');
  perform ensure(v_ch.eligible_team_ids is null or v_team = any (v_ch.eligible_team_ids),
                 'Only the tied teams can bid in this re-bid');
  perform ensure(v_ch.bid_ends_at is null or event_now() <= v_ch.bid_ends_at, 'Bidding time is over');
  select r3_increment into v_inc from event_state where id = 1;
  v_wallet := _r3_wallet(v_team);
  perform ensure(p_amount is not null and p_amount > 0, 'Bid must be more than 0');
  perform ensure(p_amount % v_inc = 0, format('Bid must be a multiple of %s', v_inc));
  perform ensure(p_amount <= v_wallet, format('Over wallet: %s credits left', v_wallet));

  insert into r3_bids (challenge_id, team_id, bid_round, amount, entered_by)
  values (v_ch.id, v_team, v_ch.bid_round, p_amount, auth.uid())
  on conflict (challenge_id, team_id, bid_round) do update
    set amount = excluded.amount, entered_by = excluded.entered_by, entered_at = now();
  return p_amount;
end;
$$;

create or replace function public.r3_team_answer(p_answer text)
returns timestamptz
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_team int := my_team();
  v_ch   int := _r3_live_lot();
begin
  perform ensure(has_role('team') and v_team is not null, 'Not allowed');
  perform ensure(v_ch is not null, 'No lot is live');
  return _r3_answer(v_ch, v_team, p_answer, now());
end;
$$;

create or replace function public.r3_team_lifeline(p_kind text)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_team int := my_team();
  v_ch   int := _r3_live_lot();
begin
  perform ensure(has_role('team') and v_team is not null, 'Not allowed');
  perform ensure(v_ch is not null, 'No lot is live');
  return _r3_lifeline(v_ch, v_team, p_kind);
end;
$$;

-- Score desk applies a lifeline for a team answering on slips.
create or replace function public.r3_use_lifeline(p_ch int, p_team int, p_kind text)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform ensure(has_role('auctioneer','admin'), 'Not allowed');
  return _r3_lifeline(p_ch, p_team, p_kind);
end;
$$;

-- Everything the team's Round 3 screen needs. Never includes other teams'
-- bids, answers or lifelines, the hint (unless this team won a hint lot or
-- bought the hint), or a lot's prompt before solving starts.
create or replace function public.r3_team_state()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_team  teams%rowtype;
  v_ev    event_state%rowtype;
  v_ch    r3_challenges%rowtype;
  v_lot   jsonb;
  v_me    record;
  v_hint  boolean;
  v_block text;
begin
  perform ensure(has_role('team'), 'Not allowed');
  select * into v_team from teams where id = my_team();
  perform ensure(found, 'Team not found');
  select * into v_ev from event_state where id = 1;

  if v_team.round_reached < 3 then
    return jsonb_build_object(
      'server_now', now(), 'in_round3', false,
      'team', jsonb_build_object('id', v_team.id, 'code', v_team.code, 'name', v_team.name),
      'event', jsonb_build_object('round', v_ev.round, 'paused_at', v_ev.paused_at));
  end if;

  select * into v_me from _r3_board() b where b.team_id = v_team.id;

  select * into v_ch from r3_challenges where id = _r3_live_lot();
  if found then
    v_hint := (v_ch.lot_type = 'hint' and v_ch.winner_team_id = v_team.id
               and v_ch.status = 'solving')
           or exists (select 1 from r3_lifelines l where l.challenge_id = v_ch.id
                       and l.team_id = v_team.id and l.kind = 'hint');
    v_block := case when v_ch.status = 'solving' then _r3_answer_block(v_ch.id, v_team.id, now()) end;
    v_lot := jsonb_build_object(
      'id', v_ch.id, 'seq', v_ch.seq, 'lot_type', v_ch.lot_type, 'status', v_ch.status,
      'bid_round', v_ch.bid_round, 'bid_ends_at', v_ch.bid_ends_at,
      'riddle', case when v_ev.r3_riddle_mode and length(trim(v_ch.teaser)) > 0 then v_ch.teaser end,
      'title', case when not v_ev.r3_riddle_mode or v_ch.status = 'solving' then v_ch.title end,
      'prompt', case when v_ch.status = 'solving' then v_ch.prompt end,
      'hint', case when v_hint then v_ch.hint end,
      'has_hint', length(trim(v_ch.hint)) > 0,
      'solve_ends_at', v_ch.solve_ends_at,
      'priority_ends_at', v_ch.priority_ends_at,
      'my_deadline', case when v_ch.solve_ends_at is not null
                          then v_ch.solve_ends_at + make_interval(secs => _r3_extra(v_ch.id, v_team.id)) end,
      'can_bid', v_ch.status = 'bidding'
                 and (v_ch.eligible_team_ids is null or v_team.id = any (v_ch.eligible_team_ids))
                 and (v_ch.bid_ends_at is null or event_now() <= v_ch.bid_ends_at),
      'is_rebid', v_ch.eligible_team_ids is not null,
      'in_rebid', v_ch.eligible_team_ids is null or v_team.id = any (v_ch.eligible_team_ids),
      'my_bid', (select b.amount from r3_bids b where b.challenge_id = v_ch.id
                  and b.team_id = v_team.id and b.bid_round = v_ch.bid_round),
      'bids_in', (select count(*) from r3_bids b where b.challenge_id = v_ch.id
                   and b.bid_round = v_ch.bid_round),
      'winner', (select jsonb_build_object('code', t.code, 'name', t.name)
                   from teams t where t.id = v_ch.winner_team_id),
      'winning_bid', case when v_ch.status in ('awarded','solving') then v_ch.winning_bid end,
      'i_won', v_ch.winner_team_id = v_team.id,
      'can_answer', v_ch.status = 'solving' and v_block is null,
      'answer_block', v_block,
      'my_answer', (select jsonb_build_object('answer', a.answer, 'answered_at', a.answered_at,
                                              'verdict', a.verdict)
                      from r3_answers a where a.challenge_id = v_ch.id and a.team_id = v_team.id),
      'lifelines', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'cost', l.cost,
                                                                 'extra_seconds', l.extra_seconds,
                                                                 'used_at', l.used_at))
                               from r3_lifelines l where l.challenge_id = v_ch.id
                                and l.team_id = v_team.id), '[]'::jsonb));
  end if;

  return jsonb_build_object(
    'server_now', now(),
    'in_round3', true,
    'team', jsonb_build_object('id', v_team.id, 'code', v_team.code, 'name', v_team.name),
    'event', jsonb_build_object('round', v_ev.round, 'paused_at', v_ev.paused_at,
                                'frozen', v_ev.r3_frozen),
    'wallet', _r3_wallet(v_team.id),
    'points', coalesce(v_me.points, 0),
    'solves', coalesce(v_me.solves, 0),
    'rank', v_me.rank,
    'settings', jsonb_build_object(
      'credits', v_ev.r3_credits, 'increment', v_ev.r3_increment,
      'riddle_mode', v_ev.r3_riddle_mode, 'answer_mode', v_ev.r3_answer_mode,
      'lifelines_on', v_ev.r3_lifelines_on, 'hint_cost', v_ev.r3_hint_cost,
      'time_cost', v_ev.r3_time_cost, 'time_seconds', v_ev.r3_time_seconds),
    'lot', v_lot,
    'lots_total', (select count(*) from r3_challenges),
    'lots_closed', (select count(*) from r3_challenges where status = 'closed'),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
                  'seq', c.seq, 'title', c.title,
                  'winner_code', (select t.code from teams t where t.id = c.winner_team_id),
                  'winning_bid', c.winning_bid,
                  'i_won', c.winner_team_id = v_team.id,
                  'my_verdict', (select a.verdict from r3_answers a
                                  where a.challenge_id = c.id and a.team_id = v_team.id),
                  'lifeline_spend', (select coalesce(sum(l.cost), 0) from r3_lifelines l
                                      where l.challenge_id = c.id and l.team_id = v_team.id))
                  order by c.seq)
                 from r3_challenges c where c.status = 'closed'), '[]'::jsonb),
    'leaderboard', case when v_ev.board = 'r3' then coalesce(
        (select jsonb_agg(jsonb_build_object('rank', b.rank, 'code', b.code, 'name', b.name,
                                             'points', b.points, 'solves', b.solves,
                                             'credits_left', b.credits_left)
                          order by b.rank, b.code)
           from _r3_board() b), '[]'::jsonb) end
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Staff console feed: one call returns everything the console renders.
--    p_ch = lot to inspect (bids/answers/lifelines); null = the live lot.
-- -----------------------------------------------------------------------------
create or replace function public.r3_console_state(p_ch int default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_ev   event_state%rowtype;
  v_live int := _r3_live_lot();
  v_sel  int;
begin
  perform ensure(has_role('auctioneer','admin'), 'Not allowed');
  select * into v_ev from event_state where id = 1;
  v_sel := coalesce(p_ch, v_live);

  return jsonb_build_object(
    'server_now', now(),
    'live_id', v_live,
    'selected_id', v_sel,
    'event', jsonb_build_object('round', v_ev.round, 'paused_at', v_ev.paused_at,
                                'frozen', v_ev.r3_frozen, 'board', v_ev.board,
                                'timer_label', v_ev.timer_label, 'timer_ends_at', v_ev.timer_ends_at),
    'settings', jsonb_build_object(
      'credits', v_ev.r3_credits, 'increment', v_ev.r3_increment,
      'riddle_mode', v_ev.r3_riddle_mode, 'answer_mode', v_ev.r3_answer_mode,
      'lifelines_on', v_ev.r3_lifelines_on, 'hint_cost', v_ev.r3_hint_cost,
      'time_cost', v_ev.r3_time_cost, 'time_seconds', v_ev.r3_time_seconds,
      'bid_seconds', v_ev.r3_bid_seconds, 'rebid_seconds', v_ev.r3_rebid_seconds,
      'priority_seconds', v_ev.r3_priority_seconds, 'solve_seconds', v_ev.r3_solve_seconds),
    'lots', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                         'winner_code', (select t.code from teams t where t.id = c.winner_team_id))
                       order by c.seq) from r3_challenges c), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
                         'team_id', b.team_id, 'code', b.code, 'name', b.name,
                         'points', b.points, 'solves', b.solves, 'wallet', b.credits_left,
                         'rank', b.rank,
                         'lots_won', (select count(*) from r3_challenges c where c.winner_team_id = b.team_id),
                         'lifeline_spend', (select coalesce(sum(l.cost), 0) from r3_lifelines l
                                             where l.team_id = b.team_id))
                       order by b.code) from _r3_board() b), '[]'::jsonb),
    'bids', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', bd.id, 'team_id', bd.team_id, 'bid_round', bd.bid_round,
                         'amount', bd.amount, 'entered_at', bd.entered_at,
                         'entered_by', coalesce(nullif(p.display_name, ''), p.role))
                       order by bd.bid_round desc, bd.amount desc, bd.entered_at)
                       from r3_bids bd left join profiles p on p.id = bd.entered_by
                      where bd.challenge_id = v_sel), '[]'::jsonb),
    'answers', coalesce((select jsonb_agg(jsonb_build_object(
                         'team_id', a.team_id, 'answer', a.answer, 'answered_at', a.answered_at,
                         'verdict', a.verdict,
                         'entered_by', coalesce(nullif(pe.display_name, ''), pe.role),
                         'judged_by', coalesce(nullif(pj.display_name, ''), pj.role),
                         'fastest', a.verdict = 'correct' and a.answered_at = (
                            select min(x.answered_at) from r3_answers x
                             where x.challenge_id = a.challenge_id and x.verdict = 'correct'))
                       order by a.answered_at)
                       from r3_answers a
                       left join profiles pe on pe.id = a.entered_by
                       left join profiles pj on pj.id = a.judged_by
                      where a.challenge_id = v_sel), '[]'::jsonb),
    'lifelines', coalesce((select jsonb_agg(jsonb_build_object(
                         'team_id', l.team_id, 'kind', l.kind, 'cost', l.cost,
                         'extra_seconds', l.extra_seconds, 'used_at', l.used_at,
                         'entered_by', coalesce(nullif(p.display_name, ''), p.role))
                       order by l.used_at)
                       from r3_lifelines l left join profiles p on p.id = l.entered_by
                      where l.challenge_id = v_sel), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Grants (schema.sql revokes everything, so re-grant here)
-- -----------------------------------------------------------------------------
revoke all on public.r3_lifelines from anon, authenticated, public;
grant select on public.r3_lifelines to authenticated;

grant update (r3_riddle_mode, r3_answer_mode, r3_lifelines_on, r3_hint_cost, r3_time_cost,
              r3_time_seconds, r3_bid_seconds, r3_rebid_seconds, r3_priority_seconds,
              r3_solve_seconds)
  on public.event_state to authenticated;

revoke all on function public._r3_extra(int, int), public._r3_live_lot(),
                       public._r3_answer_block(int, int, timestamptz),
                       public._r3_answer(int, int, text, timestamptz),
                       public._r3_lifeline(int, int, text)
  from anon, authenticated, public;

-- New functions get EXECUTE for PUBLIC by default; only signed-in users may call them.
revoke all on function
  public.r3_submit_answer(int, int, text, timestamptz),
  public.r3_reset_challenge(int),
  public.r3_team_state(),
  public.r3_team_bid(int),
  public.r3_team_answer(text),
  public.r3_team_lifeline(text),
  public.r3_use_lifeline(int, int, text),
  public.r3_console_state(int)
  from public, anon;

grant execute on function
  public.r3_submit_answer(int, int, text, timestamptz),
  public.r3_reset_challenge(int),
  public.r3_team_state(),
  public.r3_team_bid(int),
  public.r3_team_answer(text),
  public.r3_team_lifeline(text),
  public.r3_use_lifeline(int, int, text),
  public.r3_console_state(int)
  to authenticated;

commit;
