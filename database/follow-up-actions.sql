-- Separate classroom action ledger. No booking, inventory or policy data changes.
create table public.mint_lab_action_requests (
  request_id uuid primary key,
  provider text not null check (provider in ('github','trello')),
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  action jsonb not null,
  destination jsonb not null,
  result jsonb,
  created_at timestamptz not null default now()
);
alter table public.mint_lab_action_requests enable row level security;
revoke all on public.mint_lab_action_requests from public, anon, authenticated;
grant select, insert, update on public.mint_lab_action_requests to service_role;
comment on table public.mint_lab_action_requests is
  'Server-only request identity and reviewed synthetic follow-up context. No provider credentials. Pending/unknown requests are never automatically retried.';
