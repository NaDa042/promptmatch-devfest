-- PromptMatch DevFest 2026
-- Run in Supabase SQL Editor. Uses anonymous auth; no service-role key in browser.
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host_user_id uuid not null,
  status text not null default 'waiting' check (status in ('waiting','playing','results')),
  round_number integer not null default 0,
  round_duration integer not null default 90 check (round_duration in (60,90,120)),
  round_started_at timestamptz,
  round_deadline timestamptz,
  challenge_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null,
  name text not null check (char_length(name) between 1 and 24),
  slot integer not null check (slot in (1,2)),
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique(room_id,user_id),
  unique(room_id,slot)
);

create table if not exists public.challenges (
  id text primary key,
  title text not null,
  image_url text not null,
  difficulty text
);

create table if not exists public.challenge_judging (
  challenge_id text primary key references public.challenges(id) on delete cascade,
  reference_description text not null,
  weak_description text not null,
  strong_description text not null,
  features jsonb not null default '[]'::jsonb
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round_number integer not null,
  player_id uuid not null references public.room_players(id) on delete cascade,
  prompt text not null check (char_length(prompt) between 1 and 500),
  submitted_at timestamptz not null default now(),
  unique(room_id,round_number,player_id)
);

create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round_number integer not null,
  player_id uuid not null references public.room_players(id) on delete cascade,
  clip_score numeric check (clip_score between 0 and 100),
  detail_score numeric check (detail_score between 0 and 100),
  final_score numeric not null check (final_score between 0 and 100),
  breakdown jsonb,
  manual_adjustment numeric not null default 0,
  manual_reason text,
  scored_by uuid not null,
  created_at timestamptz not null default now(),
  unique(room_id,round_number,player_id)
);

