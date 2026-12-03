-- =============================================================================
-- M4 migration 001: Round 2 control and recovery
--
-- STATUS: approved by the M4 owner for M1 review. NOT APPLIED to any live
-- database. M1 and the supervisor must review and approve it before it is
-- added to supabase/schema.sql or run against the event project.
--
-- Apply after supabase/schema.sql (feature/database). Runs in one
-- transaction: either every change below is installed, or none is.
-- Re-runnable (create or replace / if not exists).
--
-- Contents (numbering matches the M4 proposal list):
--   1. r2_reset(p_confirm)                  full Round 2 reset, one atomic call
--   2. event_state.r2_themes_open           theme selection window
--      r2_set_theme_selection(p_open)       (r2_choose_theme and team_state
--                                           are replaced to read it)
--   3. r2_restart_theme_selection(ids)      unlock chosen themes, keep links
--   4. r2_start(p_minutes, p_restart)       open + deadline + shared timer,
--                                           refuses a duplicate start
--   5. r2_extend(p_minutes)                 exact deadline extension/shortening
--   6. r2_finalize()                        completeness check + freeze + top-N
--   7. r2_invalidate_score(judge, team, reason)
--
-- Not included (deferred, separate M1 review): assigned-judge-only scoring,
-- deferred/r2_assigned_scoring.proposal.sql.
--
-- Rules every function follows: admin only (except the replaced team
-- functions, which keep their callers); server clock (event_now()); refused
-- once Round 3 has started where results could change; recorded by M1's
-- existing audit triggers; never deletes or edits audit_log.
--
-- The M4 app detects this migration (a refused call to r2_extend(0) means it
-- is installed) and enables the matching controls automatically. Without it,
-- those controls show "Needs database migration 001" and change nothing.
-- =============================================================================

begin;

