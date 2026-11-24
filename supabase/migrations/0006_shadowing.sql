-- SpeakCamp Phase 6 — Shadowing Videos, AI 1-Minute Clips, AI Quota Usage & Private `ai-audio` Bucket
-- Safe to run in Supabase SQL Editor or via `supabase db push`.
-- Note: Zero invented YouTube video IDs are seeded (GEMINI.md §6).

-- ============================================================================
-- 1. videos (global catalog when user_id is null; user-added videos own user_id)
-- ============================================================================
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  youtube_id text not null
    check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null
    check (char_length(trim(title)) between 1 and 200),
  channel text not null default ''
    check (char_length(channel) <= 120),
  thumbnail_url text not null default ''
    check (char_length(thumbnail_url) <= 500),
  duration_seconds integer not null default 0
    check (duration_seconds >= 0 and duration_seconds <= 14400),
  cefr_level text not null default 'B1'
    check (cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  category text not null default 'Daily life'
    check (char_length(trim(category)) between 1 and 60),
  accent text not null default 'US'
    check (accent in ('US', 'UK', 'AU', 'CA', 'IN', 'IE', 'Other')),
  transcript jsonb not null default '[]'::jsonb
    check (jsonb_typeof(transcript) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists videos_global_unique_youtube_idx
  on public.videos (youtube_id)
  where user_id is null;

create unique index if not exists videos_user_unique_youtube_idx
  on public.videos (user_id, youtube_id)
  where user_id is not null;

create index if not exists videos_cefr_category_created_idx
  on public.videos (cefr_level, category, created_at desc);

create index if not exists videos_user_id_idx
  on public.videos (user_id)
  where user_id is not null;

drop trigger if exists videos_set_updated_at on public.videos;
create trigger videos_set_updated_at
  before update on public.videos
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. ai_clips (user-generated 1-minute shadowing scripts + Gemini TTS audio)
-- ============================================================================
create table if not exists public.ai_clips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null
    check (char_length(trim(topic)) between 1 and 200),
  cefr_level text not null default 'B1'
    check (cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  accent text not null default 'US'
    check (accent in ('US', 'UK', 'AU', 'CA', 'IN', 'IE', 'Other')),
  voice text not null default 'Kore'
    check (char_length(trim(voice)) between 1 and 40),
  speed numeric(4, 2) not null default 1.00
    check (speed >= 0.5 and speed <= 1.5),
  script text not null
    check (char_length(trim(script)) between 10 and 4000),
  audio_path text not null
    check (char_length(trim(audio_path)) > 0),
  duration_seconds numeric(10, 2) not null default 0
    check (duration_seconds >= 0),
  word_timings jsonb not null default '[]'::jsonb
    check (jsonb_typeof(word_timings) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_clips_user_created_idx
  on public.ai_clips (user_id, created_at desc);

create index if not exists ai_clips_user_cefr_idx
  on public.ai_clips (user_id, cefr_level, created_at desc);

drop trigger if exists ai_clips_set_updated_at on public.ai_clips;
create trigger ai_clips_set_updated_at
  before update on public.ai_clips
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. ai_usage (per-user daily free quota enforcement in user's local_date)
-- ============================================================================
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  kind text not null
    check (kind in ('tts', 'deep_report')),
  count integer not null default 0
    check (count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, local_date, kind)
);

create index if not exists ai_usage_user_date_kind_idx
  on public.ai_usage (user_id, local_date desc, kind);

drop trigger if exists ai_usage_set_updated_at on public.ai_usage;
create trigger ai_usage_set_updated_at
  before update on public.ai_usage
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 4. Additive FKs + covering indexes on practice_sessions (video_id, ai_clip_id)
-- ============================================================================
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'practice_sessions_video_id_fkey'
      and conrelid = 'public.practice_sessions'::regclass
  ) then
    alter table public.practice_sessions
      add constraint practice_sessions_video_id_fkey
      foreign key (video_id)
      references public.videos (id)
      on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'practice_sessions_ai_clip_id_fkey'
      and conrelid = 'public.practice_sessions'::regclass
  ) then
    alter table public.practice_sessions
      add constraint practice_sessions_ai_clip_id_fkey
      foreign key (ai_clip_id)
      references public.ai_clips (id)
      on delete set null;
  end if;
end $$;

create index if not exists practice_sessions_video_id_idx
  on public.practice_sessions (video_id)
  where video_id is not null;

create index if not exists practice_sessions_ai_clip_id_idx
  on public.practice_sessions (ai_clip_id)
  where ai_clip_id is not null;

-- ============================================================================
-- 5. Row-Level Security (RLS) & Explicit Grants
-- ============================================================================
alter table public.videos enable row level security;
alter table public.ai_clips enable row level security;
alter table public.ai_usage enable row level security;

-- videos: global catalog readable by all authenticated; user-owned CRUD
drop policy if exists "videos_select_global_or_own" on public.videos;
create policy "videos_select_global_or_own"
  on public.videos
  for select
  to authenticated
  using (user_id is null or (select auth.uid()) = user_id);

drop policy if exists "videos_insert_own" on public.videos;
create policy "videos_insert_own"
  on public.videos
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "videos_update_own" on public.videos;
create policy "videos_update_own"
  on public.videos
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "videos_delete_own" on public.videos;
create policy "videos_delete_own"
  on public.videos
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ai_clips: strictly owner-scoped
drop policy if exists "ai_clips_select_own" on public.ai_clips;
create policy "ai_clips_select_own"
  on public.ai_clips
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "ai_clips_insert_own" on public.ai_clips;
create policy "ai_clips_insert_own"
  on public.ai_clips
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "ai_clips_update_own" on public.ai_clips;
create policy "ai_clips_update_own"
  on public.ai_clips
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "ai_clips_delete_own" on public.ai_clips;
create policy "ai_clips_delete_own"
  on public.ai_clips
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ai_usage: strictly owner-scoped
drop policy if exists "ai_usage_select_own" on public.ai_usage;
create policy "ai_usage_select_own"
  on public.ai_usage
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "ai_usage_insert_own" on public.ai_usage;
create policy "ai_usage_insert_own"
  on public.ai_usage
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "ai_usage_update_own" on public.ai_usage;
create policy "ai_usage_update_own"
  on public.ai_usage
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "ai_usage_delete_own" on public.ai_usage;
create policy "ai_usage_delete_own"
  on public.ai_usage
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.videos to authenticated;
grant all on table public.videos to service_role;

grant select, insert, update, delete on table public.ai_clips to authenticated;
grant all on table public.ai_clips to service_role;

grant select, insert, update, delete on table public.ai_usage to authenticated;
grant all on table public.ai_usage to service_role;

-- ============================================================================
-- 6. Private Storage Bucket `ai-audio` + owner-scoped RLS policies
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ai-audio',
  'ai-audio',
  false,
  26214400,
  array[
    'audio/wav',
    'audio/x-wav',
    'audio/mpeg',
    'audio/mp4',
    'audio/ogg',
    'audio/webm'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ai_audio_storage_select_own" on storage.objects;
create policy "ai_audio_storage_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'ai-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "ai_audio_storage_insert_own" on storage.objects;
create policy "ai_audio_storage_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'ai-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "ai_audio_storage_update_own" on storage.objects;
create policy "ai_audio_storage_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'ai-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'ai-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "ai_audio_storage_delete_own" on storage.objects;
create policy "ai_audio_storage_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'ai-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
