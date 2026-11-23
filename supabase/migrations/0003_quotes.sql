-- SpeakCamp Phase 3 — Daily Motivational Quotes & Seed
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. quotes (global read-only catalog for authenticated users)
-- ============================================================================
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  text text not null unique
    check (char_length(trim(text)) between 5 and 300),
  author text not null default 'SpeakCamp'
    check (char_length(trim(author)) between 1 and 80),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 2. Row-Level Security (RLS) & Grants
-- ============================================================================
alter table public.quotes enable row level security;

create policy "quotes_select_authenticated"
  on public.quotes
  for select
  to authenticated
  using (true);

grant select on table public.quotes to authenticated;
grant all on table public.quotes to service_role;

-- ============================================================================
-- 3. Seed speaking & fluency quotes
-- ============================================================================
insert into public.quotes (text, author)
values
  ('The more you speak, the less you fear speaking. Every word you say today is a step up the mountain.', 'SpeakCamp'),
  ('Fluency is not about perfection. It is about flow.', 'SpeakCamp'),
  ('A different language is a different vision of life.', 'Federico Fellini'),
  ('Mistakes are proof that you are trying.', 'Unknown'),
  ('One language sets you in a corridor for life. Two languages open every door along the way.', 'Frank Smith'),
  ('To have another language is to possess a second soul.', 'Charlemagne'),
  ('Small daily improvements over time lead to stunning results.', 'Robin Sharma'),
  ('You do not become fluent by thinking in silence. You become fluent by letting your voice work.', 'SpeakCamp'),
  ('The limits of my language mean the limits of my world.', 'Ludwig Wittgenstein'),
  ('Speak clearly, even when you speak slowly. Speed follows confidence.', 'SpeakCamp'),
  ('Courage starts with showing up and letting ourselves be heard.', 'Brené Brown'),
  ('Do not wait until you feel ready to speak. Speaking is how you get ready.', 'SpeakCamp'),
  ('Knowledge of languages is the doorway to wisdom.', 'Roger Bacon'),
  ('A smooth sea never made a skilled sailor — a few stumbles today build effortless flow tomorrow.', 'SpeakCamp'),
  ('Consistency beats intensity. Ten minutes every day outruns two hours once a month.', 'SpeakCamp'),
  ('Language is the road map of a culture. It tells you where its people come from and where they are going.', 'Rita Mae Brown'),
  ('Every fluent speaker was once a nervous beginner who refused to stay quiet.', 'SpeakCamp'),
  ('Success is the sum of small efforts, repeated day in and day out.', 'Robert Collier'),
  ('Your accent is not a flaw — it is evidence of your courage to learn another world.', 'SpeakCamp'),
  ('Repeat the same idea three times and watch hesitation turn into rhythm.', 'SpeakCamp'),
  ('With languages, you are at home anywhere.', 'Edmund de Waal'),
  ('Action cures fear. Press record, take a breath, and start talking.', 'SpeakCamp'),
  ('We are what we repeatedly do. Excellence, then, is not an act, but a habit.', 'Will Durant'),
  ('Ten honest minutes at the campfire today keeps your momentum alive.', 'SpeakCamp')
on conflict (text) do nothing;
