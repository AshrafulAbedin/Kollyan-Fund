-- Google sign-in accounts and browser sessions, used only by the Worker.
-- Session tokens are stored as SHA-256 hashes: a database leak does not reveal live sessions.
begin;
create table if not exists auth.accounts (
  provider text not null check (provider in ('google')),
  provider_user_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (provider, provider_user_id)
);
create index if not exists accounts_user on auth.accounts(user_id);
create table if not exists auth.sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user on auth.sessions(user_id);
create index if not exists sessions_expiry on auth.sessions(expires_at);
commit;
