-- The baseline: the heartbeat that keeps a free project awake, as in the family's baselines. The extension's
-- own records (tracking, price history, basket, verdicts, settings) arrive with the sync, in migrations of
-- their own after this one (docs/BACKLOG.md).

begin;

-- The free plan pauses a project after about seven days without traffic. `.github/workflows/keepalive.yml`
-- upserts and reads this one row with the service-role key. It is not user data and has no owner column, so no
-- client role may touch it.
create table public.keep_alive (
  id int primary key,
  pinged_at timestamptz not null default now()
);

alter table public.keep_alive enable row level security;
create policy keep_alive_service_role on public.keep_alive for all to service_role using (true) with check (true);

revoke all on table public.keep_alive from anon, authenticated;
grant all on table public.keep_alive to service_role;

commit;
