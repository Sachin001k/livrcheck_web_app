-- LivrCheck — admin panel quick start. Run in Supabase → SQL Editor, one
-- step at a time (select the lines of a step, then Run). Safe to re-run.
--
-- STEP 0 (once): run the whole file
--   supabase/migrations/20261204120000_admin_analytics_content.sql
-- first. Steps below assume it has been run.

-- ─────────────────────────────────────────────────────────────────────────
-- STEP 1 — Check the migration worked: should list 3 tables and 4 functions.
-- ─────────────────────────────────────────────────────────────────────────
select 'table' as kind, table_name as name
  from information_schema.tables
 where table_schema = 'public' and table_name in ('admin_users', 'page_views', 'site_content')
union all
select 'function', routine_name
  from information_schema.routines
 where routine_schema = 'public' and routine_name in ('is_admin', 'admin_analytics', 'admin_recent_signups', 'site_content_touch')
order by 1, 2;

-- ─────────────────────────────────────────────────────────────────────────
-- STEP 2 — Make yourself an admin. Replace the email (any capitals are fine).
-- ─────────────────────────────────────────────────────────────────────────
insert into public.admin_users (email, note)
values (lower('you@yourdomain.com'), 'owner')
on conflict (email) do nothing;

-- ─────────────────────────────────────────────────────────────────────────
-- STEP 3 — Check that email can get in. You need: has_account = true and
-- email_confirmed = true. If has_account is false, sign up on the website
-- with that email first. If email_confirmed is false, click the link in the
-- confirmation email (or run STEP 3b).
-- ─────────────────────────────────────────────────────────────────────────
select a.email,
       u.id is not null                  as has_account,
       u.email_confirmed_at is not null  as email_confirmed,
       u.last_sign_in_at
  from public.admin_users a
  left join auth.users u on lower(u.email) = a.email
 order by a.added_at;

-- STEP 3b — only if you own the address and the confirmation email never came:
-- update auth.users set email_confirmed_at = now()
--  where lower(email) = lower('you@yourdomain.com') and email_confirmed_at is null;

-- Now open https://<your-site>/admin and sign in with that email + password.

-- ─────────────────────────────────────────────────────────────────────────
-- STEP 4 — After deploying the site, visit a few pages of the LIVE site (not
-- localhost — local visits aren't counted), then check visits arrive:
-- ─────────────────────────────────────────────────────────────────────────
select created_at, path, referrer_host, country, device, browser
  from public.page_views
 order by created_at desc
 limit 20;

-- ─────────────────────────────────────────────────────────────────────────
-- Handy queries (the admin panel shows all of this; these are for checks)
-- ─────────────────────────────────────────────────────────────────────────

-- Visitors and page views per day, last 30 days (India time):
select (created_at at time zone 'Asia/Kolkata')::date as day,
       count(distinct visitor_id) as visitors,
       count(*)                   as page_views
  from public.page_views
 where created_at > now() - interval '30 days'
 group by 1 order by 1 desc;

-- Text edited in the admin panel:
select lang, key, left(value, 80) as value, updated_at
  from public.site_content order by updated_at desc;

-- Remove an admin:
-- delete from public.admin_users where email = lower('someone@example.com');

-- Visits are kept until you delete them. To keep only the last 13 months:
-- delete from public.page_views where created_at < now() - interval '13 months';
