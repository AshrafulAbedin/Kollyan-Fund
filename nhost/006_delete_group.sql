begin;
set local role postgres;

create or replace function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_group is null or not private.is_admin(p_group) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id = p_group for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if not private.is_admin(p_group) then raise exception 'ADMIN_ONLY'; end if;

  delete from public.feed_posts where group_id = p_group;
  delete from public.notifications where group_id = p_group;
  delete from public.invitations where group_id = p_group;
  delete from public.join_requests where group_id = p_group;
  delete from public.assets where group_id = p_group;
  delete from public.entries where group_id = p_group;
  delete from public.payments where group_id = p_group;
  delete from public.memberships where group_id = p_group;
  delete from public.families where group_id = p_group;
  delete from public.groups where id = p_group;
end; $$;
revoke all on function public.delete_group(uuid) from public, kollyan_anonymous;
grant execute on function public.delete_group(uuid) to kollyan_member;

create or replace function public.kollyan_api(operation text, payload jsonb, hasura_session json)
returns setof public.kollyan_api_result language plpgsql volatile security definer set search_path='' as $$
declare tab text:=payload->>'table'; vals jsonb:=payload->'values'; output jsonb; columns_sql text; values_sql text; updates_sql text; k text;
begin
 if coalesce(hasura_session->>'x-hasura-role','') <> 'user' or nullif(hasura_session->>'x-hasura-user-id','') is null then raise exception 'AUTH_REQUIRED'; end if;
 perform set_config('kollyan.claims',jsonb_build_object('sub',(hasura_session->>'x-hasura-user-id')::uuid,'is_anonymous',false)::text,true);
 if operation='rpc' then
  case payload->>'name'
   when 'create_group' then execute 'select to_jsonb(public.create_group(($1->''args''->>''p_name'')::text,($1->''args''->>''p_description'')::text,($1->''args''->>''p_category'')::text,($1->''args''->>''p_public'')::boolean,($1->''args''->>''p_start'')::date))' into output using payload;
   when 'delete_group' then execute 'select to_jsonb(public.delete_group(($1->''args''->>''p_group'')::uuid))' into output using payload;
   when 'discover_groups' then execute 'select coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from public.discover_groups(($1->''args''->>''p_search'')::text,($1->''args''->>''p_category'')::text) r' into output using payload;
   when 'join_family_options' then execute 'select coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from public.join_family_options(($1->''args''->>''p_group'')::uuid) r' into output using payload;
   when 'request_join' then execute 'select to_jsonb(public.request_join(($1->''args''->>''p_group'')::uuid,($1->''args''->>''p_family'')::uuid,($1->''args''->>''p_name'')::text))' into output using payload;
   when 'review_join_request' then execute 'select to_jsonb(public.review_join_request(($1->''args''->>''p_request'')::uuid,($1->''args''->>''p_approve'')::boolean))' into output using payload;
   when 'create_invitation' then execute 'select to_jsonb(public.create_invitation(($1->''args''->>''p_group'')::uuid,($1->''args''->>''p_minutes'')::integer))' into output using payload;
   when 'accept_invitation' then execute 'select to_jsonb(public.accept_invitation(($1->''args''->>''p_code'')::text))' into output using payload;
   when 'update_membership' then execute 'select to_jsonb(public.update_membership(($1->''args''->>''p_membership'')::uuid,($1->''args''->>''p_family'')::uuid,($1->''args''->>''p_role'')::text))' into output using payload;
   when 'remove_membership' then execute 'select to_jsonb(public.remove_membership(($1->''args''->>''p_membership'')::uuid))' into output using payload;
   when 'delete_family' then execute 'select to_jsonb(public.delete_family(($1->''args''->>''p_family'')::uuid))' into output using payload;
   when 'archive_family' then execute 'select to_jsonb(public.archive_family(($1->''args''->>''p_family'')::uuid))' into output using payload;
   when 'mark_notifications_read' then execute 'select to_jsonb(public.mark_notifications_read())' into output using payload;
   when 'authorize_annual_report' then execute 'select to_jsonb(public.authorize_annual_report(($1->''args''->>''p_group'')::uuid,($1->''args''->>''p_year'')::integer))' into output using payload;
   when 'record_payment_range' then execute 'select to_jsonb(public.record_payment_range(($1->''args''->>''p_group'')::uuid,array(select jsonb_array_elements_text($1->''args''->''p_families'')::uuid),($1->''args''->>''p_start_month'')::date,($1->''args''->>''p_end_month'')::date,($1->''args''->>''p_amount'')::numeric,($1->''args''->>''p_paid_on'')::date,coalesce($1->''args''->>''p_status'',''paid'')))' into output using payload;
   else raise exception 'UNKNOWN_OPERATION';
  end case;
 else
  if tab is null or tab not in ('groups','families','memberships','payments','entries','assets','join_requests','invitations','notifications') then raise exception 'UNKNOWN_TABLE'; end if;
  if operation='read' then
   if payload->>'field' is not null and payload->>'field' not in ('group_id','user_id') then raise exception 'INVALID_FILTER'; end if;
   execute format('select coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from (select * from public.%I where ($1->>''cursor'' is null or $1->>''cursor''='''' or id>($1->>''cursor'')::uuid) %s order by id limit 500) r',tab,
    case when payload->>'field' is not null then format('and %I=($1->>''value'')::uuid',payload->>'field') else '' end) into output using payload;
  elsif operation in ('insert','update') then
   if vals is null or jsonb_typeof(vals)<>'object' or vals='{}'::jsonb then raise exception 'INVALID_VALUES'; end if;
   for k in select jsonb_object_keys(vals) loop
    if k !~ '^[a-z_]+$' then raise exception 'INVALID_COLUMN'; end if;
   end loop;
   select string_agg(format('%I',key),','),string_agg(format('r.%I',key),','),string_agg(format('%I=r.%I',key,key),',')
     into columns_sql,values_sql,updates_sql from jsonb_object_keys(vals) key;
   if operation='insert' then
    execute format('with changed as (insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I,$1) r returning *) select to_jsonb(changed) from changed',tab,columns_sql,values_sql,tab) into output using vals;
   else
    execute format('with changed as (update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) r where t.id=$2 returning t.*) select to_jsonb(changed) from changed',tab,updates_sql,tab) into output using vals,(payload->>'id')::uuid;
   end if;
   if output is null then raise exception 'WRITE_NOT_ALLOWED'; end if;
  elsif operation='delete' then
   execute format('with changed as (delete from public.%I where id=$1 returning id) select to_jsonb(changed) from changed',tab) into output using (payload->>'id')::uuid;
   if output is null then raise exception 'WRITE_NOT_ALLOWED'; end if;
  else raise exception 'UNKNOWN_OPERATION'; end if;
 end if;
 return query select output;
end; $$;
commit;