-- 1. Full Round 2 reset ---------------------------------------------------------
-- Resets Round 2 progress only: scores, assignments, entries (theme choices and
-- submissions), drop release times, Round 3 qualification (3 → 2) and the
-- Round 2 event_state fields. Keeps theme and drop content, teams and accounts,
-- Round 1 and Round 3 data, and audit_log (which records every deleted row).
create or replace function public.r2_reset(p_confirm text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  n_scores int;
  n_assignments int;
  n_entries int;
  n_drops int;
  n_demoted int;
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(p_confirm = 'RESET ROUND 2', 'Type RESET ROUND 2 to confirm');
  perform ensure(not exists (select 1 from r3_bids)
                 and not exists (select 1 from r3_challenges where status <> 'draft'),
                 'Round 3 has started, so Round 2 can no longer be reset');

  delete from r2_scores where true;            get diagnostics n_scores = row_count;
  delete from r2_assignments where true;       get diagnostics n_assignments = row_count;
  delete from r2_entries where true;           get diagnostics n_entries = row_count;
  update r2_drops set release_at = null
   where release_at is not null;               get diagnostics n_drops = row_count;
  update teams set round_reached = 2
   where round_reached >= 3;                   get diagnostics n_demoted = row_count;

  update event_state
     set r2_open     = false,
         r2_deadline = null,
         r2_frozen   = false,
         board       = case when board = 'r2' then null else board end,
         updated_at  = now()
   where id = 1;

  return jsonb_build_object(
    'scores', n_scores, 'assignments', n_assignments, 'entries', n_entries,
    'drops', n_drops, 'teams_demoted', n_demoted);
end;
$$;


-- 2. Theme selection window ---------------------------------------------------
-- Default true keeps today's behaviour: teams can choose while Round 2 is open.
alter table public.event_state
  add column if not exists r2_themes_open boolean not null default true;

create or replace function public.r2_set_theme_selection(p_open boolean)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(p_open is not null, 'Open must be true or false');
  update event_state set r2_themes_open = p_open, updated_at = now() where id = 1;
  return p_open;
end;
$$;

-- Same as schema.sql, plus the theme-selection check.
create or replace function public.r2_choose_theme(p_theme int)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_team int := my_team();
  v_ev   event_state%rowtype;
  v_rows int;
begin
  perform ensure(has_role('team'), 'Not allowed');
  select * into v_ev from event_state where id = 1;
  perform ensure(v_ev.r2_open, 'Round 2 is not open');
  perform ensure(v_ev.r2_themes_open, 'Theme selection is closed');
  perform ensure(not v_ev.r2_frozen, 'Round 2 is frozen');
  perform ensure(v_ev.r2_deadline is null or event_now() <= v_ev.r2_deadline, 'The Round 2 deadline has passed');
  perform ensure(exists (select 1 from teams where id = v_team and round_reached >= 2),
                 'Your team is not in Round 2');
  perform ensure(exists (select 1 from r2_themes where id = p_theme), 'Theme not found');

  insert into r2_entries (team_id, theme_id) values (v_team, p_theme)
  on conflict (team_id) do update
    set theme_id = excluded.theme_id, updated_at = now()
    where r2_entries.theme_id is null;
  get diagnostics v_rows = row_count;
  perform ensure(v_rows = 1, 'Theme already chosen');
  return p_theme;
end;
$$;

-- Same as schema.sql (including the Round 1 result block), plus
-- event.r2_themes_open; the theme list is sent only while selection is open.
create or replace function public.team_state()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_team teams%rowtype;
  v_ev   event_state%rowtype;
  v_now  timestamptz;
  v_q      boolean;
  v_result jsonb;
  v_board  jsonb;
begin
  perform ensure(has_role('team'), 'Not allowed');
  select * into v_team from teams where id = my_team();
  perform ensure(found, 'Team not found');
  select * into v_ev from event_state where id = 1;
  v_now := coalesce(v_ev.paused_at, now());
  v_q   := v_team.round_reached >= 2;
  -- Round 1 result and leaderboard (from M3's schema.sql version of team_state).
  select jsonb_build_object(
           'entered', r.score is not null,
           'score', r.score,
           'submitted_at', r.submitted_at,
           'rank', (select b.rank from _r1_board() b where b.team_id = r.team_id)
         )
    into v_result
    from r1_results r
   where r.team_id = v_team.id;
  if v_result is null then
    v_result := jsonb_build_object(
      'entered', false, 'score', null, 'submitted_at', null, 'rank', null);
  end if;

  if v_ev.board = 'r1' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'rank', b.rank, 'code', b.code, 'name', b.name,
             'score', b.score, 'submitted_at', b.submitted_at
           ) order by b.rank, b.code), '[]'::jsonb)
      into v_board
      from (select * from _r1_board() where score is not null order by rank, code limit 30) b;
  else
    v_board := null;
  end if;

  return jsonb_build_object(
    'server_now', now(),
    'team', jsonb_build_object(
      'id', v_team.id, 'code', v_team.code, 'name', v_team.name,
      'round_reached', v_team.round_reached),
    'event', jsonb_build_object(
      'round', v_ev.round, 'paused_at', v_ev.paused_at,
      'r2_open', v_ev.r2_open, 'r2_deadline', v_ev.r2_deadline, 'r2_frozen', v_ev.r2_frozen,
      'r2_themes_open', v_ev.r2_themes_open),
    'timer', jsonb_build_object(
      'label', v_ev.timer_label, 'ends_at', v_ev.timer_ends_at, 'paused_at', v_ev.paused_at),
    'r1', jsonb_build_object(
      'result', v_result,
      'leaderboard', v_board),
    'r2', jsonb_build_object(
      'qualified', v_q,
      'themes', case when v_q and v_ev.r2_open and v_ev.r2_themes_open then coalesce(
          (select jsonb_agg(jsonb_build_object('id', th.id, 'title', th.title,
                                               'description', th.description) order by th.id)
             from r2_themes th), '[]'::jsonb)
        else '[]'::jsonb end,
      'drops', case when v_q then coalesce(
          (select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body,
                                               'asset_url', d.asset_url, 'release_at', d.release_at)
                            order by d.release_at desc, d.id desc)
             from r2_drops d where d.release_at <= v_now), '[]'::jsonb)
        else '[]'::jsonb end,
      'drops_total', (select count(*) from r2_drops),
      'entry', (select jsonb_build_object('theme_id', e.theme_id, 'theme_title', th.title,
                                          'url', e.url, 'note', e.note,
                                          'submitted_at', e.submitted_at)
                  from r2_entries e left join r2_themes th on th.id = e.theme_id
                 where e.team_id = v_team.id)
    )
  );
end;
$$;


-- 3. Restart theme selection --------------------------------------------------
-- Unlocks the chosen theme for the listed teams (null = every team that has
-- chosen one) and reopens selection. Links, notes and submission times are
-- kept. Each team's previous theme stays in audit_log. Returns the number of
-- teams unlocked.
create or replace function public.r2_restart_theme_selection(p_team_ids int[] default null)
returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_rows int;
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(not is_frozen(2), 'Round 2 is frozen. Reopen judging first.');
  update r2_entries
     set theme_id = null, updated_at = now()
   where theme_id is not null
     and (p_team_ids is null or team_id = any (p_team_ids));
  get diagnostics v_rows = row_count;
  update event_state set r2_themes_open = true, updated_at = now() where id = 1;
  return v_rows;
end;
$$;


-- 4. Start or restart the round -------------------------------------------------
-- Opens Round 2 with a deadline p_minutes from now (event clock) and points
-- the shared timer at the same moment, in one step. Refuses while Round 2 is
-- already running unless p_restart is true, so a double click cannot reset
-- the countdown.
create or replace function public.r2_start(p_minutes int, p_restart boolean default false)
returns timestamptz
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_ev event_state%rowtype;
  v_deadline timestamptz;
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(p_minutes between 1 and 600, 'Minutes must be between 1 and 600');
  select * into v_ev from event_state where id = 1 for update;
  perform ensure(not v_ev.r2_frozen, 'Round 2 is frozen. Reopen judging first.');
  perform ensure(coalesce(p_restart, false)
                 or not (v_ev.r2_open and (v_ev.r2_deadline is null or v_ev.r2_deadline > event_now())),
                 'Round 2 is already running');
  v_deadline := event_now() + make_interval(mins => p_minutes);
  update event_state
     set round = 2, r2_open = true, r2_deadline = v_deadline,
         timer_label = 'Round 2', timer_ends_at = v_deadline, updated_at = now()
   where id = 1;
  return v_deadline;
