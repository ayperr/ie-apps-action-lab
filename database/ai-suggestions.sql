create table public.mint_lab_ai_suggestions (
 id uuid primary key,
 status text not null check (status in ('pending','rejected','processing','finished')),
 created_at timestamptz not null default now(),
 snapshot jsonb not null,
 draft jsonb not null,
 model text not null,
 decision jsonb,
 result jsonb
);
alter table public.mint_lab_ai_suggestions enable row level security;
revoke all on public.mint_lab_ai_suggestions from public, anon, authenticated;
grant select, insert, update on public.mint_lab_ai_suggestions to service_role;
comment on table public.mint_lab_ai_suggestions is 'Server-only reviewed synthetic AI suggestions and explicit approval/rejection receipts. Shared classroom access; actor name is self-reported, not verified identity. No credentials.';
