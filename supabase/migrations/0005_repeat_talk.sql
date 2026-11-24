-- SpeakCamp Phase 5 — Repeat Talk Categories, Topics, Retest Linking & 14×10+ Seed
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

-- ============================================================================
-- 1. categories (system catalog when user_id is null; custom when user-owned)
-- ============================================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  exercise_type text not null default 'repeat_talk'
    check (exercise_type in ('repeat_talk', 'shadowing', 'free_talk')),
  name text not null
    check (char_length(trim(name)) between 1 and 80),
  icon text not null default '💬'
    check (char_length(trim(icon)) between 1 and 16),
  color text not null default 'ember'
    check (color in ('ember', 'trail', 'sky', 'violet', 'amber', 'rose', 'cyan')),
  is_custom boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((user_id is null and is_custom = false) or (user_id is not null and is_custom = true))
);

create unique index if not exists categories_system_unique_name_idx
  on public.categories (exercise_type, lower(trim(name)))
  where user_id is null;

create unique index if not exists categories_user_unique_name_idx
  on public.categories (user_id, exercise_type, lower(trim(name)))
  where user_id is not null;

create index if not exists categories_exercise_sort_idx
  on public.categories (exercise_type, sort_order, created_at);

create index if not exists categories_user_id_idx
  on public.categories (user_id)
  where user_id is not null;

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 2. topics (system prompts + user custom prompts per category)
-- ============================================================================
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  prompt text not null
    check (char_length(trim(prompt)) between 3 and 300),
  cefr_level text not null default 'B1'
    check (cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists topics_system_unique_prompt_idx
  on public.topics (category_id, lower(trim(prompt)))
  where user_id is null;

create index if not exists topics_category_user_idx
  on public.topics (category_id, user_id);

create index if not exists topics_user_id_idx
  on public.topics (user_id)
  where user_id is not null;

drop trigger if exists topics_set_updated_at on public.topics;
create trigger topics_set_updated_at
  before update on public.topics
  for each row
  execute function public.handle_updated_at();

-- ============================================================================
-- 3. Additive links on practice_sessions (category FK + Retest baseline FK)
-- ============================================================================
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'practice_sessions_category_id_fkey'
      and conrelid = 'public.practice_sessions'::regclass
  ) then
    alter table public.practice_sessions
      add constraint practice_sessions_category_id_fkey
      foreign key (category_id)
      references public.categories (id)
      on delete set null;
  end if;
end $$;

alter table public.practice_sessions
  add column if not exists retest_of_session_id uuid
  references public.practice_sessions (id) on delete set null;

create index if not exists practice_sessions_category_id_idx
  on public.practice_sessions (category_id)
  where category_id is not null;

create index if not exists practice_sessions_user_category_created_idx
  on public.practice_sessions (user_id, category_id, created_at desc)
  where category_id is not null;

create index if not exists practice_sessions_retest_of_idx
  on public.practice_sessions (retest_of_session_id)
  where retest_of_session_id is not null;

-- ============================================================================
-- 4. Row-Level Security (RLS) & Explicit Grants
-- ============================================================================
alter table public.categories enable row level security;
alter table public.topics enable row level security;

-- categories
drop policy if exists "categories_select_system_or_own" on public.categories;
create policy "categories_select_system_or_own"
  on public.categories
  for select
  to authenticated
  using (user_id is null or (select auth.uid()) = user_id);

drop policy if exists "categories_insert_own_custom" on public.categories;
create policy "categories_insert_own_custom"
  on public.categories
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id and is_custom = true);

drop policy if exists "categories_update_own_custom" on public.categories;
create policy "categories_update_own_custom"
  on public.categories
  for update
  to authenticated
  using ((select auth.uid()) = user_id and is_custom = true)
  with check ((select auth.uid()) = user_id and is_custom = true);

drop policy if exists "categories_delete_own_custom" on public.categories;
create policy "categories_delete_own_custom"
  on public.categories
  for delete
  to authenticated
  using ((select auth.uid()) = user_id and is_custom = true);

-- topics
drop policy if exists "topics_select_system_or_own" on public.topics;
create policy "topics_select_system_or_own"
  on public.topics
  for select
  to authenticated
  using (user_id is null or (select auth.uid()) = user_id);

drop policy if exists "topics_insert_own" on public.topics;
create policy "topics_insert_own"
  on public.topics
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.categories c
      where c.id = category_id
        and (c.user_id is null or c.user_id = (select auth.uid()))
    )
  );

