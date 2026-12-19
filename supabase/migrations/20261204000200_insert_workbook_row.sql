alter table public.reyquin_edits add column inserted_at_row integer;
-- Only replace row references, preserving operators, ranges, percentages and decimal literals.
create function public.reyquin_shift_formula(p_formula text,p_at integer)
returns text language sql immutable strict set search_path='' as $$
 select string_agg(case when part[2] is not null and part[3]::integer>=p_at
 then part[2]||(part[3]::integer+1)::text else part[1] end,'' order by ord)
 from regexp_matches(p_formula,'(([A-Z]+)([0-9]+)|.)','g') with ordinality t(part,ord)
$$;
-- Definer function to move coordinates and register the insertion in one transaction.
create function public.insert_reyquin_row(p_sheet text,p_revision integer,p_row integer,p_changes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare s public.reyquin_sheets%rowtype; new_revision integer;
begin
 if auth.uid() is null or not public.has_permission('workbook.edit') or not public.has_permission('workbook.read') then raise insufficient_privilege; end if;
 select * into strict s from public.reyquin_sheets where name=p_sheet for update;
 if s.revision is distinct from p_revision then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
 if p_row is null or p_row not between 1 and s.rows or s.rows>=5000 then raise exception 'INVALID_ROW'; end if;
 update public.reyquin_sheets set rows=s.rows+1,
 cells=(select jsonb_object_agg(case when r>=p_row then col||(r+1)::text else key end,
 case when value ? 'f' then jsonb_set(value,'{f}',to_jsonb(case when p_sheet='CORTE DE CAJA' and col='K' and r=p_row then regexp_replace(public.reyquin_shift_formula(value->>'f',p_row),'K'||(p_row-1)::text||'\y','K'||p_row::text,'g') when r>=p_row then regexp_replace(public.reyquin_shift_formula(value->>'f',p_row),':([A-Z]+)'||(p_row-1)::text||'\)',':\1'||p_row::text||')','g') else public.reyquin_shift_formula(value->>'f',p_row) end)) else value end)
 from jsonb_each(s.cells) e cross join lateral (select substring(key from '[0-9]+')::int r,substring(key from '^[A-Z]+') col) a),
 merges=(select coalesce(jsonb_agg(jsonb_set(jsonb_set(m,'{s,r}',to_jsonb(rs+(rs>=p_row-1)::int)),'{e,r}',to_jsonb(re+(re>=p_row-1)::int))) ,'[]'::jsonb) from jsonb_array_elements(s.merges) m cross join lateral(select (m#>>'{s,r}')::int rs,(m#>>'{e,r}')::int re) a)
 where name=p_sheet;
 new_revision:=public.edit_reyquin_row(p_sheet,p_revision,p_row,p_changes);
 update public.reyquin_edits set inserted_at_row=p_row where sheet=p_sheet and revision=new_revision;
 return new_revision;
end $$;
revoke all on function public.insert_reyquin_row(text,integer,integer,jsonb) from public,anon;
grant execute on function public.insert_reyquin_row(text,integer,integer,jsonb) to authenticated;


