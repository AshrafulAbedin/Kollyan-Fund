begin;
alter table public.entries add column if not exists family_id uuid;
alter table public.entries add constraint entries_family_group_fk
  foreign key (family_id, group_id) references public.families(id, group_id);
alter table public.entries add constraint entries_expense_family_check
  check (family_id is null or kind = 'expense');
create index entries_family_date on public.entries(group_id, family_id, occurred_on);
grant insert(family_id), update(family_id) on public.entries to kollyan_member;
commit;
