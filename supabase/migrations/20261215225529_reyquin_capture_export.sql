-- A private source copy keeps comments, print settings and styles out of Git and public assets.
create table if not exists public.reyquin_templates (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  source_xlsx bytea not null check (octet_length(source_xlsx) between 1 and 2097152
    and encode(sha256(source_xlsx), 'hex') = hash)
);
alter table public.reyquin_templates enable row level security;
revoke all on public.reyquin_templates from public, anon, authenticated;
grant select on public.reyquin_templates to authenticated;
drop policy if exists workbook_template_read on public.reyquin_templates;
create policy workbook_template_read on public.reyquin_templates for select to authenticated
  using ((select public.has_permission('workbook.read')));

alter table public.reyquin_edits
  add column if not exists capture_id uuid,
  add column if not exists capture_hash text,
  add column if not exists request_hash text,
  add column if not exists capture_result jsonb,
  add column if not exists style_row integer check(style_row between 1 and 5000);
create unique index if not exists reyquin_edits_capture_key on public.reyquin_edits(actor,capture_id)
  where capture_id is not null;

create schema if not exists private;
grant usage on schema private to authenticated;

-- Only this function can attach row styles, merge a new client heading and write the
-- idempotency receipt. Row changes still go through the history and revision checks.
create or replace function private.save_reyquin_capture(p_sheet text, p_revision int, p_key uuid, p_steps jsonb,p_hash text,p_result jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  current_revision int;
  step jsonb;
  target_row int;
  receipt public.reyquin_edits%rowtype;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(p_sheet,p_revision,p_steps)::text,'UTF8')),'hex');
begin
  if actor_id is null or not public.has_permission('workbook.edit') or not public.has_permission('workbook.read') then
    raise insufficient_privilege;
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_result is null or octet_length(p_result::text)>5000 or p_key is null or p_steps is null or jsonb_typeof(p_steps)<>'array' or jsonb_array_length(p_steps) not between 1 and 32
    or octet_length(p_steps::text)>150000 then raise exception 'INVALID_CAPTURE'; end if;
  select revision into strict current_revision from public.reyquin_sheets where name=p_sheet for update;
  select * into receipt from public.reyquin_edits where actor=actor_id and capture_id=p_key;
  if found then
    if receipt.capture_hash<>fingerprint then raise exception 'KEY_CONFLICT' using errcode='40001'; end if;
    return receipt.revision;
  end if;
  if current_revision is distinct from p_revision then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
  for step in select value from jsonb_array_elements(p_steps) loop
    target_row := (step->>'row')::int;
    if (step->>'insert')::boolean then
      current_revision := public.insert_reyquin_row(p_sheet,current_revision,target_row,step->'changes');
    else
      current_revision := public.edit_reyquin_row(p_sheet,current_revision,target_row,step->'changes');
    end if;
    if (step->>'heading')::boolean then
      if p_sheet<>'CARTERA' or not (step->'changes' ? ('A'||target_row))
        or exists(select from public.reyquin_sheets where name=p_sheet and rows<>target_row)
        or exists(select from public.reyquin_sheets s cross join lateral jsonb_array_elements(s.merges) m
          where s.name=p_sheet and (m#>>'{e,r}')::int>=target_row-1)
        then raise exception 'INVALID_HEADING'; end if;
      update public.reyquin_sheets set merges=merges||jsonb_build_array(jsonb_build_object(
        's',jsonb_build_object('r',target_row-1,'c',0),'e',jsonb_build_object('r',target_row-1,'c',9))) where name=p_sheet;
    end if;
    if step ? 'styleRow' then
      update public.reyquin_edits set style_row=(step->>'styleRow')::int where sheet=p_sheet and revision=current_revision;
    end if;
  end loop;
  update public.reyquin_edits set capture_id=p_key,capture_hash=fingerprint where sheet=p_sheet and revision=current_revision;
  return current_revision;
end $$;
revoke all on function private.save_reyquin_capture(text,int,uuid,jsonb,text,jsonb) from public,anon;
grant execute on function private.save_reyquin_capture(text,int,uuid,jsonb,text,jsonb) to authenticated;
create or replace function public.save_reyquin_capture(p_sheet text,p_revision int,p_key uuid,p_steps jsonb,p_hash text,p_result jsonb)
returns integer language sql security invoker set search_path='' as $$
  select private.save_reyquin_capture(p_sheet,p_revision,p_key,p_steps,p_hash,p_result)
$$;
revoke all on function public.save_reyquin_capture(text,int,uuid,jsonb,text,jsonb) from public,anon;
grant execute on function public.save_reyquin_capture(text,int,uuid,jsonb,text,jsonb) to authenticated;

-- A single SQL statement sees the same revision for data and layout, even during edits.
create or replace function public.reyquin_export_snapshot() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('template',encode(t.source_xlsx,'base64'),'hash',t.hash,'sheets',
    (select jsonb_agg(jsonb_build_object('name',s.name,'source',s.source,'rows',s.rows,'cols',s.cols,
      'merges',s.merges,'cells',s.cells,'revision',s.revision,'layout',
      coalesce((select jsonb_agg(jsonb_build_object('at',e.inserted_at_row,'style',e.style_row,
        'row',(select substring(k from '[0-9]+')::int from jsonb_object_keys(e.changes) k limit 1)) order by e.revision)
        from public.reyquin_edits e where e.sheet=s.name and (e.inserted_at_row is not null or e.style_row is not null)),'[]'::jsonb)))
      from public.reyquin_sheets s where s.hash=t.hash))
  from public.reyquin_templates t
  where (select public.has_permission('workbook.read')) and (select count(*) from public.reyquin_sheets where hash=t.hash)=10
$$;
revoke all on function public.reyquin_export_snapshot() from public,anon;
grant execute on function public.reyquin_export_snapshot() to authenticated;

