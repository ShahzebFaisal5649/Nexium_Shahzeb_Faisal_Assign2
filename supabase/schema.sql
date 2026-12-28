create table if not exists public.summaries (
  id uuid primary key,
  owner text not null,
  source_key text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  unique (owner, source_key)
);
create index if not exists summaries_owner_created on public.summaries (owner, created_at desc);

-- Row level security with no policies: the public anon key can read nothing.
-- Only the server, which holds the service role key, has access.
alter table public.summaries enable row level security;
