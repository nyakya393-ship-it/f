-- Horagai Bay Viewer cloud schema
-- Apply once to the Supabase project's SQL editor or migration runner.
-- All user-owned rows are protected by Row Level Security. Never expose the service-role key in the browser.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null,
  record_type text not null check (record_type in ('battle', 'salmon')),
  content_hash text not null,
  summary jsonb not null default '{}'::jsonb,
  search_text text not null default '',
  raw_json text not null,
  played_at timestamptz,
  source_path text,
  device_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, record_id),
  unique (user_id, content_hash)
);
create index if not exists records_user_type_played_idx
  on public.records (user_id, record_type, played_at desc);
create index if not exists records_user_updated_idx
  on public.records (user_id, updated_at);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null,
  device_name text not null default 'Unknown device',
  device_type text not null default 'other'
    check (device_type in ('desktop', 'tablet', 'mobile', 'other')),
  created_at timestamptz not null default now(),
  last_access_at timestamptz not null default now(),
  last_sync_at timestamptz,
  revoked_at timestamptz,
  unique (user_id, device_key)
);
create index if not exists devices_user_last_access_idx
  on public.devices (user_id, last_access_at desc);

create table if not exists public.sync_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null,
  change_key text not null,
  entity_kind text not null check (entity_kind in ('record', 'settings')),
  entity_id text not null,
  operation text not null check (operation in ('upsert', 'soft_delete')),
  base_revision timestamptz,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, device_key, change_key)
);
create index if not exists sync_changes_user_created_idx
  on public.sync_changes (user_id, created_at);

create table if not exists public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null,
  local_payload jsonb not null,
  remote_payload jsonb not null,
  detected_at timestamptz not null default now(),
  resolution text check (resolution in ('keep_local', 'keep_remote', 'keep_both')),
  resolved_at timestamptz
);
create index if not exists sync_conflicts_user_pending_idx
  on public.sync_conflicts (user_id, detected_at)
  where resolved_at is null;

create table if not exists public.backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  backup_kind text not null check (backup_kind in ('manual', 'daily', 'weekly', 'migration')),
  storage_path text not null,
  record_counts jsonb not null default '{}'::jsonb,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  sha256 text not null,
  created_at timestamptz not null default now(),
  status text not null default 'ready'
    check (status in ('uploading', 'ready', 'failed', 'corrupted'))
);
create index if not exists backups_user_created_idx
  on public.backups (user_id, created_at desc);

create table if not exists public.deletion_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  categories text[] not null,
  record_counts jsonb not null default '{}'::jsonb,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  status text not null check (status in ('completed', 'failed', 'partial')),
  created_at timestamptz not null default now()
);
create index if not exists deletion_history_user_created_idx
  on public.deletion_history (user_id, created_at desc);

create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  scheduled_for timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'cancelled', 'processing', 'completed', 'failed')),
  completed_at timestamptz
);
create index if not exists account_deletion_user_status_idx
  on public.account_deletion_requests (user_id, status, requested_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists records_set_updated_at on public.records;
create trigger records_set_updated_at before update on public.records
for each row execute function public.set_updated_at();

drop trigger if exists user_settings_set_updated_at on public.user_settings;
create trigger user_settings_set_updated_at before update on public.user_settings
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name',
             new.raw_user_meta_data ->> 'name',
             split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.user_settings enable row level security;
alter table public.devices enable row level security;
alter table public.sync_changes enable row level security;
alter table public.sync_conflicts enable row level security;
alter table public.backups enable row level security;
alter table public.deletion_history enable row level security;
alter table public.account_deletion_requests enable row level security;

create policy "profiles_select_own" on public.profiles
for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "records_select_own" on public.records
for select to authenticated using (user_id = (select auth.uid()));
create policy "records_insert_own" on public.records
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "records_update_own" on public.records
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "user_settings_select_own" on public.user_settings
for select to authenticated using (user_id = (select auth.uid()));
create policy "user_settings_insert_own" on public.user_settings
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "user_settings_update_own" on public.user_settings
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "devices_select_own" on public.devices
for select to authenticated using (user_id = (select auth.uid()));
create policy "devices_insert_own" on public.devices
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "devices_update_own" on public.devices
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
create policy "devices_delete_own" on public.devices
for delete to authenticated using (user_id = (select auth.uid()));

create policy "sync_changes_select_own" on public.sync_changes
for select to authenticated using (user_id = (select auth.uid()));
create policy "sync_changes_insert_own" on public.sync_changes
for insert to authenticated with check (user_id = (select auth.uid()));

create policy "sync_conflicts_select_own" on public.sync_conflicts
for select to authenticated using (user_id = (select auth.uid()));
create policy "sync_conflicts_insert_own" on public.sync_conflicts
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "sync_conflicts_update_own" on public.sync_conflicts
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "backups_select_own" on public.backups
for select to authenticated using (user_id = (select auth.uid()));
create policy "backups_insert_own" on public.backups
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "backups_update_own" on public.backups
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
create policy "backups_delete_own" on public.backups
for delete to authenticated using (user_id = (select auth.uid()));

create policy "deletion_history_select_own" on public.deletion_history
for select to authenticated using (user_id = (select auth.uid()));
create policy "deletion_history_insert_own" on public.deletion_history
for insert to authenticated with check (user_id = (select auth.uid()));

create policy "account_deletion_select_own" on public.account_deletion_requests
for select to authenticated using (user_id = (select auth.uid()));
create policy "account_deletion_insert_own" on public.account_deletion_requests
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "account_deletion_update_own" on public.account_deletion_requests
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Explicit Data API privileges; RLS policies above remain the row-level boundary.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.records to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select, insert on public.sync_changes to authenticated;
grant select, insert, update on public.sync_conflicts to authenticated;
grant select, insert, update, delete on public.backups to authenticated;
grant select, insert on public.deletion_history to authenticated;
grant select, insert, update on public.account_deletion_requests to authenticated;

insert into storage.buckets (id, name, public)
values ('horagai-backups', 'horagai-backups', false)
on conflict (id) do update set public = false;

create policy "backup_objects_select_own" on storage.objects
for select to authenticated
using (bucket_id = 'horagai-backups' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "backup_objects_insert_own" on storage.objects
for insert to authenticated
with check (bucket_id = 'horagai-backups' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "backup_objects_update_own" on storage.objects
for update to authenticated
using (bucket_id = 'horagai-backups' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'horagai-backups' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "backup_objects_delete_own" on storage.objects
for delete to authenticated
using (bucket_id = 'horagai-backups' and (storage.foldername(name))[1] = (select auth.uid())::text);
