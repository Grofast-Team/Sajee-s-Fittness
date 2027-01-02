-- Buddy, the friend chat.
--
-- Three tables, all private to their owner:
--   buddy_messages  the conversation, stored as AI SDK UI messages
--   buddy_memories  facts Buddy keeps about the owner, visible and deletable
--   buddy_state     interview progress and the read-aloud switch

create table public.buddy_messages (
  -- The AI SDK's message id, so a message can be updated in place (Undo marks
  -- a saved card as removed) without a second id to keep in sync.
  id          text primary key check (char_length(id) between 1 and 100),
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  parts       jsonb not null,
  created_at  timestamptz not null default now()
);

create index buddy_messages_user_time_idx on public.buddy_messages (user_id, created_at);

create table public.buddy_memories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  fact        text not null check (char_length(btrim(fact)) between 1 and 200),
  source      text not null check (source in ('interview', 'chat')),
  created_at  timestamptz not null default now()
);

create index buddy_memories_user_time_idx on public.buddy_memories (user_id, created_at desc);

create table public.buddy_state (
  user_id               uuid primary key references auth.users (id) on delete cascade,
  interview_status      text not null default 'not_started'
                          check (interview_status in ('not_started', 'in_progress', 'paused', 'done')),
  interview_topics_done text[] not null default '{}',
  read_aloud            boolean not null default false,
  updated_at            timestamptz not null default now()
);

create trigger buddy_state_touch before update on public.buddy_state
  for each row execute function private.touch_updated_at();

alter table public.buddy_messages enable row level security;
alter table public.buddy_memories enable row level security;
alter table public.buddy_state    enable row level security;

create policy buddy_messages_select_own on public.buddy_messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy buddy_messages_insert_own on public.buddy_messages
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy buddy_messages_update_own on public.buddy_messages
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy buddy_messages_delete_own on public.buddy_messages
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy buddy_memories_select_own on public.buddy_memories
  for select to authenticated using ((select auth.uid()) = user_id);
create policy buddy_memories_insert_own on public.buddy_memories
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy buddy_memories_delete_own on public.buddy_memories
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy buddy_state_select_own on public.buddy_state
  for select to authenticated using ((select auth.uid()) = user_id);
create policy buddy_state_insert_own on public.buddy_state
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy buddy_state_update_own on public.buddy_state
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy buddy_state_delete_own on public.buddy_state
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.buddy_messages to authenticated;
grant select, insert, delete         on public.buddy_memories to authenticated;
grant select, insert, update, delete on public.buddy_state    to authenticated;
