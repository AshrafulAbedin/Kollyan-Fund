begin;
set local role postgres;
alter table public.groups add column if not exists location text not null default '';
alter table public.groups drop constraint if exists groups_location_check;
alter table public.groups add constraint groups_location_check check (length(location) <= 1000);
grant update(location) on public.groups to kollyan_member;
commit;
