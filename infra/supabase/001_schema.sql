-- FRONT OFFICE 144 cloud-save metadata + owner-only RLS draft.
-- Save blobs should live in a private Storage bucket named `private-saves`.

create extension if not exists pgcrypto;

create table if not exists public.save_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slot_index integer not null check (slot_index between 0 and 9),
  title text not null check (char_length(title) between 1 and 80),
  team_id text not null,
  current_date date not null,
  revision bigint not null check (revision >= 0),
  base_revision bigint,
  object_path text not null,
  checksum text not null,
  schema_version integer not null check (schema_version > 0),
  ruleset_version text not null,
  data_pack_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slot_index)
);

alter table public.save_slots enable row level security;

create policy "save_slots_select_own"
on public.save_slots
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "save_slots_insert_own"
on public.save_slots
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "save_slots_update_own"
on public.save_slots
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "save_slots_delete_own"
on public.save_slots
for delete
to authenticated
using ((select auth.uid()) = user_id);

-- Storage object policy assumes paths are:
-- {user_id}/{save_id}/{revision}.fo144save
create policy "private_saves_read_own"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'private-saves'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "private_saves_insert_own"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'private-saves'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "private_saves_update_own"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'private-saves'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'private-saves'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "private_saves_delete_own"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'private-saves'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
