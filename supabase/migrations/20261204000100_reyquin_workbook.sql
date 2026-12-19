create table public.reyquin_sheets (
 name text primary key, source text not null, hash text not null,
 rows integer not null check(rows between 1 and 5000), cols integer not null check(cols between 1 and 200),
 merges jsonb not null, cells jsonb not null, revision integer not null default 1
);
create table public.reyquin_edits (
 sheet text not null references public.reyquin_sheets(name), revision integer not null,
 actor uuid not null, edited_at timestamptz not null default now(), previous jsonb not null, changes jsonb not null,
 primary key(sheet, revision)
);
insert into public.permissions(code,description) values
 ('workbook.read','Consultar las diez hojas de Reyquin, incluidos cartera y caja.'),
 ('workbook.edit','Editar registros en las diez hojas de Reyquin.');
insert into public.role_permissions(role_id,permission_id)
 select r.id,p.id from public.roles r cross join public.permissions p
 where r.code='system_admin' and p.code in ('workbook.read','workbook.edit');
alter table public.reyquin_sheets enable row level security;
alter table public.reyquin_edits enable row level security;
revoke all on public.reyquin_sheets,public.reyquin_edits from public,anon,authenticated;
grant select on public.reyquin_sheets,public.reyquin_edits to authenticated;
create policy workbook_read on public.reyquin_sheets for select to authenticated using((select public.has_permission('workbook.read')));
create policy workbook_history on public.reyquin_edits for select to authenticated using((select public.has_permission('workbook.read')));
-- The owner writes only after checking both permissions. Direct writes cannot skip revision checks or history.
create function public.edit_reyquin_row(p_sheet text,p_revision integer,p_row integer,p_changes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare s public.reyquin_sheets%rowtype; previous jsonb; item record; letters text; col integer; ch integer;
begin
 if auth.uid() is null or not public.has_permission('workbook.edit') or not public.has_permission('workbook.read') then raise insufficient_privilege; end if;
 select * into strict s from public.reyquin_sheets where name=p_sheet for update;
 if s.revision is distinct from p_revision then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
 if p_row is null or p_row not between 1 and least(s.rows+1,5000) or p_changes is null or jsonb_typeof(p_changes)<>'object' or p_changes='{}' or octet_length(p_changes::text)>150000 then raise exception 'INVALID_EDIT'; end if;
 for item in select * from jsonb_each(p_changes) loop
  letters:=substring(item.key from '^[A-Z]{1,2}');
  if letters is null or item.key<>letters||p_row::text then raise exception 'INVALID_ADDRESS'; end if;
  col:=0;
  for ch in 1..length(letters) loop col:=col*26+ascii(substr(letters,ch,1))-64; end loop;
  if col>s.cols or s.cells->item.key ? 'circular' then raise exception 'PROTECTED_CELL'; end if;
  if jsonb_typeof(item.value)<>'object' or coalesce(item.value->>'t','') not in ('n','s') or jsonb_typeof(item.value->'v') is distinct from 'string' or length(item.value->>'v')>4000 or item.value ? 'circular' or length(coalesce(item.value->>'f',''))>500 then raise exception 'INVALID_CELL'; end if;
 end loop;
 select jsonb_object_agg(k,s.cells->k) into previous from jsonb_object_keys(p_changes) k;
 insert into public.reyquin_edits values(p_sheet,s.revision+1,auth.uid(),now(),previous,p_changes);
 update public.reyquin_sheets set cells=cells||p_changes,rows=greatest(rows,p_row),revision=revision+1 where name=p_sheet;
 return s.revision+1;
end $$;
revoke all on function public.edit_reyquin_row(text,integer,integer,jsonb) from public, anon;
grant execute on function public.edit_reyquin_row(text,integer,integer,jsonb) to authenticated;

