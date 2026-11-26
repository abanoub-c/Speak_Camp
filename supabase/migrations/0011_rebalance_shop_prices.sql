-- SpeakCamp — Rebalance Shop pricing & sort ordering
-- Calibrated so unlocking the first paid theme takes ~12 days of consistent daily
-- speaking practice (~1,100 pts), scaling up to flagship Neon Night (2,600 pts),
-- with every category ordered cleanly in ascending order of price and prestige.

update public.shop_items
set
  price = v.price,
  sort_order = v.sort_order
from (
  values
    -- Themes (Free starters -> ~12d -> ~16d -> ~20d -> ~24d -> ~30d flagship)
    ('theme-midnight',        0,    10),
    ('theme-daybreak',        0,    20),
    ('theme-desert-sun',      1100, 30),
    ('theme-forest',          1400, 40),
    ('theme-ocean',           1750, 50),
    ('theme-sakura',          2100, 60),
    ('theme-neon-night',      2600, 70),

    -- Power-ups
    ('streak-freeze',         400,  110),
    ('double-points-24h',     650,  120),

    -- AI Credits (ascending)
    ('deep-feedback-report',  250,  210),
    ('ai-topic-pack',         300,  220),
    ('ai-voice-credits-5',    350,  230),

    -- Cosmetics (ascending: badges -> frames -> fireflies -> Summit Gold)
    ('badge-campfire-keeper', 500,  310),
    ('badge-fluency-spark',   650,  320),
    ('frame-ember-glow',      800,  330),
    ('frame-trail-crown',     1000, 340),
    ('celebration-fireflies', 1250, 350),
    ('frame-summit-gold',     1800, 360)
) as v(slug, price, sort_order)
where public.shop_items.slug = v.slug;