create table if not exists public.manual_score_audit (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round_number integer not null,
  player_id uuid not null references public.room_players(id) on delete cascade,
  previous_score numeric,
  new_score numeric not null,
  reason text not null,
  adjusted_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.match_history (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round_number integer not null,
  player1_name text not null,
  player2_name text not null,
  player1_score numeric not null,
  player2_score numeric not null,
  winner_name text,
  created_at timestamptz not null default now(),
  unique(room_id,round_number)
);

create index if not exists submissions_room_round_idx on public.submissions(room_id,round_number);
create index if not exists scores_room_round_idx on public.scores(room_id,round_number);

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_judging enable row level security;
alter table public.submissions enable row level security;
alter table public.scores enable row level security;
alter table public.manual_score_audit enable row level security;
alter table public.match_history enable row level security;

-- Membership checks. A user can only see rooms they have joined.
create or replace function public.is_room_member(p_room uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from room_players where room_id=p_room and user_id=auth.uid()) $$;
create or replace function public.is_room_host(p_room uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from room_players where room_id=p_room and user_id=auth.uid() and is_host) $$;

drop policy if exists room_member_read on public.rooms;
create policy room_member_read on public.rooms for select using (public.is_room_member(id));
drop policy if exists player_member_read on public.room_players;
create policy player_member_read on public.room_players for select using (public.is_room_member(room_id));
drop policy if exists challenge_read on public.challenges;
create policy challenge_read on public.challenges for select to authenticated using (true);
drop policy if exists judging_host_read on public.challenge_judging;
create policy judging_host_read on public.challenge_judging for select to authenticated using (
  exists(select 1 from rooms r where r.challenge_id=challenge_judging.challenge_id and public.is_room_host(r.id))
);
create or replace function public.is_round_complete_or_revealed(p_room uuid,p_round integer)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists(select 1 from rooms r where r.id=p_room and r.status='results')
    or (select count(*) from submissions s where s.room_id=p_room and s.round_number=p_round)>=2
$$;
drop policy if exists submissions_member_read on public.submissions;
create policy submissions_member_read on public.submissions for select using (
  public.is_room_member(room_id) and (
    public.is_round_complete_or_revealed(room_id,round_number)
    or player_id in (select id from room_players where room_id=submissions.room_id and user_id=auth.uid())
  )
);
drop policy if exists scores_member_read on public.scores;
create policy scores_member_read on public.scores for select using (public.is_room_member(room_id));
drop policy if exists audit_host_read on public.manual_score_audit;
create policy audit_host_read on public.manual_score_audit for select using (public.is_room_host(room_id));
drop policy if exists history_read on public.match_history;
create policy history_read on public.match_history for select to authenticated using (true);

-- Writes are performed through narrowly scoped security-definer RPCs.
revoke all on public.rooms, public.room_players, public.submissions, public.scores, public.manual_score_audit, public.match_history from anon, authenticated;
grant select on public.rooms, public.room_players, public.challenges, public.challenge_judging, public.submissions, public.scores, public.manual_score_audit, public.match_history to authenticated;

create or replace function public.create_promptmatch_room(p_player_name text,p_duration integer default 90)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_room rooms; v_code text; v_try int:=0;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if length(trim(p_player_name)) not between 1 and 24 then raise exception 'Player name must be 1–24 characters'; end if;
 if p_duration not in (60,90,120) then raise exception 'Invalid round duration'; end if;
 loop
   v_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
   begin
     insert into rooms(code,host_user_id,round_duration) values(v_code,auth.uid(),p_duration) returning * into v_room;
     exit;
   exception when unique_violation then v_try:=v_try+1; if v_try>10 then raise; end if;
   end;
 end loop;
 insert into room_players(room_id,user_id,name,slot,is_host) values(v_room.id,auth.uid(),trim(p_player_name),1,true);
 return jsonb_build_object('room_id',v_room.id,'room_code',v_room.code);
end $$;

create or replace function public.join_promptmatch_room(p_room_code text,p_player_name text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_room rooms; v_count int;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if length(trim(p_player_name)) not between 1 and 24 then raise exception 'Player name must be 1–24 characters'; end if;
 select * into v_room from rooms where code=upper(trim(p_room_code)) for update;
 if not found then raise exception 'Room not found. Check the six-character code.'; end if;
 if v_room.status<>'waiting' then raise exception 'This room is already in a match. Ask the host to open a new duel.'; end if;
 if exists(select 1 from room_players where room_id=v_room.id and user_id=auth.uid()) then
   return jsonb_build_object('room_id',v_room.id);
 end if;
 select count(*) into v_count from room_players where room_id=v_room.id;
 if v_count>=2 then raise exception 'Room is full. Only two players can join a duel.'; end if;
 insert into room_players(room_id,user_id,name,slot,is_host)
 values(v_room.id,auth.uid(),trim(p_player_name),2,false);
 return jsonb_build_object('room_id',v_room.id);
end $$;

create or replace function public.start_promptmatch_round(p_room_id uuid,p_challenge_id text,p_duration integer)
returns void language plpgsql security definer set search_path=public
as $$
declare v_room rooms;
begin
 select * into v_room from rooms where id=p_room_id for update;
 if not found or not public.is_room_host(p_room_id) then raise exception 'Only the room host can start a round'; end if;
 if (select count(*) from room_players where room_id=p_room_id)<>2 then raise exception 'Both players must join first'; end if;
 if v_room.status='playing' then raise exception 'The previous round is still active'; end if;
 if not exists(select 1 from challenges where id=p_challenge_id) then raise exception 'Challenge not found'; end if;
 if p_duration not in (60,90,120) then raise exception 'Invalid timer'; end if;
 update rooms set status='playing',round_number=round_number+1,round_duration=p_duration,
   challenge_id=p_challenge_id,round_started_at=clock_timestamp(),
   round_deadline=clock_timestamp()+make_interval(secs=>p_duration),updated_at=now()
 where id=p_room_id;
end $$;

create or replace function public.submit_promptmatch_prompt(p_room_id uuid,p_round_number integer,p_prompt text)
returns void language plpgsql security definer set search_path=public
as $$
declare v_room rooms; v_player room_players;
begin
 select * into v_room from rooms where id=p_room_id for update;
 select * into v_player from room_players where room_id=p_room_id and user_id=auth.uid();
 if not found then raise exception 'You are not a player in this room'; end if;
 if v_room.status<>'playing' or v_room.round_number<>p_round_number then raise exception 'This round is not accepting submissions'; end if;
 if clock_timestamp()>v_room.round_deadline then raise exception 'Time is up'; end if;
 if length(trim(p_prompt)) not between 1 and 500 then raise exception 'Prompt must be 1–500 characters'; end if;
 insert into submissions(room_id,round_number,player_id,prompt)
 values(p_room_id,p_round_number,v_player.id,trim(p_prompt));
 -- Reveal immediately once both players have locked their prompts.
 if (select count(*) from submissions where room_id=p_room_id and round_number=p_round_number)=2 then
   update rooms set status='results',updated_at=now() where id=p_room_id;
 end if;
end $$;

create or replace function public.finish_promptmatch_round(p_room_id uuid,p_round_number integer)
returns void language plpgsql security definer set search_path=public
as $$
begin
 if not public.is_room_host(p_room_id) then raise exception 'Only the host can reveal the round'; end if;
 update rooms set status='results',updated_at=now()
 where id=p_room_id and round_number=p_round_number and status='playing'
 and ((select count(*) from submissions where room_id=p_room_id and round_number=p_round_number)=2 or clock_timestamp()>=round_deadline);
 if not found then raise exception 'Both players must submit, or the timer must expire'; end if;
end $$;

create or replace function public.save_promptmatch_score(
 p_room_id uuid,p_round_number integer,p_player_id uuid,p_clip_score numeric,
 p_detail_score numeric,p_final_score numeric,p_breakdown jsonb
) returns void language plpgsql security definer set search_path=public
as $$
begin
 if not public.is_room_host(p_room_id) then raise exception 'Only host can save scores'; end if;
 if not exists(select 1 from rooms where id=p_room_id and status='results' and round_number=p_round_number) then raise exception 'Round is not revealed'; end if;
 if not exists(select 1 from submissions where room_id=p_room_id and round_number=p_round_number and player_id=p_player_id) then raise exception 'No submission found for this player'; end if;
 insert into scores(room_id,round_number,player_id,clip_score,detail_score,final_score,breakdown,scored_by)
 values(p_room_id,p_round_number,p_player_id,p_clip_score,p_detail_score,p_final_score,p_breakdown,auth.uid())
 on conflict(room_id,round_number,player_id) do update set clip_score=excluded.clip_score,detail_score=excluded.detail_score,
 final_score=excluded.final_score,breakdown=excluded.breakdown,scored_by=excluded.scored_by;
end $$;

create or replace function public.manual_promptmatch_score(
 p_room_id uuid,p_round_number integer,p_player_id uuid,p_final_score numeric,p_reason text
) returns void language plpgsql security definer set search_path=public
as $$
declare v_old numeric;
begin
 if not public.is_room_host(p_room_id) then raise exception 'Only host can adjust scores'; end if;
 if p_final_score not between 0 and 100 or length(trim(p_reason))<3 then raise exception 'Enter a score from 0–100 and a reason'; end if;
 select final_score into v_old from scores where room_id=p_room_id and round_number=p_round_number and player_id=p_player_id;
 insert into manual_score_audit(room_id,round_number,player_id,previous_score,new_score,reason,adjusted_by)
 values(p_room_id,p_round_number,p_player_id,v_old,p_final_score,trim(p_reason),auth.uid());
 insert into scores(room_id,round_number,player_id,final_score,manual_adjustment,manual_reason,scored_by)
 values(p_room_id,p_round_number,p_player_id,p_final_score,coalesce(p_final_score-v_old,0),trim(p_reason),auth.uid())
 on conflict(room_id,round_number,player_id) do update set final_score=excluded.final_score,
 manual_adjustment=excluded.manual_adjustment,manual_reason=excluded.manual_reason,scored_by=excluded.scored_by;
end $$;

create or replace function public.reset_promptmatch_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
 if not public.is_room_host(p_room_id) then raise exception 'Only host can reset this room'; end if;
 -- Retain player 1 (host), remove opponent and return to lobby; match history remains.
 delete from room_players where room_id=p_room_id and slot=2;
 update rooms set status='waiting',round_number=0,round_started_at=null,round_deadline=null,challenge_id=null,updated_at=now()
 where id=p_room_id;
end $$;

-- Aggregate booth leaderboard from completed matches; names are event display names, not accounts.
create or replace view public.leaderboard as
with played as (
 select player1_name as player_name,player1_score as score,
   case when winner_name=player1_name then 1 else 0 end as won,
   case when winner_name is not null and winner_name<>player1_name then 1 else 0 end as lost
 from match_history
 union all
 select player2_name,player2_score,
   case when winner_name=player2_name then 1 else 0 end,
   case when winner_name is not null and winner_name<>player2_name then 1 else 0 end
 from match_history
)
select player_name,count(*)::int games_played,sum(won)::int wins,sum(lost)::int losses,
 round(sum(score),1) total_points,round(avg(score),1) average_score
from played group by player_name;
grant select on public.leaderboard to authenticated;

-- Finalize and record one duel once both scores exist.
create or replace function public.record_promptmatch_result(p_room_id uuid,p_round_number integer)
returns void language plpgsql security definer set search_path=public
as $$
declare a record; b record; w text;
begin
 if not public.is_room_host(p_room_id) then raise exception 'Only host can record result'; end if;
 select rp.name,s.final_score into a from scores s join room_players rp on rp.id=s.player_id where s.room_id=p_room_id and s.round_number=p_round_number order by rp.slot limit 1;
 select rp.name,s.final_score into b from scores s join room_players rp on rp.id=s.player_id where s.room_id=p_room_id and s.round_number=p_round_number order by rp.slot offset 1 limit 1;
 if a.name is null or b.name is null then raise exception 'Both player scores are required'; end if;
 if a.final_score>b.final_score then w:=a.name; elsif b.final_score>a.final_score then w:=b.name; else w:=null; end if;
 insert into match_history(room_id,round_number,player1_name,player2_name,player1_score,player2_score,winner_name)
 values(p_room_id,p_round_number,a.name,b.name,a.final_score,b.final_score,w)
 on conflict(room_id,round_number) do update set player1_score=excluded.player1_score,player2_score=excluded.player2_score,winner_name=excluded.winner_name;
end $$;

grant execute on function public.create_promptmatch_room(text,integer) to authenticated;
grant execute on function public.join_promptmatch_room(text,text) to authenticated;
grant execute on function public.start_promptmatch_round(uuid,text,integer) to authenticated;
grant execute on function public.submit_promptmatch_prompt(uuid,integer,text) to authenticated;
grant execute on function public.finish_promptmatch_round(uuid,integer) to authenticated;
grant execute on function public.save_promptmatch_score(uuid,integer,uuid,numeric,numeric,numeric,jsonb) to authenticated;
grant execute on function public.manual_promptmatch_score(uuid,integer,uuid,numeric,text) to authenticated;
grant execute on function public.reset_promptmatch_room(uuid) to authenticated;
grant execute on function public.record_promptmatch_result(uuid,integer) to authenticated;

-- Realtime publication (safe to run once; ignore duplicate membership errors).
do $$ begin alter publication supabase_realtime add table public.rooms; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_players; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.submissions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.scores; exception when duplicate_object then null; end $$;
