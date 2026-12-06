-- Shareable invite codes.
-- An admin generates a short code (e.g. 7KQ4-X9PT) that stays valid for 1 hour,
-- 24 hours or 7 days. Anyone signed in who pastes it joins the group, until the
-- code expires or an admin revokes it. A group has at most one active code:
-- generating a new one retires the previous one. Codes are never issued twice.
begin;
set local role postgres;

-- Registry of every code ever issued. Rows are never deleted (deleting a group
-- does not touch this table), so a code can never be issued a second time.
create table if not exists private.issued_invite_codes (
  code text primary key,
  issued_at timestamptz not null default now()
);
revoke all on private.issued_invite_codes from public, kollyan_anonymous, kollyan_member;
insert into private.issued_invite_codes(code) select code from public.invitations on conflict do nothing;

-- Codes are now multi-use: count joins instead of closing the code on first use.
alter table public.invitations add column if not exists use_count integer not null default 0;
alter table public.invitations drop constraint if exists invitations_use_count_check;
alter table public.invitations add constraint invitations_use_count_check check (use_count >= 0);
alter table public.invitations alter column code drop default;

-- One active code per group: keep each group's newest active invitation, retire the rest.
update public.invitations set revoked_at = now()
  where id in (select id from (select id, row_number() over (partition by group_id order by created_at desc, id desc) as n
    from public.invitations where revoked_at is null and expires_at > now()) ranked where n > 1);

-- Replace the old 5-minute..24-hour window with "after creation, at most 7 days".
do $$ declare c text; begin
  for c in select conname from pg_constraint
    where conrelid = 'public.invitations'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%expires_at%'
  loop execute format('alter table public.invitations drop constraint %I', c); end loop;
end $$;
alter table public.invitations add constraint invitations_time_frame
  check (expires_at > created_at and expires_at <= created_at + interval '7 days');

-- 8 characters, letters and numbers, from a 32-character alphabet without look-alikes
-- (no 0/O, 1/I), using PostgreSQL's strong random source. Every code contains at least
-- one letter and one number: about 9 x 10^11 possible codes.
create or replace function private.new_invite_code() returns text language plpgsql volatile set search_path='' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  random_bytes bytea; candidate text; idx integer;
begin
  loop
    random_bytes := uuid_send(gen_random_uuid());
    candidate := '';
    -- Byte 6 holds the UUID version bits, so it is skipped.
    foreach idx in array array[0,1,2,3,4,5,7,9] loop
      candidate := candidate || substr(alphabet, (get_byte(random_bytes, idx) % 32) + 1, 1);
    end loop;
    if candidate !~ '[0-9]' or candidate !~ '[A-Z]' then continue; end if;
    begin
      insert into private.issued_invite_codes(code) values (candidate);
      return candidate;
    exception when unique_violation then
      null; -- Already issued at some point: draw another.
    end;
  end loop;
end; $$;

-- Accept pasted input with spaces, dashes or lower case.
create or replace function private.normalize_invite_code(p_code text) returns text language sql immutable set search_path='' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;
revoke all on function private.new_invite_code(), private.normalize_invite_code(text) from public, kollyan_anonymous, kollyan_member;

create or replace function public.create_invitation(p_group uuid, p_minutes integer) returns text
language plpgsql security definer set search_path='' as $$
declare token text; stamp timestamptz := clock_timestamp();
begin
  if not private.is_admin(p_group) then raise exception 'ADMIN_ONLY'; end if;
  if p_minutes is null or p_minutes not in (60, 1440, 10080) then raise exception 'INVALID_EXPIRY'; end if;
  -- One active code per group: lock the group so two admins can't both create one,
  -- then retire whatever code is currently active.
  perform 1 from public.groups where id = p_group for update;
  update public.invitations set revoked_at = stamp
    where group_id = p_group and revoked_at is null and expires_at > stamp;
  token := private.new_invite_code();
  insert into public.invitations(group_id, code, expires_at, created_at)
    values (p_group, token, stamp + make_interval(mins => p_minutes), stamp);
  return token;
end; $$;

create or replace function public.accept_invitation(p_code text) returns uuid
language plpgsql security definer set search_path='' as $$
declare i public.invitations; normalized text := private.normalize_invite_code(p_code);
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  if length(normalized) not between 8 and 32 then raise exception 'INVITE_INVALID'; end if;
  -- Older invitations used lower-case hexadecimal codes.
  select * into i from public.invitations where code in (normalized, lower(normalized)) for update;
  if not found or i.revoked_at is not null or i.expires_at <= clock_timestamp() then raise exception 'INVITE_INVALID'; end if;
  if private.is_member(i.group_id) then raise exception 'ALREADY_MEMBER'; end if;
  insert into public.memberships(group_id, user_id) values (i.group_id, private.uid());
  update public.invitations set use_count = use_count + 1 where id = i.id;
  return i.group_id;
end; $$;
revoke all on function public.create_invitation(uuid, integer), public.accept_invitation(text) from public, kollyan_anonymous;
grant execute on function public.create_invitation(uuid, integer), public.accept_invitation(text) to kollyan_member;
commit;
