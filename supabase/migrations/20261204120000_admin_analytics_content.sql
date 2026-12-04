-- LivrCheck — admin panel: admin accounts, website visitor analytics and
-- editable page text.
--
-- How to apply: Supabase dashboard → SQL Editor → paste → Run.
-- Needs the earlier migrations first. Safe to run more than once.
--
-- AFTER RUNNING: add your admin email(s) at the very bottom of this file (or
-- run that insert on its own). The person must have a LivrCheck account with
-- that email and must have confirmed it; then they open /admin and log in.
--
-- What it adds
--   admin_users     emails allowed into /admin
--   is_admin()      true when the signed-in user is a confirmed admin
--   page_views      one row per page view on the website (no names, no IP)
--   site_content    text overrides for any page, per language (the admin editor)
--   admin_analytics(from, to)  all dashboard numbers in one call, admins only
--   admin_recent_signups(n)    latest accounts, admins only

-- ─────────────────────────────────────────────────────────────────────────
-- Admins
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists public.admin_users (
  email     text primary key check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  note      text,
  added_at  timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on table public.admin_users from anon, authenticated;

-- True only for a signed-in user whose email is listed AND confirmed. The
-- confirmation check matters: if email confirmation is ever switched off,
-- someone could otherwise sign up with an admin's address and get in.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from auth.users u
      join public.admin_users a on a.email = lower(u.email)
     where u.id = (select auth.uid())
       and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Admins can see and manage the admin list from the panel.
grant select, insert, delete on table public.admin_users to authenticated;

drop policy if exists "admin_users: admins read" on public.admin_users;
create policy "admin_users: admins read" on public.admin_users
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "admin_users: admins add" on public.admin_users;
create policy "admin_users: admins add" on public.admin_users
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "admin_users: admins remove" on public.admin_users;
create policy "admin_users: admins remove" on public.admin_users
  for delete to authenticated using ((select public.is_admin()));

-- ─────────────────────────────────────────────────────────────────────────
-- Website visitor analytics
-- ─────────────────────────────────────────────────────────────────────────
-- visitor_id is a random id kept in the browser (no cookie banner data, no
-- name, no IP address). Written by the site's /api/track route.
create table if not exists public.page_views (
  id             bigint generated always as identity primary key,
  visitor_id     uuid not null,
  session_id     uuid not null,
  path           text not null check (char_length(path) between 1 and 300),
  referrer_host  text check (referrer_host is null or char_length(referrer_host) <= 200),
  utm_source     text check (utm_source is null or char_length(utm_source) <= 100),
  utm_medium     text check (utm_medium is null or char_length(utm_medium) <= 100),
  utm_campaign   text check (utm_campaign is null or char_length(utm_campaign) <= 100),
  country        text check (country is null or char_length(country) <= 2),
  device         text check (device is null or device in ('mobile', 'tablet', 'desktop')),
  browser        text check (browser is null or char_length(browser) <= 30),
  os             text check (os is null or char_length(os) <= 30),
  language       text check (language is null or char_length(language) <= 5),
  signed_in      boolean not null default false,
  created_at     timestamptz not null default now()
);

create index if not exists page_views_created_idx on public.page_views (created_at desc);
create index if not exists page_views_visitor_idx on public.page_views (visitor_id, created_at);

alter table public.page_views enable row level security;

revoke all on table public.page_views from anon, authenticated;
grant insert (visitor_id, session_id, path, referrer_host, utm_source, utm_medium, utm_campaign,
              country, device, browser, os, language, signed_in)
  on table public.page_views to anon, authenticated;
grant select on table public.page_views to authenticated;

drop policy if exists "page_views: anyone can insert" on public.page_views;
create policy "page_views: anyone can insert" on public.page_views
  for insert to anon, authenticated with check (true);

drop policy if exists "page_views: admins read" on public.page_views;
create policy "page_views: admins read" on public.page_views
  for select to authenticated using ((select public.is_admin()));

-- ─────────────────────────────────────────────────────────────────────────
-- Editable page text
-- ─────────────────────────────────────────────────────────────────────────
-- One row per changed text. `key` is the text's translation key (e.g.
-- web_heroTitle); the site shows `value` instead of the built-in text.
-- Deleting a row restores the built-in text.
create table if not exists public.site_content (
  lang        text not null check (lang in ('en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'gu', 'or')),
  key         text not null check (char_length(key) between 1 and 120),
  value       text not null check (char_length(value) <= 20000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users (id) on delete set null,
  primary key (lang, key)
);

alter table public.site_content enable row level security;

revoke all on table public.site_content from anon, authenticated;
grant select on table public.site_content to anon, authenticated;
grant insert (lang, key, value), update (lang, key, value), delete on table public.site_content to authenticated;

drop policy if exists "site_content: everyone reads" on public.site_content;
create policy "site_content: everyone reads" on public.site_content
  for select to anon, authenticated using (true);

drop policy if exists "site_content: admins insert" on public.site_content;
create policy "site_content: admins insert" on public.site_content
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "site_content: admins update" on public.site_content;
create policy "site_content: admins update" on public.site_content
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "site_content: admins delete" on public.site_content;
create policy "site_content: admins delete" on public.site_content
  for delete to authenticated using ((select public.is_admin()));

-- Keeps updated_at / updated_by right on every change.
create or replace function public.site_content_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists site_content_touch on public.site_content;
create trigger site_content_touch
  before insert or update on public.site_content
  for each row execute function public.site_content_touch();

-- ─────────────────────────────────────────────────────────────────────────
-- Dashboard numbers (admins only)
-- ─────────────────────────────────────────────────────────────────────────
-- Days are counted in India time. Returns one JSON object:
--   totals / previous  views, visitors, sessions, bounce_rate, pages_per_session
--   active_now         visitors in the last 30 minutes
--   daily              [{day, views, visitors}] (every day, zeros included)
--   pages, referrers, campaigns, countries, devices, browsers, languages
--   app                users_total, users_new, checks, guest_checks, logins, people_logged_in
--   signups_daily      [{day, count}]
create or replace function public.admin_analytics(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz constant text := 'Asia/Kolkata';
  span interval := p_to - p_from;
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_to <= p_from or span > interval '400 days' then
    raise exception 'invalid range';
  end if;

  with
  v as (select * from public.page_views where created_at >= p_from and created_at < p_to),
  vp as (select * from public.page_views where created_at >= p_from - span and created_at < p_from),
  s as (select session_id, count(*) as n from v group by session_id),
  sp as (select session_id, count(*) as n from vp group by session_id),
  days as (
    select d::date as day
      from generate_series((p_from at time zone tz)::date, ((p_to - interval '1 second') at time zone tz)::date, interval '1 day') d
  )
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'views', (select count(*) from v),
      'visitors', (select count(distinct visitor_id) from v),
      'sessions', (select count(*) from s),
      'bounce_rate', (select round(100.0 * count(*) filter (where n = 1) / nullif(count(*), 0), 1) from s),
      'pages_per_session', (select round(avg(n), 2) from s)
    ),
    'previous', jsonb_build_object(
      'views', (select count(*) from vp),
      'visitors', (select count(distinct visitor_id) from vp),
      'sessions', (select count(*) from sp),
      'bounce_rate', (select round(100.0 * count(*) filter (where n = 1) / nullif(count(*), 0), 1) from sp),
      'pages_per_session', (select round(avg(n), 2) from sp)
    ),
    'active_now', (select count(distinct visitor_id) from public.page_views where created_at > now() - interval '30 minutes'),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'views', coalesce(x.views, 0), 'visitors', coalesce(x.visitors, 0)) order by d.day), '[]')
        from days d
        left join (
          select (created_at at time zone tz)::date as day, count(*) as views, count(distinct visitor_id) as visitors
            from v group by 1
        ) x on x.day = d.day
    ),
    'pages', (
      select coalesce(jsonb_agg(jsonb_build_object('name', path, 'views', views, 'visitors', visitors)), '[]')
        from (select path, count(*) as views, count(distinct visitor_id) as visitors from v group by path order by 2 desc limit 25) t
    ),
    'referrers', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select coalesce(referrer_host, '(direct)') as name, count(*) as views, count(distinct visitor_id) as visitors
                from v group by 1 order by 3 desc limit 15) t
    ),
    'campaigns', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select concat_ws(' / ', utm_source, utm_medium, utm_campaign) as name, count(*) as views, count(distinct visitor_id) as visitors
                from v where utm_source is not null group by 1 order by 3 desc limit 15) t
    ),
    'countries', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select coalesce(country, '??') as name, count(*) as views, count(distinct visitor_id) as visitors
                from v group by 1 order by 3 desc limit 15) t
    ),
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select coalesce(device, 'unknown') as name, count(*) as views, count(distinct visitor_id) as visitors
                from v group by 1 order by 3 desc) t
    ),
    'browsers', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select coalesce(browser, 'Other') as name, count(*) as views, count(distinct visitor_id) as visitors
                from v group by 1 order by 3 desc limit 10) t
    ),
    'languages', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'views', views, 'visitors', visitors)), '[]')
        from (select coalesce(language, '??') as name, count(*) as views, count(distinct visitor_id) as visitors
                from v group by 1 order by 3 desc limit 10) t
    ),
    'app', jsonb_build_object(
      'users_total', (select count(*) from public.profiles),
      'users_new', (select count(*) from public.profiles where created_at >= p_from and created_at < p_to),
      'checks', (select count(*) from public.survey_responses where created_at >= p_from and created_at < p_to),
      'guest_checks', (select count(*) from public.guest_survey_responses where created_at >= p_from and created_at < p_to),
      'logins', (select count(*) from public.login_events where signed_in_at >= p_from and signed_in_at < p_to),
      'people_logged_in', (select count(distinct user_id) from public.login_events where signed_in_at >= p_from and signed_in_at < p_to)
    ),
    'signups_daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(x.n, 0)) order by d.day), '[]')
        from days d
        left join (
          select (created_at at time zone tz)::date as day, count(*) as n
            from public.profiles where created_at >= p_from and created_at < p_to group by 1
        ) x on x.day = d.day
    )
  ) into result;

  return result;
end;
$$;

revoke all on function public.admin_analytics(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_analytics(timestamptz, timestamptz) to authenticated;

-- Latest accounts, for the admin overview.
create or replace function public.admin_recent_signups(p_limit int default 20)
returns table (full_name text, email text, phone text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select p.full_name, p.email, p.phone, p.created_at, u.last_sign_in_at
      from public.profiles p
      join auth.users u on u.id = p.id
     order by p.created_at desc
     limit least(greatest(p_limit, 1), 200);
end;
$$;

revoke all on function public.admin_recent_signups(int) from public, anon;
grant execute on function public.admin_recent_signups(int) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────
-- YOUR ADMIN EMAIL(S) — edit and un-comment, or run on its own:
-- ─────────────────────────────────────────────────────────────────────────
-- insert into public.admin_users (email, note) values
--   ('you@yourdomain.com', 'owner')
-- on conflict (email) do nothing;
