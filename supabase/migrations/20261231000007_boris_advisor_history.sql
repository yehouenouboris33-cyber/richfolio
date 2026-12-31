create table public.advisor_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  observed_at timestamptz not null,
  pair text not null check (pair ~ '^[A-Z0-9]{3,20}$'),
  source_decision text not null check (source_decision in ('STRONG BUY', 'BUY', 'HOLD', 'WAIT', 'NO TRADE')),
  advisory_action text not null check (advisory_action in ('BUY', 'WAIT', 'NO TRADE')),
  score numeric(5,2) not null check (score between 0 and 100),
  data_quality numeric(5,2) not null check (data_quality between 0 and 100),
  false_signal_risk numeric(5,2) not null check (false_signal_risk between 0 and 100),
  recommended_amount_usd numeric(14,2) not null default 0 check (recommended_amount_usd >= 0),
  approved_by_risk_engine boolean not null default false,
  agents jsonb not null default '{}'::jsonb,
  reasons text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index advisor_history_user_observed_idx
  on public.advisor_history (user_id, observed_at desc, created_at desc);

alter table public.advisor_history enable row level security;
revoke all on public.advisor_history from anon, authenticated;
grant select on public.advisor_history to authenticated;
grant select, insert, update, delete on public.advisor_history to service_role;

create policy "users read own advisor history"
  on public.advisor_history for select to authenticated
  using (user_id = (select auth.uid()));

create function public.prune_advisor_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':advisor-history', 0));
  delete from public.advisor_history h
   where h.user_id = new.user_id
     and h.id not in (
       select id from public.advisor_history
        where user_id = new.user_id
        order by observed_at desc, created_at desc
        limit 500
     );
  return new;
end $$;

revoke execute on function public.prune_advisor_history() from public, anon, authenticated;
create trigger advisor_history_retention
  after insert on public.advisor_history
  for each row execute function public.prune_advisor_history();
