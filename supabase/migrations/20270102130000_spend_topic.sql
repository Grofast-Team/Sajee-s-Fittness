-- A spend can carry the person's own topic ("Petrol", "Gym", "Amma medicine")
-- when none of the fixed categories fit.
--
-- The fixed category still decides the money rules (savings is not spending,
-- a settled bill keeps its category), so a topic never changes a total: it is
-- a name shown in the list and used to group the month's breakdown. Spends
-- with a topic are filed as 'other' by the app.
alter table public.spends
  add column topic text
    check (topic is null or (char_length(btrim(topic)) between 1 and 40));

comment on column public.spends.topic is
  'The person''s own name for what a spend was for. Null means use the category.';
