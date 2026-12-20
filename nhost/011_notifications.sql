-- Notifications for membership, family and money changes.
--
-- Before this, only join requests and their approval or rejection created a notification.
-- Triggers now create them, so every way of making a change is covered:
--   someone joins (invite code or approval)      -> the host and admins
--   a member's family or role changes            -> that member
--   a member is removed                          -> that member
--   a family's contribution is recorded/changed  -> the members of that family
--   a family's expense is added/changed/deleted  -> the members of that family
-- Nobody is notified about their own action.
--
-- Publish the matching app version BEFORE applying this: older versions show every kind they
-- do not know as "Your join request was declined". Existing rows are kept.
begin;
set local role postgres;

-- What the app needs to write the message: names and amounts as they were at that moment, so it
-- still reads correctly after a rename or deletion, or once the person has left the group.
alter table public.notifications add column if not exists data jsonb not null default '{}'::jsonb;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'join_request','approved','rejected',
  'member_joined','family_assigned','family_unassigned','role_changed','member_removed',
  'payment_paid','payment_pending','payment_updated',
  'expense_added','expense_updated','expense_removed'));

-- 1) Helpers. They run as the owner; members cannot call them.
create or replace function private.notify(p_user uuid, p_group uuid, p_kind text, p_data jsonb) returns void
language sql security definer set search_path='' as $$
  insert into public.notifications(user_id, group_id, kind, data)
    select p_user, p_group, p_kind, jsonb_strip_nulls(p_data || jsonb_build_object('group', g.name))
    from public.groups g where g.id = p_group and p_user is distinct from private.uid();
$$;
create or replace function private.notify_admins(p_group uuid, p_kind text, p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform private.notify(m.user_id, p_group, p_kind, p_data)
    from public.memberships m where m.group_id = p_group and m.role in ('admin','host');
end; $$;
create or replace function private.notify_family(p_group uuid, p_family uuid, p_kind text, p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform private.notify(m.user_id, p_group, p_kind, p_data || jsonb_build_object('family', f.name))
    from public.memberships m join public.families f on f.id = m.family_id
    where m.group_id = p_group and m.family_id = p_family;
end; $$;

-- 2) Joining, and changes to someone's family or role.
create or replace function private.notify_membership() returns trigger language plpgsql security definer set search_path='' as $$
declare family_name text;
begin
  select name into family_name from public.families where id = new.family_id;
  if tg_op = 'INSERT' then
    perform private.notify_admins(new.group_id, 'member_joined', jsonb_build_object('family', family_name,
      'person', (select coalesce(nullif(trim(u.display_name), ''), split_part(u.email, '@', 1)) from auth.users u where u.id = new.user_id)));
    return null;
  end if;
  if new.family_id is distinct from old.family_id then
    if new.family_id is null then
      select name into family_name from public.families where id = old.family_id;
      perform private.notify(new.user_id, new.group_id, 'family_unassigned', jsonb_build_object('family', family_name));
    else
      perform private.notify(new.user_id, new.group_id, 'family_assigned', jsonb_build_object('family', family_name));
    end if;
  end if;
  if new.role <> old.role then
    perform private.notify(new.user_id, new.group_id, 'role_changed', jsonb_build_object('role', new.role));
  end if;
  return null;
end; $$;
drop trigger if exists notify_membership on public.memberships;
create trigger notify_membership after insert or update on public.memberships for each row execute function private.notify_membership();

-- 3) Contributions. Recording several months at once makes one notification per family member,
--    with the total and the first and last month, instead of one for every month.
create or replace function private.notify_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare what text; changed integer;
begin
  if tg_op = 'INSERT' or new.status <> old.status then
    what := case new.status when 'paid' then 'payment_paid' else 'payment_pending' end;
  elsif new.status = 'paid' and new.amount <> old.amount then
    what := 'payment_updated';
  else
    return null;
  end if;
  -- now() is when the transaction started, so an equal created_at means the same save.
  update public.notifications n set data = n.data || jsonb_build_object(
      'amount', (n.data->>'amount')::numeric + new.amount,
      'month', least((n.data->>'month')::date, new.month),
      'last_month', greatest((n.data->>'last_month')::date, new.month))
    where n.group_id = new.group_id and n.kind = what and n.created_at = now() and n.data->>'family_id' = new.family_id::text;
  get diagnostics changed = row_count;
  if changed = 0 then
    perform private.notify_family(new.group_id, new.family_id, what,
      jsonb_build_object('family_id', new.family_id, 'amount', new.amount, 'month', new.month, 'last_month', new.month));
  end if;
  return null;
