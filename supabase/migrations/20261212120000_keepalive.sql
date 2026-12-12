-- LivrCheck — keep-alive ping for the GitHub Actions job
-- (.github/workflows/supabase-keepalive.yml).
--
-- How to apply: Supabase dashboard → SQL Editor → paste → Run. Safe to run
-- more than once.
--
-- Why: Supabase pauses a free project after a week without real database
-- activity. The job used to read the profiles table with the public key;
-- row-level security refuses that (permission denied), so the request never
-- counted and the project paused anyway. This function runs a real query
-- and returns only a timestamp, so anyone may call it without seeing data.
create or replace function public.keepalive()
returns timestamptz
language sql
volatile
set search_path = ''
as $$
  select now() where exists (select 1 from pg_catalog.pg_class limit 1);
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;

-- Make the REST API see the new function straight away.
notify pgrst, 'reload schema';
