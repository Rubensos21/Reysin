-- Base de identidad para la aplicación interna. No inserta usuarios, roles ni permisos ficticios.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_.-]*$'),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_.-]*$'),
  description text,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id) on delete set null,
  primary key (user_id, role_id)
);

comment on table public.user_roles is 'Role assignments are managed by an administrative workflow; authenticated users can only read their own assignments.';

-- Backfill profiles for Auth accounts that existed before this migration.
insert into public.profiles (id, full_name)
select id, nullif(trim(raw_user_meta_data ->> 'full_name'), '')
from auth.users
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;

revoke all on public.profiles, public.roles, public.permissions, public.role_permissions, public.user_roles from anon, authenticated;
grant select on public.profiles, public.roles, public.permissions, public.role_permissions, public.user_roles to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Authenticated users can read role definitions"
  on public.roles for select to authenticated using (true);

create policy "Authenticated users can read permission definitions"
  on public.permissions for select to authenticated using (true);

create policy "Authenticated users can read role permission definitions"
  on public.role_permissions for select to authenticated using (true);

create policy "Users can read their own role assignments"
  on public.user_roles for select to authenticated
  using ((select auth.uid()) = user_id);

-- Signup trigger creates only a profile. It is SECURITY DEFINER so Auth can insert
-- a row despite application clients having no INSERT grant; fixed search_path avoids object shadowing.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''));
  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