drop policy if exists "topics_update_own" on public.topics;
create policy "topics_update_own"
  on public.topics
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.categories c
      where c.id = category_id
        and (c.user_id is null or c.user_id = (select auth.uid()))
    )
  );

drop policy if exists "topics_delete_own" on public.topics;
create policy "topics_delete_own"
  on public.topics
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.categories to authenticated;
grant all on table public.categories to service_role;

grant select, insert, update, delete on table public.topics to authenticated;
grant all on table public.topics to service_role;

-- ============================================================================
-- 5. Seed 14 Built-in Repeat Talk Categories
-- ============================================================================
insert into public.categories (user_id, exercise_type, name, icon, color, is_custom, sort_order)
values
  (null, 'repeat_talk', 'Self & Family', '👨‍👩‍👧‍👦', 'ember', false, 1),
  (null, 'repeat_talk', 'Daily Routine', '☀️', 'amber', false, 2),
  (null, 'repeat_talk', 'Work & Career', '💼', 'sky', false, 3),
  (null, 'repeat_talk', 'Travel', '✈️', 'cyan', false, 4),
  (null, 'repeat_talk', 'Food', '🍜', 'rose', false, 5),
  (null, 'repeat_talk', 'Technology', '💻', 'violet', false, 6),
  (null, 'repeat_talk', 'Hobbies', '🎨', 'trail', false, 7),
  (null, 'repeat_talk', 'Opinions & Debates', '⚖️', 'ember', false, 8),
  (null, 'repeat_talk', 'Storytelling', '📖', 'violet', false, 9),
  (null, 'repeat_talk', 'Job Interview', '🎯', 'sky', false, 10),
  (null, 'repeat_talk', 'Education', '🎓', 'trail', false, 11),
  (null, 'repeat_talk', 'Health', '🏃', 'cyan', false, 12),
  (null, 'repeat_talk', 'Movies & Books', '🎬', 'rose', false, 13),
  (null, 'repeat_talk', 'Future Plans', '🚀', 'amber', false, 14)
on conflict do nothing;

