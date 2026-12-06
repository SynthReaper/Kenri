-- Test only. Supabase itself supplies these roles and auth functions.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
create function auth.jwt() returns jsonb language sql stable
  as $$select '{}'::jsonb$$;
grant usage on schema auth to authenticated, anon;
