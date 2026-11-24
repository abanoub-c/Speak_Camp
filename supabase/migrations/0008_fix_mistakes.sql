-- SpeakCamp Phase 9 — Fix Your Mistakes (mistakes, mistake_occurrences, drill_attempts)
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. mistakes (grouped recurring speaking habits/errors per user)
-- ============================================================================
create table if not exists public.mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null
    check (type in ('grammar', 'pronunciation', 'filler', 'pause', 'structure', 'vocabulary')),
  key text not null
    check (char_length(trim(key)) between 2 and 120),
  title text not null
    check (char_length(trim(title)) between 1 and 140),
  explanation text not null default ''
    check (char_length(explanation) <= 2000),
  examples jsonb not null default '[]'::jsonb
    check (jsonb_typeof(examples) = 'array'),
  drill_pack jsonb
    check (drill_pack is null or jsonb_typeof(drill_pack) = 'object'),
  occurrences integer not null default 1
    check (occurrences >= 0),
  last_seen_at timestamptz not null default now(),
  status text not null default 'open'
    check (status in ('open', 'practicing', 'mastered')),
  consecutive_drill_passes integer not null default 0
    check (consecutive_drill_passes >= 0),
  clean_sessions_since_practice integer not null default 0
    check (clean_sessions_since_practice >= 0),
  last_practiced_at timestamptz,
  mastered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

create index if not exists mistakes_user_status_last_seen_idx
  on public.mistakes (user_id, status, last_seen_at desc);

create index if not exists mistakes_user_type_idx
  on public.mistakes (user_id, type);

drop trigger if exists mistakes_set_updated_at on public.mistakes;
create trigger mistakes_set_updated_at
  before update on public.mistakes
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. mistake_occurrences (real examples spotted in the user's recordings)
-- ============================================================================
create table if not exists public.mistake_occurrences (
  id uuid primary key default gen_random_uuid(),
  mistake_id uuid not null references public.mistakes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  recording_id uuid references public.recordings (id) on delete set null,
  original text not null default ''
    check (char_length(original) <= 1000),
  correction text not null default ''
    check (char_length(correction) <= 1000),
  context text not null default ''
    check (char_length(context) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists mistake_occurrences_mistake_created_idx
  on public.mistake_occurrences (mistake_id, created_at desc);

create index if not exists mistake_occurrences_recording_idx
  on public.mistake_occurrences (recording_id)
  where recording_id is not null;

create index if not exists mistake_occurrences_user_created_idx
  on public.mistake_occurrences (user_id, created_at desc);

-- ============================================================================
-- 3. drill_attempts (spoken drill evaluations per targeted mistake)
-- ============================================================================
create table if not exists public.drill_attempts (
  id uuid primary key default gen_random_uuid(),
  mistake_id uuid not null references public.mistakes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  item_kind text not null default 'say_sentence'
    check (item_kind in ('say_sentence', 'transform', 'mini_talk')),
  item_prompt text not null
    check (char_length(trim(item_prompt)) between 1 and 1500),
  target_answer text not null default ''
    check (char_length(target_answer) <= 1000),
  audio_path text,
  transcript text not null default ''
    check (char_length(transcript) <= 4000),
  passed boolean not null default false,
  score smallint
    check (score is null or score between 0 and 100),
  feedback text not null default ''
    check (char_length(feedback) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists drill_attempts_mistake_created_idx
  on public.drill_attempts (mistake_id, created_at desc);

create index if not exists drill_attempts_user_created_idx
  on public.drill_attempts (user_id, created_at desc);

-- ============================================================================
-- 4. Row-Level Security (RLS)
-- ============================================================================
alter table public.mistakes enable row level security;
alter table public.mistake_occurrences enable row level security;
alter table public.drill_attempts enable row level security;

-- mistakes
drop policy if exists "mistakes_select_own" on public.mistakes;
create policy "mistakes_select_own"
  on public.mistakes
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "mistakes_insert_own" on public.mistakes;
create policy "mistakes_insert_own"
  on public.mistakes
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "mistakes_update_own" on public.mistakes;
create policy "mistakes_update_own"
  on public.mistakes
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "mistakes_delete_own" on public.mistakes;
create policy "mistakes_delete_own"
  on public.mistakes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- mistake_occurrences
drop policy if exists "mistake_occurrences_select_own" on public.mistake_occurrences;
create policy "mistake_occurrences_select_own"
  on public.mistake_occurrences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "mistake_occurrences_insert_own" on public.mistake_occurrences;
create policy "mistake_occurrences_insert_own"
  on public.mistake_occurrences
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.mistakes m
      where m.id = mistake_id
        and m.user_id = (select auth.uid())
    )
    and (
      recording_id is null
      or exists (
        select 1
        from public.recordings r
        where r.id = recording_id
          and r.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "mistake_occurrences_update_own" on public.mistake_occurrences;
create policy "mistake_occurrences_update_own"
  on public.mistake_occurrences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.mistakes m
      where m.id = mistake_id
        and m.user_id = (select auth.uid())
    )
    and (
      recording_id is null
      or exists (
        select 1
        from public.recordings r
        where r.id = recording_id
          and r.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "mistake_occurrences_delete_own" on public.mistake_occurrences;
create policy "mistake_occurrences_delete_own"
  on public.mistake_occurrences
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- drill_attempts
drop policy if exists "drill_attempts_select_own" on public.drill_attempts;
create policy "drill_attempts_select_own"
  on public.drill_attempts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "drill_attempts_insert_own" on public.drill_attempts;
create policy "drill_attempts_insert_own"
  on public.drill_attempts
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.mistakes m
      where m.id = mistake_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "drill_attempts_update_own" on public.drill_attempts;
create policy "drill_attempts_update_own"
  on public.drill_attempts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.mistakes m
      where m.id = mistake_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "drill_attempts_delete_own" on public.drill_attempts;
create policy "drill_attempts_delete_own"
  on public.drill_attempts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Explicit table grants
-- ============================================================================
grant select, insert, update, delete on table public.mistakes to authenticated;
grant all on table public.mistakes to service_role;

grant select, insert, update, delete on table public.mistake_occurrences to authenticated;
grant all on table public.mistake_occurrences to service_role;

grant select, insert, update, delete on table public.drill_attempts to authenticated;
grant all on table public.drill_attempts to service_role;
