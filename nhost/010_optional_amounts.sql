-- The per-family contribution and the monthly target become optional.
--
-- Some funds have a fixed amount or target and others do not, so null now means "none".
-- Creating a group no longer needs either; the host or an admin can set or clear them in Fund settings.
-- Existing groups keep their amounts. Amounts that are given must still be above zero.
begin;
set local role postgres;

alter table public.groups alter column contribution drop not null, alter column monthly_target drop not null;

create or replace function public.create_group(p_name text, p_description text, p_category text, p_public boolean, p_start date, p_contribution numeric, p_target numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
  if not private.signed_in() then raise exception 'AUTH_REQUIRED'; end if;
  if p_contribution <= 0 or p_contribution > 999999999 then raise exception 'CONTRIBUTION_INVALID'; end if;
  if p_target <= 0 or p_target > 999999999 then raise exception 'TARGET_INVALID'; end if;
  insert into public.groups(name, description, category, is_public, tracking_start, contribution, monthly_target)
    values (trim(p_name), coalesce(p_description, ''), p_category, coalesce(p_public, false), p_start, round(p_contribution, 2), round(p_target, 2))
    returning id into g;
  insert into public.memberships(group_id, user_id, role) values (g, private.uid(), 'host');
  return g;
end; $$;
commit;
