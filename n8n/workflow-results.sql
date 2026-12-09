create table public.mint_lab_workflow_results (
  id uuid primary key default gen_random_uuid(),
  owner_scope text not null check (owner_scope = 'mint-classroom-owner'),
  request_id uuid not null unique,
  source_record_id text not null references public.mint_lab_departures(id),
  status text not null check (status in ('ready','needs_info')),
  rule_id text not null check (rule_id = 'R1'),
  reason text not null check (char_length(reason) between 8 and 600),
  question text,
  supporting_field text not null,
  supporting_value text not null,
  guide_version text not null,
  guide_hash text not null,
  source_snapshot jsonb not null,
  execution_id text not null,
  result_fingerprint text not null,
  created_at timestamptz not null default now(),
  constraint workflow_question_matches_status check ((status='ready' and question is null) or (status='needs_info' and question is not null and char_length(question) between 2 and 300))
);
create index mint_lab_workflow_results_owner_created on public.mint_lab_workflow_results(owner_scope,created_at desc);
alter table public.mint_lab_workflow_results enable row level security;
alter table public.mint_lab_workflow_results force row level security;
revoke all on table public.mint_lab_workflow_results from public,anon,authenticated,service_role;
grant select,insert on table public.mint_lab_workflow_results to service_role;
comment on table public.mint_lab_workflow_results is 'Synthetic single-owner classroom assessments. Anonymous and normal authenticated clients have no access. App lab-session read gateway and n8n fixed-purpose header-auth write gateway use the server service role. Shared phrase is not individual SSO.';
