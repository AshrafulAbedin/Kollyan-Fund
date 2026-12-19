-- Host role and host-chosen amounts.
--
-- Roles per group:
--   host   the person who created the group (exactly one). Everything an admin can do, plus
--          promoting and demoting admins, removing admins, handing over the host role and
--          deleting the group. The host cannot be demoted or removed; they hand the role over.
--   admin  manages money, families, files, invite codes, join requests and members.
--   member read access.
--
-- New groups no longer get a fixed contribution (1000) and monthly target (6000):
-- create_group now takes both, and the column defaults are gone.
begin;
set local role postgres;

-- 1) The role column accepts 'host', and a group has at most one host.
alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships add constraint memberships_role_check check (role in ('member','admin','host'));
create unique index if not exists memberships_one_host on public.memberships(group_id) where role = 'host';

-- Existing groups: the creator was never recorded, so one admin per group becomes host.
-- In a group with a single admin that is the creator; with several, the host can hand the role over.
update public.memberships set role = 'host'
  where id in (select distinct on (group_id) id from public.memberships
    where role = 'admin' and group_id not in (select group_id from public.memberships where role = 'host')
    order by group_id, id);

-- 2) Hosts keep every admin permission (RLS policies and RPCs all go through is_admin).
create or replace function private.is_admin(g uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.signed_in() and exists(select 1 from public.memberships where group_id=g and user_id=private.uid() and role in ('admin','host'));
$$;
create or replace function private.is_host(g uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.signed_in() and exists(select 1 from public.memberships where group_id=g and user_id=private.uid() and role='host');
$$;
revoke all on function private.is_host(uuid) from public, kollyan_anonymous;
grant execute on function private.is_host(uuid) to kollyan_member;

-- 3) No fixed amounts: the host sets them when creating the group.
alter table public.groups alter column contribution drop default, alter column monthly_target drop default;

drop function if exists public.create_group(text,text,text,boolean,date);
create function public.create_group(p_name text, p_description text, p_category text, p_public boolean, p_start date, p_contribution numeric, p_target numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  if p_contribution is null or p_contribution <= 0 or p_contribution > 999999999 then raise exception 'CONTRIBUTION_INVALID'; end if;
  if p_target is null or p_target <= 0 or p_target > 999999999 then raise exception 'TARGET_INVALID'; end if;
  insert into public.groups(name, description, category, is_public, tracking_start, contribution, monthly_target)
    values (trim(p_name), coalesce(p_description, ''), p_category, coalesce(p_public, false), p_start, round(p_contribution, 2), round(p_target, 2))
    returning id into g;
  insert into public.memberships(group_id, user_id, role) values (g, private.uid(), 'host');
  return g;
end; $$;

-- 4) Join requests notify the host as well as admins.
create or replace function public.request_join(p_group uuid,p_family uuid,p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  perform 1 from public.groups where id=p_group and is_public for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if private.is_member(p_group) then raise exception 'ALREADY_MEMBER'; end if;
  if not exists(select 1 from public.families where id=p_family and group_id=p_group and archived_at is null) then raise exception 'FAMILY_INVALID'; end if;
  insert into public.join_requests(group_id,user_id,family_id,display_name) values(p_group,private.uid(),p_family,trim(p_name));
  insert into public.notifications(user_id,group_id,kind) select user_id,p_group,'join_request' from public.memberships where group_id=p_group and role in ('admin','host');
end; $$;

-- 5) Admins assign families; only the host changes roles. The host role moves only through transfer_host.
create or replace function public.update_membership(p_membership uuid,p_family uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id=p_membership;
  if not found or not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=m.group_id for update;
  if not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  select * into m from public.memberships where id=p_membership for update;
  if p_role is null or p_role not in ('member','admin','host') then raise exception 'ROLE_INVALID'; end if;
  if p_role <> m.role then
    if m.role = 'host' or p_role = 'host' then raise exception 'HOST_PROTECTED'; end if;
    if not private.is_host(m.group_id) then raise exception 'HOST_ONLY'; end if;
  end if;
  if p_family is not null and not exists(select 1 from public.families where id=p_family and group_id=m.group_id and archived_at is null) then raise exception 'FAMILY_INVALID'; end if;
  update public.memberships set family_id=p_family,role=p_role where id=p_membership;
end; $$;

-- 6) Admins remove members; only the host removes admins; nobody removes the host.
create or replace function public.remove_membership(p_membership uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id=p_membership;
  if not found or not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=m.group_id for update;
  if not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  select * into m from public.memberships where id=p_membership for update;
  if m.user_id=private.uid() then raise exception 'SELF_REMOVAL_BLOCKED'; end if;
  if m.role='host' then raise exception 'HOST_PROTECTED'; end if;
  if m.role='admin' and not private.is_host(m.group_id) then raise exception 'HOST_ONLY'; end if;
  delete from public.memberships where id=p_membership;
end; $$;

-- 7) The host hands the role to another member, and stays on as an admin.
create or replace function public.transfer_host(p_membership uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id=p_membership;
  if not found or not private.is_host(m.group_id) then raise exception 'HOST_ONLY'; end if;
  perform 1 from public.groups where id=m.group_id for update;
  if not private.is_host(m.group_id) then raise exception 'HOST_ONLY'; end if;
  select * into m from public.memberships where id=p_membership for update;
  if m.user_id=private.uid() then raise exception 'ALREADY_HOST'; end if;
  update public.memberships set role='admin' where group_id=m.group_id and role='host';
  update public.memberships set role='host' where id=m.id;
end; $$;

-- 8) Only the host deletes the group.
create or replace function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_group is null or not private.is_host(p_group) then raise exception 'HOST_ONLY'; end if;
  perform 1 from public.groups where id = p_group for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if not private.is_host(p_group) then raise exception 'HOST_ONLY'; end if;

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

revoke all on function public.create_group(text,text,text,boolean,date,numeric,numeric), public.transfer_host(uuid) from public, kollyan_anonymous;
grant execute on function public.create_group(text,text,text,boolean,date,numeric,numeric), public.transfer_host(uuid) to kollyan_member;

-- 9) Gateway: new create_group arguments and transfer_host.
create or replace function public.kollyan_api(operation text, payload jsonb, hasura_session json)
returns setof public.kollyan_api_result language plpgsql volatile security definer set search_path='' as $$
declare tab text:=payload->>'table'; vals jsonb:=payload->'values'; output jsonb; columns_sql text; values_sql text; updates_sql text; k text;
begin
 if coalesce(hasura_session->>'x-hasura-role','') <> 'user' or nullif(hasura_session->>'x-hasura-user-id','') is null then raise exception 'AUTH_REQUIRED'; end if;
 perform set_config('kollyan.claims',jsonb_build_object('sub',(hasura_session->>'x-hasura-user-id')::uuid,'is_anonymous',false)::text,true);
 if operation='rpc' then
  case payload->>'name'
   when 'create_group' then execute 'select to_jsonb(public.create_group(($1->''args''->>''p_name'')::text,($1->''args''->>''p_description'')::text,($1->''args''->>''p_category'')::text,($1->''args''->>''p_public'')::boolean,($1->''args''->>''p_start'')::date,($1->''args''->>''p_contribution'')::numeric,($1->''args''->>''p_target'')::numeric))' into output using payload;
   when 'delete_group' then execute 'select to_jsonb(public.delete_group(($1->''args''->>''p_group'')::uuid))' into output using payload;
   when 'transfer_host' then execute 'select to_jsonb(public.transfer_host(($1->''args''->>''p_membership'')::uuid))' into output using payload;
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
