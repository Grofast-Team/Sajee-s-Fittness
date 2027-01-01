-- 20270101120000_checklist.sql
--
-- The daily checklist: the same items every day, ticked per local date.
-- Design: docs/superpowers/specs/2027-01-01-daily-checklist-design.md.

create table public.checklist_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  label       text not null check (char_length(label) between 1 and 120),
  remind_at   time,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index checklist_items_user_idx on public.checklist_items (user_id, position);

create trigger checklist_items_touch before update on public.checklist_items
  for each row execute function private.touch_updated_at();

create table public.checklist_ticks (
  item_id     uuid not null references public.checklist_items (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  created_at  timestamptz not null default now(),
  primary key (item_id, day)
);

create index checklist_ticks_user_day_idx on public.checklist_ticks (user_id, day);

alter table public.checklist_items enable row level security;
alter table public.checklist_ticks enable row level security;

create policy checklist_items_select_own on public.checklist_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy checklist_items_insert_own on public.checklist_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy checklist_items_update_own on public.checklist_items
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy checklist_items_delete_own on public.checklist_items
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy checklist_ticks_select_own on public.checklist_ticks
  for select to authenticated using ((select auth.uid()) = user_id);
-- A tick must be the user's own and point at one of the user's own items.
create policy checklist_ticks_insert_own on public.checklist_ticks
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.checklist_items i
      where i.id = item_id and i.user_id = (select auth.uid())
    )
  );
create policy checklist_ticks_delete_own on public.checklist_ticks
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.checklist_items to authenticated;
grant select, insert, delete on public.checklist_ticks to authenticated;
