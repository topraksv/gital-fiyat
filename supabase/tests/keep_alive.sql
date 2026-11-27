-- The heartbeat's row is the service role's alone: no client role reads or writes it.
begin;

set local search_path = extensions, public, pg_catalog;

select extensions.plan(4);

select extensions.ok(
  not has_table_privilege('anon', 'public.keep_alive', 'select'),
  'anon cannot read the heartbeat'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.keep_alive', 'insert'),
  'a signed-in client cannot write the heartbeat'
);
select extensions.ok(
  has_table_privilege('service_role', 'public.keep_alive', 'insert'),
  'the service role writes the heartbeat'
);
select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.keep_alive'::regclass),
  'row-level security is on'
);

select * from extensions.finish();
rollback;
