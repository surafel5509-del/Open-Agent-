-- Run as a database administrator in a test Supabase project.
-- This checks policy presence and anonymous isolation without modifying data.
select c.relname as table_name, c.relrowsecurity as rls_enabled, count(p.policyname) as policy_count
from pg_class c join pg_namespace n on n.oid=c.relnamespace
left join pg_policies p on p.schemaname=n.nspname and p.tablename=c.relname
where n.nspname='public' and c.relkind='r' and c.relname like 'oa_%'
group by c.relname,c.relrowsecurity order by c.relname;

-- Anonymous role must not be able to read user-owned data.
set role anon;
select count(*) as anonymous_projects from public.oa_projects;
select count(*) as anonymous_credentials from public.oa_provider_connections;
reset role;
