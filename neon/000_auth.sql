-- Neon replacement for the part of Nhost's auth schema the app references.
-- User ids are kept from Nhost so every membership, payment and post stays attached.
-- Sign-in (phase 2) will store its accounts and sessions next to this table.
begin;
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_verified boolean not null default false,
  display_name text not null default '',
  avatar_url text not null default '',
  disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on schema auth from public;
commit;
