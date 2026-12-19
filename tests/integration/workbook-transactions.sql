-- Integration check against the imported development workbook. Every write rolls back.
begin;
do $$
declare actor_id uuid; rev integer; old_rows integer; next_rev integer;
begin
 select ur.user_id into strict actor_id from public.user_roles ur join public.roles r on ur.role_id=r.id where r.code='system_admin' limit 1;
 perform set_config('request.jwt.claim.sub',actor_id::text,true);
 select revision,rows into strict rev,old_rows from public.reyquin_sheets where name='CORTE DE CAJA';
 next_rev:=public.insert_reyquin_row('CORTE DE CAJA',rev,4,'{"K4":{"t":"n","v":"","f":"K3+I4-J4"}}');
 if not exists(select from public.reyquin_sheets where name='CORTE DE CAJA' and rows=old_rows+1 and cells->'K5'->>'f'='K4+I5-J5') then raise exception 'Cadena de saldo incorrecta'; end if;
 if not exists(select from public.reyquin_edits where sheet='CORTE DE CAJA' and revision=next_rev and inserted_at_row=4) then raise exception 'Falta historial'; end if;
 begin
 perform public.edit_reyquin_row('CORTE DE CAJA',rev,4,'{"I4":{"t":"n","v":"0"}}');
 raise exception 'Aceptó una versión anterior';
 exception when serialization_failure then null;
 end;
 perform public.edit_reyquin_row('CORTE DE CAJA',next_rev,4,'{"I4":{"t":"n","v":"0"}}');
 perform set_config('request.jwt.claim.sub','',true);
 begin
 perform public.edit_reyquin_row('CORTE DE CAJA',next_rev+1,4,'{"I4":{"t":"n","v":"0"}}');
 raise exception 'Aceptó una edición sin identidad';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;