end; $$;
drop trigger if exists notify_payment on public.payments;
create trigger notify_payment after insert or update on public.payments for each row execute function private.notify_payment();

-- 4) Expenses made for a family. Moving one to another family tells both.
create or replace function private.notify_entry() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op <> 'INSERT' and old.family_id is not null and (tg_op = 'DELETE' or new.family_id is distinct from old.family_id) then
    perform private.notify_family(old.group_id, old.family_id, 'expense_removed', jsonb_build_object('purpose', old.purpose, 'amount', old.amount));
  end if;
  if tg_op = 'DELETE' or new.family_id is null then return null; end if;
  if tg_op = 'INSERT' or new.family_id is distinct from old.family_id then
    perform private.notify_family(new.group_id, new.family_id, 'expense_added', jsonb_build_object('purpose', new.purpose, 'amount', new.amount));
  elsif new.amount <> old.amount or new.purpose <> old.purpose then
    perform private.notify_family(new.group_id, new.family_id, 'expense_updated', jsonb_build_object('purpose', new.purpose, 'amount', new.amount));
  end if;
  return null;
end; $$;
drop trigger if exists notify_entry on public.entries;
create trigger notify_entry after insert or update or delete on public.entries for each row execute function private.notify_entry();

revoke all on function private.notify(uuid,uuid,text,jsonb), private.notify_admins(uuid,text,jsonb), private.notify_family(uuid,uuid,text,jsonb),
  private.notify_membership(), private.notify_payment(), private.notify_entry() from public, kollyan_anonymous, kollyan_member;

-- 5) Join requests say who is asking and for which family; the answer names the group.
create or replace function public.request_join(p_group uuid,p_family uuid,p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  perform 1 from public.groups where id=p_group and is_public for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if private.is_member(p_group) then raise exception 'ALREADY_MEMBER'; end if;
  if not exists(select 1 from public.families where id=p_family and group_id=p_group and archived_at is null) then raise exception 'FAMILY_INVALID'; end if;
  insert into public.join_requests(group_id,user_id,family_id,display_name) values(p_group,private.uid(),p_family,trim(p_name));
  perform private.notify_admins(p_group, 'join_request', jsonb_build_object('person', trim(p_name), 'family', (select name from public.families where id=p_family)));
end; $$;
create or replace function public.review_join_request(p_request uuid,p_approve boolean) returns void language plpgsql security definer set search_path='' as $$
declare r public.join_requests;
begin
  select * into r from public.join_requests where id=p_request;
  if not found or not private.is_admin(r.group_id) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=r.group_id for update;
  -- Recheck permissions after acquiring the group lock.
  if not private.is_admin(r.group_id) then raise exception 'ADMIN_ONLY'; end if;
  select * into r from public.join_requests where id=p_request for update;
  if r.status<>'pending' then raise exception 'REQUEST_REVIEWED'; end if;
  if p_approve then
    if not exists(select 1 from public.families where id=r.family_id and archived_at is null) then raise exception 'FAMILY_ARCHIVED'; end if;
    insert into public.memberships(group_id,user_id,family_id) values(r.group_id,r.user_id,r.family_id);
  end if;
  update public.join_requests set status=case when p_approve then 'approved' else 'rejected' end where id=p_request;
  perform private.notify(r.user_id, r.group_id, case when p_approve then 'approved' else 'rejected' end,
    jsonb_build_object('family', (select name from public.families where id=r.family_id)));
end; $$;

-- 6) Tell someone they were removed. Not a trigger: deleting a group also deletes memberships.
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
  perform private.notify(m.user_id, m.group_id, 'member_removed', '{}'::jsonb);
end; $$;

-- 7) Deleting a group clears its notifications last, because deleting its expenses creates some.
create or replace function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_group is null or not private.is_host(p_group) then raise exception 'HOST_ONLY'; end if;
  perform 1 from public.groups where id = p_group for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if not private.is_host(p_group) then raise exception 'HOST_ONLY'; end if;

  delete from public.feed_posts where group_id = p_group;
  delete from public.invitations where group_id = p_group;
  delete from public.join_requests where group_id = p_group;
  delete from public.assets where group_id = p_group;
  delete from public.entries where group_id = p_group;
  delete from public.payments where group_id = p_group;
  delete from public.memberships where group_id = p_group;
  delete from public.families where group_id = p_group;
  delete from public.notifications where group_id = p_group;
  delete from public.groups where id = p_group;
end; $$;
commit;
