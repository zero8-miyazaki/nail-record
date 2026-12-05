-- ネイル記録：表・権限・写真の置き場
create table if not exists public.nail_members (
  email text primary key check (email = lower(email)),
  role text not null default 'nailist' check (role in ('admin','nailist')),
  created_at timestamptz not null default now()
);
create or replace function public.nail_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.nail_members m where m.email = lower(auth.jwt() ->> 'email'))
$$;
create or replace function public.nail_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.nail_members m where m.email = lower(auth.jwt() ->> 'email') and m.role = 'admin')
$$;
revoke all on function public.nail_is_member() from public, anon;
revoke all on function public.nail_is_admin() from public, anon;
grant execute on function public.nail_is_member() to authenticated;
grant execute on function public.nail_is_admin() to authenticated;

create or replace function public.nail_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create table if not exists public.nail_helpers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  kana text not null default '' check (char_length(kana) <= 60),
  aff text not null default '' check (aff in ('','千葉中央','ちはら台','グループホーム','就労','相談支援')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.nail_records (
  id uuid primary key default gen_random_uuid(),
  helper_id uuid not null references public.nail_helpers(id) on delete cascade,
  date date not null,
  memo text not null default '' check (char_length(memo) <= 4000),
  photos text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nail_records_helper_idx on public.nail_records(helper_id);
create table if not exists public.nail_purchases (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  item text not null check (char_length(item) between 1 and 1000),
  shop text not null default '' check (char_length(shop) <= 200),
  amount integer not null check (amount >= 0),
  photos text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists nail_helpers_touch on public.nail_helpers;
create trigger nail_helpers_touch before update on public.nail_helpers for each row execute function public.nail_touch();
drop trigger if exists nail_records_touch on public.nail_records;
create trigger nail_records_touch before update on public.nail_records for each row execute function public.nail_touch();
drop trigger if exists nail_purchases_touch on public.nail_purchases;
create trigger nail_purchases_touch before update on public.nail_purchases for each row execute function public.nail_touch();

alter table public.nail_members enable row level security;
alter table public.nail_helpers enable row level security;
alter table public.nail_records enable row level security;
alter table public.nail_purchases enable row level security;

drop policy if exists "members read" on public.nail_members;
create policy "members read" on public.nail_members for select to authenticated
  using (email = lower(auth.jwt() ->> 'email') or public.nail_is_admin());
drop policy if exists "admins add" on public.nail_members;
create policy "admins add" on public.nail_members for insert to authenticated with check (public.nail_is_admin());
drop policy if exists "admins remove" on public.nail_members;
create policy "admins remove" on public.nail_members for delete to authenticated
  using (public.nail_is_admin() and email <> lower(auth.jwt() ->> 'email'));

drop policy if exists "members only" on public.nail_helpers;
create policy "members only" on public.nail_helpers for all to authenticated using (public.nail_is_member()) with check (public.nail_is_member());
drop policy if exists "members only" on public.nail_records;
create policy "members only" on public.nail_records for all to authenticated using (public.nail_is_member()) with check (public.nail_is_member());
drop policy if exists "members only" on public.nail_purchases;
create policy "members only" on public.nail_purchases for all to authenticated using (public.nail_is_member()) with check (public.nail_is_member());

revoke all on public.nail_members, public.nail_helpers, public.nail_records, public.nail_purchases from anon;
grant select, insert, delete on public.nail_members to authenticated;
grant select, insert, update, delete on public.nail_helpers, public.nail_records, public.nail_purchases to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nail-photos', 'nail-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "nail photos read" on storage.objects;
create policy "nail photos read" on storage.objects for select to authenticated using (bucket_id = 'nail-photos' and public.nail_is_member());
drop policy if exists "nail photos add" on storage.objects;
create policy "nail photos add" on storage.objects for insert to authenticated with check (bucket_id = 'nail-photos' and public.nail_is_member());
drop policy if exists "nail photos remove" on storage.objects;
create policy "nail photos remove" on storage.objects for delete to authenticated using (bucket_id = 'nail-photos' and public.nail_is_member());

-- 最初の管理者（ログインに使うメールアドレス）
insert into public.nail_members (email, role) values (lower('ADMIN_EMAIL'), 'admin')
on conflict (email) do update set role = 'admin';
