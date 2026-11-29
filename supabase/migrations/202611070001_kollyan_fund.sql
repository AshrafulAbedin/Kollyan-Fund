-- Initial schema for a NEW Lovable Cloud / Supabase project. No production seed data.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  description text not null default '' check (length(description) <= 500),
  category text not null default 'Residential' check (category in ('Residential','Office','Sports','Club','Religion','Other')),
  is_public boolean not null default false,
  contribution numeric(12,2) not null default 1000 check (contribution > 0),
  monthly_target numeric(12,2) not null default 6000 check (monthly_target > 0),
  base_savings numeric(12,2) not null default 0,
  tracking_start date not null default date_trunc('month', now())::date check (extract(day from tracking_start)=1 and tracking_start >= '2000-01-01'),
  created_at timestamptz not null default now()
);
create table public.families (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  name text not null check (length(trim(name)) between 1 and 100),
  start_month date not null check (extract(day from start_month)=1 and start_month >= '2000-01-01'),
  archived_at date,
  unique(id,group_id)
);
create unique index families_active_name on public.families(group_id,lower(trim(name))) where archived_at is null;
create table public.memberships (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  user_id uuid not null references auth.users(id), family_id uuid,
  role text not null default 'member' check (role in ('member','admin')),
  unique(group_id,user_id), foreign key (family_id,group_id) references public.families(id,group_id)
);
create index memberships_user on public.memberships(user_id,group_id);
create table public.payments (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  family_id uuid not null, month date not null check (extract(day from month)=1),
  amount numeric(12,2) not null default 1000 check (amount > 0),
  paid_on date not null, status text not null check (status in ('paid','pending')),
  foreign key (family_id,group_id) references public.families(id,group_id), unique(family_id,month)
);
create index payments_group_month on public.payments(group_id,month);
create table public.entries (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  kind text not null check(kind in ('expense','addition')),
  purpose text not null check(length(trim(purpose)) between 1 and 160),
  amount numeric(12,2) not null check(amount > 0), occurred_on date not null,
  notes text not null default '' check(length(notes)<=1000), created_at timestamptz not null default now()
);
create index entries_group_date on public.entries(group_id,occurred_on);
create table public.assets (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  kind text not null check(kind in ('document','gallery')),
  title text not null check(length(trim(title)) between 1 and 150), path text unique, url text,
  created_at timestamptz not null default now(),
  check ((path is not null and url is null) or (path is null and url ~ '^https://[^[:space:]]+$' and kind='document')),
  check (path is null or (split_part(path,'/',1)=group_id::text and path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|doc|docx)$')),
  check (kind <> 'gallery' or (path is not null and path ~* '\.(png|jpg|jpeg)$'))
);
create index assets_group_kind on public.assets(group_id,kind);
create table public.join_requests (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  user_id uuid not null references auth.users(id), family_id uuid not null,
  display_name text not null check(length(trim(display_name)) between 1 and 100),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(), foreign key (family_id,group_id) references public.families(id,group_id)
);
create unique index join_requests_pending on public.join_requests(group_id,user_id) where status='pending';
create table public.invitations (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  code text not null unique default replace(gen_random_uuid()::text,'-',''),
  expires_at timestamptz not null, revoked_at timestamptz, used_by uuid references auth.users(id),
  created_at timestamptz not null default now(), check(expires_at between created_at + interval '5 minutes' and created_at + interval '24 hours')
);
create index invitations_group on public.invitations(group_id);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
  group_id uuid not null references public.groups(id), kind text not null check(kind in ('join_request','approved','rejected')),
  is_read boolean not null default false, created_at timestamptz not null default now()
);
create index notifications_user_read on public.notifications(user_id,is_read,created_at desc);
create table public.social_profiles (
  user_id uuid primary key references auth.users(id),
  display_name text not null check(length(trim(display_name)) between 1 and 80),
  facebook text not null default '' check(length(facebook)<=50 and facebook ~ '^[a-zA-Z0-9._-]*$'),
  instagram text not null default '' check(length(instagram)<=50 and instagram ~ '^[a-zA-Z0-9._-]*$'),
  x text not null default '' check(length(x)<=50 and x ~ '^[a-zA-Z0-9._-]*$'),
  repost_permission boolean not null default false,
  person_only_filter boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.feed_posts (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id),
  user_id uuid not null references auth.users(id),
  author_name text not null check(length(trim(author_name)) between 1 and 80),
  family_name text not null default '' check(length(family_name)<=100),
  caption text not null check(length(trim(caption)) between 1 and 180),
  path text unique, image_url text,
  source text not null default 'direct' check(source in ('direct','facebook','instagram','x')),
  has_person boolean not null default true,
  created_at timestamptz not null default now(),
  check((path is not null and image_url is null) or (path is null and image_url ~ '^https://[^[:space:]]+$')),
  check(path is null or (split_part(path,'/',1)=group_id::text and path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|jpeg)$')),
  check(source='direct' or has_person=true)
);
create index feed_posts_group_created on public.feed_posts(group_id,created_at desc);

-- Protected membership data is the only authorization source. Never trust profile metadata.
create function private.signed_in() returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false;
$$;
create function private.is_member(g uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.signed_in() and exists(select 1 from public.memberships where group_id=g and user_id=auth.uid());
$$;
create function private.is_admin(g uuid) returns boolean language sql stable security definer set search_path='' as $$
  select private.signed_in() and exists(select 1 from public.memberships where group_id=g and user_id=auth.uid() and role='admin');
$$;
revoke all on function private.signed_in(),private.is_member(uuid),private.is_admin(uuid) from public,anon;
grant execute on function private.signed_in(),private.is_member(uuid),private.is_admin(uuid) to authenticated;

alter table public.groups enable row level security;
alter table public.families enable row level security;
alter table public.memberships enable row level security;
alter table public.payments enable row level security;
alter table public.entries enable row level security;
alter table public.assets enable row level security;
alter table public.join_requests enable row level security;
alter table public.invitations enable row level security;
alter table public.notifications enable row level security;
alter table public.social_profiles enable row level security;
alter table public.feed_posts enable row level security;
revoke all on public.groups,public.families,public.memberships,public.payments,public.entries,public.assets,public.join_requests,public.invitations,public.notifications,public.social_profiles,public.feed_posts from anon,authenticated;
grant select on public.groups,public.families,public.memberships,public.payments,public.entries,public.assets,public.join_requests,public.invitations,public.notifications,public.social_profiles,public.feed_posts to authenticated;
grant update(name,description,category,is_public,contribution,monthly_target,base_savings) on public.groups to authenticated;
grant insert(group_id,name,start_month,archived_at),update(name) on public.families to authenticated;
grant insert(group_id,family_id,month,amount,paid_on,status),update(amount,paid_on,status) on public.payments to authenticated;
grant insert(group_id,kind,purpose,amount,occurred_on,notes),update(kind,purpose,amount,occurred_on,notes),delete on public.entries to authenticated;
grant insert(group_id,kind,title,path,url),delete on public.assets to authenticated;
grant update(revoked_at) on public.invitations to authenticated;
grant insert(user_id,display_name,facebook,instagram,x,repost_permission,person_only_filter),update(display_name,facebook,instagram,x,repost_permission,person_only_filter,updated_at) on public.social_profiles to authenticated;
grant insert(group_id,user_id,author_name,family_name,caption,path,image_url,source,has_person),delete on public.feed_posts to authenticated;

create policy groups_read on public.groups for select to authenticated using(private.is_member(id));
create policy groups_admin_update on public.groups for update to authenticated using(private.is_admin(id)) with check(private.is_admin(id));
create policy memberships_read on public.memberships for select to authenticated using(private.is_member(group_id));
create policy families_read on public.families for select to authenticated using(private.is_member(group_id));
create policy families_insert on public.families for insert to authenticated with check(private.is_admin(group_id) and archived_at is null);
create policy families_update on public.families for update to authenticated using(private.is_admin(group_id)) with check(private.is_admin(group_id));
create policy payments_read on public.payments for select to authenticated using(private.is_member(group_id));
create policy payments_insert on public.payments for insert to authenticated with check(private.is_admin(group_id));
create policy payments_update on public.payments for update to authenticated using(private.is_admin(group_id)) with check(private.is_admin(group_id));
create policy entries_read on public.entries for select to authenticated using(private.is_member(group_id));
create policy entries_insert on public.entries for insert to authenticated with check(private.is_admin(group_id));
create policy entries_update on public.entries for update to authenticated using(private.is_admin(group_id)) with check(private.is_admin(group_id));
create policy entries_delete on public.entries for delete to authenticated using(private.is_admin(group_id));
create policy assets_read on public.assets for select to authenticated using(private.is_member(group_id));
create policy assets_insert on public.assets for insert to authenticated with check(private.is_admin(group_id));
create policy assets_delete on public.assets for delete to authenticated using(private.is_admin(group_id));
create policy requests_read on public.join_requests for select to authenticated using(private.signed_in() and (user_id=auth.uid() or private.is_admin(group_id)));
create policy invitations_read on public.invitations for select to authenticated using(private.is_admin(group_id));
create policy invitations_revoke on public.invitations for update to authenticated using(private.is_admin(group_id)) with check(private.is_admin(group_id) and revoked_at is not null);
create policy notifications_read on public.notifications for select to authenticated using(private.signed_in() and user_id=auth.uid());
create policy social_profiles_read on public.social_profiles for select to authenticated using(private.signed_in() and (user_id=auth.uid() or exists(select 1 from public.memberships m1 join public.memberships m2 on m1.group_id=m2.group_id where m1.user_id=auth.uid() and m2.user_id=public.social_profiles.user_id)));
create policy social_profiles_insert on public.social_profiles for insert to authenticated with check(private.signed_in() and user_id=auth.uid());
create policy social_profiles_update on public.social_profiles for update to authenticated using(private.signed_in() and user_id=auth.uid()) with check(private.signed_in() and user_id=auth.uid());
create policy feed_posts_read on public.feed_posts for select to authenticated using(private.is_member(group_id));
create policy feed_posts_insert on public.feed_posts for insert to authenticated with check(private.is_member(group_id) and user_id=auth.uid());
create policy feed_posts_delete on public.feed_posts for delete to authenticated using(private.signed_in() and (user_id=auth.uid() or private.is_admin(group_id)));

create function private.check_feed_post() returns trigger language plpgsql security definer set search_path='' as $$
declare sp public.social_profiles;
begin
  if new.source <> 'direct' then
    select * into sp from public.social_profiles where user_id=new.user_id;
    if not found or not sp.repost_permission then raise exception 'FEED_PERMISSION_REQUIRED'; end if;
    if (new.source='facebook' and sp.facebook='') or (new.source='instagram' and sp.instagram='') or (new.source='x' and sp.x='') then
      raise exception 'PLATFORM_NOT_LINKED';
    end if;
    if sp.person_only_filter and not new.has_person then raise exception 'FEED_PERSON_REQUIRED'; end if;
  end if;
  return new;
end; $$;
create trigger enforce_feed_post_rules before insert on public.feed_posts for each row execute function private.check_feed_post();

-- Payment ordering is serialized per family, including reversals, to prevent races.
create function private.check_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare f public.families; g public.groups; first_due date;
begin
  select * into f from public.families where id=new.family_id and group_id=new.group_id for update;
  if not found then raise exception 'FAMILY_INVALID'; end if;
  select * into g from public.groups where id=new.group_id;
  if new.month < greatest(f.start_month,g.tracking_start) then raise exception 'BEFORE_START'; end if;
  if f.archived_at is not null and new.month > date_trunc('month',f.archived_at)::date then raise exception 'FAMILY_ARCHIVED'; end if;
  if new.month > (date_trunc('month',now() at time zone 'Asia/Dhaka') + interval '24 months')::date or new.paid_on > (now() at time zone 'Asia/Dhaka')::date then raise exception 'FUTURE_PAYMENT'; end if;
  if new.status='paid' then
    select d::date into first_due from generate_series(greatest(f.start_month,g.tracking_start)::timestamp,(new.month-interval '1 month')::timestamp,interval '1 month') d
    where not exists(select 1 from public.payments p where p.family_id=f.id and p.month=d::date and p.status='paid') order by d limit 1;
    if first_due is not null then raise exception 'OVERDUE_FIRST: %',first_due; end if;
  elsif exists(select 1 from public.payments where family_id=f.id and month>new.month and status='paid') then
    raise exception 'LATER_PAYMENT_EXISTS';
  end if;
  return new;
end; $$;
create trigger enforce_payment_order before insert or update on public.payments for each row execute function private.check_payment();

create function public.create_group(p_name text,p_description text,p_category text,p_public boolean,p_start date) returns uuid language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  insert into public.groups(name,description,category,is_public,tracking_start) values(trim(p_name),p_description,p_category,p_public,p_start) returning id into g;
  insert into public.memberships(group_id,user_id,role) values(g,auth.uid(),'admin');
  return g;
end; $$;
create function public.discover_groups(p_search text default '',p_category text default 'all') returns table(id uuid,name text,category text,description text) language plpgsql stable security definer set search_path='' as $$
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  return query select g.id,g.name,g.category,g.description from public.groups g where g.is_public and (p_category='all' or g.category=p_category) and g.name ilike '%'||left(p_search,100)||'%' order by g.name,g.id limit 100;
end; $$;
-- Minimal family labels are exposed only in the explicit public-group join flow.
create function public.join_family_options(p_group uuid) returns table(id uuid,name text) language plpgsql stable security definer set search_path='' as $$
begin
  if not private.signed_in() or not exists(select 1 from public.groups where id=p_group and is_public) then raise exception 'GROUP_UNAVAILABLE'; end if;
  return query select f.id,f.name from public.families f where f.group_id=p_group and f.archived_at is null order by f.name;
end; $$;
create function public.request_join(p_group uuid,p_family uuid,p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  perform 1 from public.groups where id=p_group and is_public for update;
  if not found then raise exception 'GROUP_UNAVAILABLE'; end if;
  if private.is_member(p_group) then raise exception 'ALREADY_MEMBER'; end if;
  if not exists(select 1 from public.families where id=p_family and group_id=p_group and archived_at is null) then raise exception 'FAMILY_INVALID'; end if;
  insert into public.join_requests(group_id,user_id,family_id,display_name) values(p_group,auth.uid(),p_family,trim(p_name));
  insert into public.notifications(user_id,group_id,kind) select user_id,p_group,'join_request' from public.memberships where group_id=p_group and role='admin';
end; $$;
create function public.review_join_request(p_request uuid,p_approve boolean) returns void language plpgsql security definer set search_path='' as $$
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
  insert into public.notifications(user_id,group_id,kind) values(r.user_id,r.group_id,case when p_approve then 'approved' else 'rejected' end);
end; $$;
create function public.create_invitation(p_group uuid,p_minutes integer) returns text language plpgsql security definer set search_path='' as $$
declare token text; stamp timestamptz:=clock_timestamp();
begin
  if not private.is_admin(p_group) then raise exception 'ADMIN_ONLY'; end if;
  if p_minutes<5 or p_minutes>1440 then raise exception 'INVALID_EXPIRY'; end if;
  insert into public.invitations(group_id,expires_at,created_at) values(p_group,stamp+make_interval(mins=>p_minutes),stamp) returning code into token;
  return token;
end; $$;
create function public.accept_invitation(p_code text) returns uuid language plpgsql security definer set search_path='' as $$
declare i public.invitations;
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  select * into i from public.invitations where code=p_code for update;
  if not found or i.revoked_at is not null or i.used_by is not null or i.expires_at<=clock_timestamp() then raise exception 'INVITE_INVALID'; end if;
  if private.is_member(i.group_id) then raise exception 'ALREADY_MEMBER'; end if;
  insert into public.memberships(group_id,user_id) values(i.group_id,auth.uid());
  update public.invitations set used_by=auth.uid(),revoked_at=clock_timestamp() where id=i.id;
  return i.group_id;
end; $$;
create function public.update_membership(p_membership uuid,p_family uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id=p_membership;
  if not found or not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=m.group_id for update;
  if not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  select * into m from public.memberships where id=p_membership for update;
  if p_role not in ('member','admin') then raise exception 'ROLE_INVALID'; end if;
  if p_family is not null and not exists(select 1 from public.families where id=p_family and group_id=m.group_id and archived_at is null) then raise exception 'FAMILY_INVALID'; end if;
  if m.role='admin' and p_role<>'admin' and (select count(*) from public.memberships where group_id=m.group_id and role='admin')<=1 then raise exception 'LAST_ADMIN'; end if;
  update public.memberships set family_id=p_family,role=p_role where id=p_membership;
end; $$;
create function public.remove_membership(p_membership uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id=p_membership;
  if not found or not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=m.group_id for update;
  if not private.is_admin(m.group_id) then raise exception 'ADMIN_ONLY'; end if;
  select * into m from public.memberships where id=p_membership for update;
  if m.user_id=auth.uid() then raise exception 'SELF_REMOVAL_BLOCKED'; end if;
  if m.role='admin' and (select count(*) from public.memberships where group_id=m.group_id and role='admin')<=1 then raise exception 'LAST_ADMIN'; end if;
  delete from public.memberships where id=p_membership;
end; $$;
create function public.archive_family(p_family uuid) returns void language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
  select group_id into g from public.families where id=p_family;
  if g is null or not private.is_admin(g) then raise exception 'ADMIN_ONLY'; end if;
  perform 1 from public.groups where id=g for update;
  perform 1 from public.families where id=p_family for update;
  if not private.is_admin(g) then raise exception 'ADMIN_ONLY'; end if;
  if exists(select 1 from public.memberships where family_id=p_family) then raise exception 'FAMILY_HAS_MEMBERS'; end if;
  update public.families set archived_at=(clock_timestamp() at time zone 'Asia/Dhaka')::date where id=p_family and archived_at is null;
end; $$;
create function public.mark_notifications_read() returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  update public.notifications set is_read=true where user_id=auth.uid() and not is_read;
end; $$;
create function public.authorize_annual_report(p_group uuid,p_year integer) returns boolean language plpgsql stable security definer set search_path='' as $$
declare start_date date; end_date date; g public.groups;
begin
  if not private.is_member(p_group) then raise exception 'AUTH_REQUIRED'; end if;
  if p_year<2000 or p_year>=extract(year from now() at time zone 'Asia/Dhaka') then raise exception 'ANNUAL_LOCKED'; end if;
  start_date:=make_date(p_year,1,1); end_date:=make_date(p_year,12,1);
  select * into g from public.groups where id=p_group;
  if g.tracking_start>end_date or not exists(select 1 from public.families where group_id=p_group and start_month<=end_date and (archived_at is null or archived_at>=start_date)) then raise exception 'ANNUAL_LOCKED'; end if;
  if exists(select 1 from public.families f cross join lateral generate_series(greatest(start_date,f.start_month,g.tracking_start)::timestamp,least(end_date,coalesce(date_trunc('month',f.archived_at)::date,end_date))::timestamp,interval '1 month') d
    where f.group_id=p_group and not exists(select 1 from public.payments p where p.family_id=f.id and p.month=d::date and p.status='paid')) then raise exception 'ANNUAL_LOCKED'; end if;
  return true;
end; $$;

-- Revoke PostgreSQL's implicit PUBLIC function execution for every new RPC.
revoke all on function public.create_group(text,text,text,boolean,date), public.discover_groups(text,text), public.join_family_options(uuid), public.request_join(uuid,uuid,text), public.review_join_request(uuid,boolean), public.create_invitation(uuid,integer), public.accept_invitation(text), public.update_membership(uuid,uuid,text), public.remove_membership(uuid), public.archive_family(uuid), public.mark_notifications_read(), public.authorize_annual_report(uuid,integer), private.check_payment(), private.check_feed_post() from public,anon,authenticated;
grant execute on function public.create_group(text,text,text,boolean,date), public.discover_groups(text,text), public.join_family_options(uuid), public.request_join(uuid,uuid,text), public.review_join_request(uuid,boolean), public.create_invitation(uuid,integer), public.accept_invitation(text), public.update_membership(uuid,uuid,text), public.remove_membership(uuid), public.archive_family(uuid), public.mark_notifications_read(), public.authorize_annual_report(uuid,integer) to authenticated;

-- Private storage, scoped by the first path segment (group ID).
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('group-files','group-files',false,10485760,array['application/pdf','image/png','image/jpeg','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
create policy group_files_read on storage.objects for select to authenticated using(bucket_id='group-files' and (exists(select 1 from public.assets a where a.path=storage.objects.name and private.is_member(a.group_id)) or exists(select 1 from public.feed_posts fp where fp.path=storage.objects.name and private.is_member(fp.group_id)) or exists(select 1 from public.groups g where g.id::text=split_part(storage.objects.name,'/',1) and private.is_admin(g.id))));
create policy group_files_upload on storage.objects for insert to authenticated with check(bucket_id='group-files' and exists(select 1 from public.groups g where g.id::text=split_part(storage.objects.name,'/',1) and private.is_admin(g.id)) and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|doc|docx)$');
create policy group_files_delete on storage.objects for delete to authenticated using(bucket_id='group-files' and exists(select 1 from public.groups g where g.id::text=split_part(storage.objects.name,'/',1) and private.is_admin(g.id)));

-- Supabase delivers these changes through the same RLS policies.
do $$ declare tab text; begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    foreach tab in array array['groups','memberships','families','payments','entries','assets','join_requests','invitations','notifications','social_profiles','feed_posts'] loop
      if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=tab) then
        execute format('alter publication supabase_realtime add table public.%I',tab);
      end if;
    end loop;
  end if;
end $$;
commit;