-- ============================================================================
-- 6. Seed ≥ 10 Topics per Category (140+ Prompts across A2–C1)
-- ============================================================================
with seed_topics(category_name, prompt, cefr_level) as (
  values
    -- 1. Self & Family (10)
    ('Self & Family', 'Introduce yourself as if you just joined an international speaking club.', 'A2'),
    ('Self & Family', 'Describe a family member who has strongly influenced who you are today.', 'B1'),
    ('Self & Family', 'Talk about a favorite family tradition or holiday celebration you grew up with.', 'B1'),
    ('Self & Family', 'Describe the neighborhood or city where you grew up and how it has changed.', 'B1'),
    ('Self & Family', 'Tell the story of how you met one of your closest friends.', 'B1'),
    ('Self & Family', 'Compare your personality today with who you were five years ago.', 'B2'),
    ('Self & Family', 'Talk about a piece of advice from a parent or mentor that stayed with you.', 'B2'),
    ('Self & Family', 'Describe what makes a house truly feel like home to you.', 'B1'),
    ('Self & Family', 'Explain how your family handles disagreements and stays connected.', 'B2'),
    ('Self & Family', 'Describe a childhood memory that still makes you smile whenever you think of it.', 'A2'),

    -- 2. Daily Routine (10)
    ('Daily Routine', 'Walk through your ideal morning routine from waking up to starting your day.', 'A2'),
    ('Daily Routine', 'Describe how your weekdays look compared to your weekends.', 'A2'),
    ('Daily Routine', 'Talk about one small daily habit that noticeably improved your energy or mood.', 'B1'),
    ('Daily Routine', 'Explain how you wind down in the evening to get a good night of sleep.', 'B1'),
    ('Daily Routine', 'Describe the busiest day of your typical week and how you manage your time.', 'B1'),
    ('Daily Routine', 'Talk about a habit you want to break and what you would replace it with.', 'B2'),
    ('Daily Routine', 'Explain how you stay focused when you have a long to-do list and many distractions.', 'B2'),
    ('Daily Routine', 'Describe your favorite time of day and why you feel most yourself then.', 'A2'),
    ('Daily Routine', 'Talk about what happens when your normal schedule gets completely disrupted.', 'B1'),
    ('Daily Routine', 'Compare being an early bird versus a night owl and explain which fits you better.', 'B1'),

    -- 3. Work & Career (10)
    ('Work & Career', 'Explain what you do for work or study to someone outside your field.', 'B1'),
    ('Work & Career', 'Describe a challenging project you finished and what you learned from it.', 'B2'),
    ('Work & Career', 'Talk about the qualities that make someone a great teammate or manager.', 'B1'),
    ('Work & Career', 'Compare working from home, working in an office, and hybrid schedules.', 'B2'),
    ('Work & Career', 'Describe a skill you are currently building to grow in your career.', 'B1'),
    ('Work & Career', 'Talk about a time you received helpful feedback and changed how you worked.', 'B2'),
    ('Work & Career', 'Explain what motivates you most at work beyond salary.', 'B2'),
    ('Work & Career', 'Describe your ideal work environment and daily team workflow.', 'B1'),
    ('Work & Career', 'Discuss how your industry or field might change over the next ten years.', 'C1'),
    ('Work & Career', 'Talk about how you balance deep focus work with meetings and messages.', 'B2'),

    -- 4. Travel (10)
    ('Travel', 'Describe the most memorable trip you have ever taken and what made it special.', 'B1'),
    ('Travel', 'Plan your dream two-week itinerary to a country you have never visited.', 'B1'),
    ('Travel', 'Tell the story of a travel mishap or delay and how you handled it.', 'B1'),
    ('Travel', 'Compare traveling solo with traveling in a group of friends or family.', 'B2'),
    ('Travel', 'Recommend your hometown or country to a first-time visitor with only three days.', 'B1'),
    ('Travel', 'Describe a local place, beach, or mountain getaway you love visiting.', 'A2'),
    ('Travel', 'Discuss whether you prefer careful trip planning or spontaneous exploring.', 'B1'),
    ('Travel', 'Talk about a cultural surprise or local custom you noticed while traveling.', 'B2'),
    ('Travel', 'Explain how tourism can both help and harm popular destinations.', 'C1'),
    ('Travel', 'Describe your essential packing list and travel rituals before a flight.', 'A2'),

    -- 5. Food (10)
    ('Food', 'Describe your all-time favorite comfort meal and how it is prepared.', 'A2'),
    ('Food', 'Walk someone step-by-step through cooking a dish you know how to make well.', 'B1'),
    ('Food', 'Talk about a traditional dish from your culture that every visitor should try.', 'B1'),
    ('Food', 'Compare cooking at home every day with eating out at restaurants.', 'B1'),
    ('Food', 'Describe a memorable meal you shared with people you care about.', 'B1'),
    ('Food', 'Talk about a new cuisine or unusual food you tried and what surprised you.', 'B1'),
    ('Food', 'Describe your favorite cafe or restaurant and why you keep going back.', 'A2'),
    ('Food', 'Discuss how food habits and grocery shopping have changed in your generation.', 'B2'),
    ('Food', 'Explain whether you prefer sweet or savory snacks and describe your go-to treat.', 'A2'),
    ('Food', 'Talk about how you plan healthy, quick meals during a busy week.', 'B1'),

    -- 6. Technology (10)
    ('Technology', 'Describe an app or digital tool you use every day and could not easily replace.', 'B1'),
    ('Technology', 'Discuss how artificial intelligence is already changing how people learn and work.', 'B2'),
    ('Technology', 'Talk about your relationship with your smartphone and how you manage screen time.', 'B1'),
    ('Technology', 'Explain a piece of modern technology to someone from 100 years ago.', 'B2'),
    ('Technology', 'Debate whether social media brings people closer together or makes them more isolated.', 'B2'),
    ('Technology', 'Describe a time technology saved the day—or caused a frustrating headache.', 'B1'),
    ('Technology', 'Talk about online privacy and what habits people should adopt to stay safe.', 'C1'),
    ('Technology', 'Compare reading on paper with reading on e-readers, tablets, and phones.', 'B1'),
    ('Technology', 'Imagine one invention you wish existed in the next five years and how it would help.', 'B1'),
    ('Technology', 'Discuss how remote communication tools have reshaped friendships and teamwork.', 'B2'),

    -- 7. Hobbies (10)
    ('Hobbies', 'Describe a hobby you love and explain how you first got interested in it.', 'A2'),
    ('Hobbies', 'Teach a complete beginner the first three steps to start your favorite hobby.', 'B1'),
    ('Hobbies', 'Talk about a creative activity or sport you have always wanted to try.', 'B1'),
    ('Hobbies', 'Explain how your hobbies help you recharge after a stressful week.', 'B1'),
    ('Hobbies', 'Describe a personal project or collection you feel proud of building.', 'B1'),
    ('Hobbies', 'Compare relaxing solo hobbies with social group hobbies.', 'B1'),
    ('Hobbies', 'Talk about a hobby you used to enjoy as a kid and whether you still do it.', 'A2'),
    ('Hobbies', 'Discuss whether turning a favorite hobby into a side business ruins the fun.', 'B2'),
    ('Hobbies', 'Describe the best weekend afternoon you could spend doing what you enjoy.', 'A2'),
    ('Hobbies', 'Talk about music, games, or outdoor activities that immediately boost your mood.', 'A2'),

    -- 8. Opinions & Debates (10)
    ('Opinions & Debates', 'Should a four-day workweek become the standard? Give reasons for your view.', 'B2'),
    ('Opinions & Debates', 'Is it better to specialize deeply in one skill or be a versatile generalist?', 'B2'),
    ('Opinions & Debates', 'Do you think city life or countryside life offers a higher quality of life?', 'B1'),
    ('Opinions & Debates', 'Should universities focus more on practical career skills or broad critical thinking?', 'C1'),
    ('Opinions & Debates', 'Is talent or consistent daily discipline more important for mastering a skill?', 'B2'),
    ('Opinions & Debates', 'Should public transport in major cities be completely free for everyone?', 'B2'),
    ('Opinions & Debates', 'Does money buy happiness, or only remove stress up to a certain point?', 'B2'),
    ('Opinions & Debates', 'Should smartphones be banned in schools during the entire school day?', 'B1'),
    ('Opinions & Debates', 'Is it better to take big calculated risks early in life or build stability first?', 'C1'),
    ('Opinions & Debates', 'Do reviews and ratings help us make better choices or make everyone follow the crowd?', 'B2'),

    -- 9. Storytelling (10)
    ('Storytelling', 'Tell the story of a time something went completely wrong but turned into a great memory.', 'B1'),
    ('Storytelling', 'Describe a moment when a stranger showed you unexpected kindness.', 'B1'),
    ('Storytelling', 'Recount a time you stepped outside your comfort zone and surprised yourself.', 'B2'),
    ('Storytelling', 'Tell the story of the proudest achievement in your life so far.', 'B1'),
    ('Storytelling', 'Describe a funny misunderstanding you experienced in another language or city.', 'B1'),
    ('Storytelling', 'Narrate a day when you had to make a fast decision under pressure.', 'B2'),
    ('Storytelling', 'Tell the story of a lost item you searched for—and whether you ever found it.', 'A2'),
    ('Storytelling', 'Describe an unforgettable conversation that changed how you saw a topic.', 'B2'),
    ('Storytelling', 'Retell a favorite local legend, historical event, or true story you read recently.', 'B2'),
    ('Storytelling', 'Describe a turning point in your life and what led up to it.', 'C1'),

    -- 10. Job Interview (10)
    ('Job Interview', 'Answer the classic opening question: Tell me about yourself and your background.', 'B1'),
    ('Job Interview', 'Describe a tough problem you solved at work or school using the STAR method.', 'B2'),
    ('Job Interview', 'Talk about your top two professional strengths with real examples for each.', 'B1'),
    ('Job Interview', 'Discuss a real weakness you noticed and the concrete steps you took to improve it.', 'B2'),
    ('Job Interview', 'Explain a time you disagreed with a colleague and how you reached a solution.', 'B2'),
    ('Job Interview', 'Describe a mistake you made on a deadline or project and how you took ownership.', 'B2'),
    ('Job Interview', 'Explain why you are excited about your target role and where you want to grow next.', 'B2'),
    ('Job Interview', 'Describe a time you had to learn a brand-new tool or topic very quickly.', 'B1'),
    ('Job Interview', 'Talk about a situation where you led others or took initiative without being asked.', 'C1'),
    ('Job Interview', 'Pitch a project you built and explain its measurable impact in under three minutes.', 'C1'),

    -- 11. Education (10)
    ('Education', 'Describe a teacher or professor who made a lasting difference in how you learn.', 'B1'),
    ('Education', 'Explain the best strategies that have helped you learn English faster.', 'B1'),
    ('Education', 'Compare learning from online courses and videos with sitting in a live classroom.', 'B2'),
    ('Education', 'Talk about one life skill you wish every high school taught before graduation.', 'B1'),
    ('Education', 'Describe a subject you once struggled with and how you finally understood it.', 'B1'),
    ('Education', 'Discuss whether standardized exams accurately measure what students really know.', 'C1'),
    ('Education', 'Explain how you take notes, review, and remember complex information.', 'B2'),
    ('Education', 'Talk about a skill you taught yourself completely outside of formal school.', 'B1'),
    ('Education', 'Discuss the benefits of lifelong learning after finishing school or university.', 'B2'),
    ('Education', 'Describe how you would redesign the ideal classroom for speaking practice.', 'B2'),

    -- 12. Health (10)
    ('Health', 'Describe your current exercise or movement routine and how you stay consistent.', 'B1'),
    ('Health', 'Talk about the practical things you do to manage stress on overwhelming days.', 'B1'),
    ('Health', 'Explain why sleep quality matters so much and what habits help you rest well.', 'B1'),
    ('Health', 'Discuss how spending time outdoors affects your mental clarity and energy.', 'B1'),
    ('Health', 'Describe a health or fitness goal you achieved or are working toward right now.', 'B1'),
    ('Health', 'Compare working out at a gym with exercising at home or playing team sports.', 'A2'),
    ('Health', 'Talk about how sitting at a desk all day affects the body and how to stay active.', 'B2'),
    ('Health', 'Discuss how modern convenience foods make healthy eating harder or easier.', 'B2'),
    ('Health', 'Explain what a balanced, healthy lifestyle looks like without extreme rules.', 'B2'),
    ('Health', 'Talk about a sport or physical activity you enjoy watching or playing.', 'A2'),

    -- 13. Movies & Books (10)
    ('Movies & Books', 'Summarize a movie you watched recently without spoiling the ending and rate it.', 'B1'),
    ('Movies & Books', 'Describe a book that genuinely changed how you think about life or work.', 'B2'),
    ('Movies & Books', 'Compare watching a movie in a cinema with streaming it at home.', 'A2'),
    ('Movies & Books', 'Talk about a fictional character you relate to and explain why.', 'B1'),
    ('Movies & Books', 'Recommend a TV series or documentary that everyone should watch at least once.', 'B1'),
    ('Movies & Books', 'Discuss whether book adaptations are usually better or worse than the original novel.', 'B2'),
    ('Movies & Books', 'Describe your favorite movie genre and what makes a great story in that genre.', 'B1'),
    ('Movies & Books', 'Talk about a podcast, audiobook, or YouTube channel you follow regularly.', 'B1'),
    ('Movies & Books', 'Explain how watching films or series in English helps—or challenges—your listening.', 'B1'),
    ('Movies & Books', 'Describe a scene or ending from a film that stayed in your mind for days.', 'B2'),

    -- 14. Future Plans (10)
    ('Future Plans', 'Describe one major personal goal you want to achieve in the next twelve months.', 'B1'),
    ('Future Plans', 'Picture your ideal life five years from now—where you live, work, and spend time.', 'B1'),
    ('Future Plans', 'Talk about what fluent English will unlock for your career, travel, or confidence.', 'B1'),
    ('Future Plans', 'Explain a big dream you have been postponing and the first tiny step to begin.', 'B2'),
    ('Future Plans', 'Describe a place in the world you would love to live in for one full year.', 'B1'),
    ('Future Plans', 'Talk about the skills you believe will be most valuable in the next decade.', 'B2'),
    ('Future Plans', 'Discuss how you set goals without burning out or losing motivation halfway.', 'B2'),
    ('Future Plans', 'Describe a project, business, or creative work you would love to launch someday.', 'B2'),
    ('Future Plans', 'Talk about what you hope your daily life looks like when you retire.', 'B1'),
    ('Future Plans', 'Write a spoken message to your future self one year from today.', 'B2')
)
insert into public.topics (category_id, user_id, prompt, cefr_level)
select c.id, null, st.prompt, st.cefr_level
from seed_topics st
join public.categories c
  on c.user_id is null
  and c.exercise_type = 'repeat_talk'
  and c.name = st.category_name
on conflict do nothing;
