begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  dialect_pref text not null default 'jerusalem',
  daily_goal_minutes int not null default 15 check (daily_goal_minutes between 5 and 180),
  current_streak int not null default 0 check (current_streak >= 0),
  longest_streak int not null default 0 check (longest_streak >= 0),
  last_active_date date,
  preferences_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.unit_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id text not null,
  watched_video boolean not null default false,
  watched_at timestamptz,
  quiz_best_score int not null default 0 check (quiz_best_score between 0 and 100),
  quiz_attempts int not null default 0 check (quiz_attempts >= 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, unit_id)
);

create table if not exists public.flashcard_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  ease_factor real not null default 2.5 check (ease_factor >= 1.3 and ease_factor <= 3.0),
  interval_days int not null default 0 check (interval_days >= 0),
  repetitions int not null default 0 check (repetitions >= 0),
  due_at timestamptz not null default now(),
  lapses int not null default 0 check (lapses >= 0),
  attempts int not null default 0 check (attempts >= 0),
  last_rating int check (last_rating between 0 and 3),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.daily_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_date date not null,
  items_practiced int not null default 0 check (items_practiced >= 0),
  quizzes_completed int not null default 0 check (quizzes_completed >= 0),
  minutes_spent int not null default 0 check (minutes_spent >= 0),
  quiz_points int not null default 0 check (quiz_points >= 0),
  quiz_best int not null default 0 check (quiz_best between 0 and 100),
  units_watched int not null default 0 check (units_watched >= 0),
  primary key (user_id, activity_date)
);

create index if not exists flashcards_due on public.flashcard_progress (user_id, due_at);
create index if not exists activity_recent on public.daily_activity (user_id, activity_date desc);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon;
revoke all on public.profiles from public, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
drop policy if exists own_select on public.profiles;
create policy own_select on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
drop policy if exists own_insert on public.profiles;
create policy own_insert on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
drop policy if exists own_update on public.profiles;
create policy own_update on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
drop policy if exists own_delete on public.profiles;
create policy own_delete on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

alter table public.unit_progress enable row level security;
revoke all on public.unit_progress from anon;
revoke all on public.unit_progress from public, authenticated;
grant select, insert, update, delete on public.unit_progress to authenticated;
drop policy if exists own_select on public.unit_progress;
create policy own_select on public.unit_progress for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists own_insert on public.unit_progress;
create policy own_insert on public.unit_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists own_update on public.unit_progress;
create policy own_update on public.unit_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists own_delete on public.unit_progress;
create policy own_delete on public.unit_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.flashcard_progress enable row level security;
revoke all on public.flashcard_progress from anon;
revoke all on public.flashcard_progress from public, authenticated;
grant select, insert, update, delete on public.flashcard_progress to authenticated;
drop policy if exists own_select on public.flashcard_progress;
create policy own_select on public.flashcard_progress for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists own_insert on public.flashcard_progress;
create policy own_insert on public.flashcard_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists own_update on public.flashcard_progress;
create policy own_update on public.flashcard_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists own_delete on public.flashcard_progress;
create policy own_delete on public.flashcard_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.daily_activity enable row level security;
revoke all on public.daily_activity from anon;
revoke all on public.daily_activity from public, authenticated;
grant select, insert, update, delete on public.daily_activity to authenticated;
drop policy if exists own_select on public.daily_activity;
create policy own_select on public.daily_activity for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists own_insert on public.daily_activity;
create policy own_insert on public.daily_activity for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists own_update on public.daily_activity;
create policy own_update on public.daily_activity for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists own_delete on public.daily_activity;
create policy own_delete on public.daily_activity for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Merge again under the row lock if two devices wrote after the same read.
-- Client event times are distinct from server receipt times.
create or replace function public.set_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_table_name = 'flashcard_progress' then
    if (coalesce(new.reviewed_at, new.updated_at), new.attempts)
       < (coalesce(old.reviewed_at, old.updated_at), old.attempts) then
      new.ease_factor := old.ease_factor;
      new.interval_days := old.interval_days;
      new.repetitions := old.repetitions;
      new.due_at := old.due_at;
      new.last_rating := old.last_rating;
      new.reviewed_at := coalesce(old.reviewed_at, old.updated_at);
    end if;
    new.attempts := greatest(old.attempts, new.attempts);
    new.lapses := greatest(old.lapses, new.lapses);
  elsif tg_table_name = 'unit_progress' then
    if new.watched_at is null or new.watched_at = old.watched_at then
      new.watched_video := old.watched_video or new.watched_video;
      new.watched_at := old.watched_at;
    elsif new.watched_at < old.watched_at then
      new.watched_video := old.watched_video;
      new.watched_at := old.watched_at;
    end if;
    new.quiz_attempts := greatest(old.quiz_attempts, new.quiz_attempts);
    new.quiz_best_score := greatest(old.quiz_best_score, new.quiz_best_score);
    new.completed := new.watched_video and new.quiz_attempts > 0;
  elsif tg_table_name = 'profiles' then
    if old.preferences_at > coalesce(new.preferences_at, '-infinity'::timestamptz) then
      new.display_name := old.display_name;
      new.daily_goal_minutes := old.daily_goal_minutes;
      new.preferences_at := old.preferences_at;
    end if;
    new.longest_streak := greatest(old.longest_streak, new.longest_streak);
  elsif tg_table_name = 'daily_activity' then
    new.items_practiced := greatest(old.items_practiced, new.items_practiced);
    new.quizzes_completed := greatest(old.quizzes_completed, new.quizzes_completed);
    new.minutes_spent := greatest(old.minutes_spent, new.minutes_spent);
    new.quiz_points := greatest(old.quiz_points, new.quiz_points);
    new.quiz_best := greatest(old.quiz_best, new.quiz_best);
    new.units_watched := greatest(old.units_watched, new.units_watched);
    return new;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
drop trigger if exists touch_profile on public.profiles;
create trigger touch_profile before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists touch_unit on public.unit_progress;
create trigger touch_unit before update on public.unit_progress for each row execute function public.set_updated_at();
drop trigger if exists touch_card on public.flashcard_progress;
create trigger touch_card before update on public.flashcard_progress for each row execute function public.set_updated_at();
drop trigger if exists merge_activity on public.daily_activity;
create trigger merge_activity before update on public.daily_activity for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name'), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
commit;