end;
$$;


-- 5. Extend or shorten the time ------------------------------------------------
-- Moves the deadline by p_minutes (negative shortens). If the deadline has
-- already passed, an extension counts from now. The shared timer moves with
-- it when it was showing the Round 2 deadline. Returns the new deadline.
create or replace function public.r2_extend(p_minutes int)
returns timestamptz
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_ev event_state%rowtype;
  v_new timestamptz;
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(p_minutes is not null and p_minutes <> 0 and p_minutes between -120 and 240,
                 'Minutes must be between -120 and 240, and not 0');
  select * into v_ev from event_state where id = 1 for update;
  perform ensure(v_ev.r2_open, 'Round 2 is not open');
  perform ensure(not v_ev.r2_frozen, 'Round 2 is frozen. Reopen judging first.');
  perform ensure(v_ev.r2_deadline is not null, 'Round 2 has no deadline to move');
  v_new := case when p_minutes > 0 then greatest(v_ev.r2_deadline, event_now()) else v_ev.r2_deadline end
           + make_interval(mins => p_minutes);
  perform ensure(v_new > event_now(), 'That would put the deadline in the past');
  update event_state
     set r2_deadline   = v_new,
         timer_ends_at = case when timer_ends_at = v_ev.r2_deadline then v_new else timer_ends_at end,
         updated_at    = now()
   where id = 1;
  return v_new;
end;
$$;


-- 6. Finalize -------------------------------------------------------------------
-- Refuses unless every Round 2 team with a submission has at least one score.
-- Then freezes Round 2 scoring and qualifies positions 1..r2_qualify_n in the
-- leaderboard order (rank, then team code), like set_qualified(3, ids).
-- Refused once Round 3 has started.
create or replace function public.r2_finalize()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_missing text;
  v_n int;
  v_ids int[];
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(not exists (select 1 from r3_bids)
                 and not exists (select 1 from r3_challenges where status <> 'draft'),
                 'Round 3 has started, so Round 2 results can no longer change');
  select string_agg(t.code, ', ' order by t.code) into v_missing
    from r2_entries e join teams t on t.id = e.team_id
   where e.submitted_at is not null and t.round_reached >= 2
     and not exists (select 1 from r2_scores s where s.team_id = e.team_id);
  perform ensure(v_missing is null, format('Judging is not complete. Waiting on: %s', v_missing));

  select r2_qualify_n into v_n from event_state where id = 1;
  select coalesce(array_agg(b.team_id order by b.rank, b.code), '{}') into v_ids
    from (select * from _r2_board() where avg_total is not null order by rank, code limit v_n) b;

  update event_state set r2_frozen = true, updated_at = now() where id = 1;
  perform set_qualified(3, v_ids);
  return jsonb_build_object('qualified', cardinality(v_ids), 'team_ids', to_jsonb(v_ids));
end;
$$;


-- 7. Invalidate one score sheet -------------------------------------------------
-- Removes one judge's sheet for one team, with a reason. The delete is logged
-- by the audit trigger (full old row), and a second audit row records who
-- invalidated it and why. Not while frozen: reopen judging first.
create or replace function public.r2_invalidate_score(p_judge uuid, p_team int, p_reason text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_old r2_scores%rowtype;
begin
  perform ensure(has_role('admin'), 'Not allowed');
  perform ensure(length(trim(coalesce(p_reason, ''))) between 3 and 500, 'Give a reason (3–500 characters)');
  perform ensure(not is_frozen(2), 'Round 2 is frozen. Reopen judging first.');
  delete from r2_scores where judge_id = p_judge and team_id = p_team returning * into v_old;
  perform ensure(v_old.team_id is not null, 'Score not found');
  insert into audit_log (actor, actor_role, table_name, op, old_data, new_data)
  values (auth.uid(), my_role(), 'r2_scores', 'INVALIDATE', to_jsonb(v_old),
          jsonb_build_object('reason', trim(p_reason)));
  return true;
end;
$$;


-- Grants ------------------------------------------------------------------------
revoke all on function public.r2_reset(text)                         from public, anon;
revoke all on function public.r2_set_theme_selection(boolean)       from public, anon;
revoke all on function public.r2_restart_theme_selection(int[])      from public, anon;
revoke all on function public.r2_start(int, boolean)                 from public, anon;
revoke all on function public.r2_extend(int)                         from public, anon;
revoke all on function public.r2_finalize()                          from public, anon;
revoke all on function public.r2_invalidate_score(uuid, int, text)   from public, anon;
grant execute on function public.r2_reset(text),
                          public.r2_set_theme_selection(boolean),
                          public.r2_restart_theme_selection(int[]),
                          public.r2_start(int, boolean),
                          public.r2_extend(int),
                          public.r2_finalize(),
                          public.r2_invalidate_score(uuid, int, text)
  to authenticated;

commit;
