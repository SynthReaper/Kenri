-- Existing admins retain publishing access. Assign the first master admin explicitly.
alter table public.workspace_members drop constraint workspace_members_role_check;
alter table public.workspace_members add constraint workspace_members_role_check
  check (role in ('user', 'contributor', 'reviewer', 'admin', 'master_admin'));
alter table public.workspace_members alter column role set default 'user';

-- Existing editorial policies and transitions treat both admin roles as publishers.
create or replace function public.workspace_role() returns text
language sql stable security definer set search_path = ''
as $$
  select case role when 'master_admin' then 'admin' when 'user' then null else role end
  from public.workspace_members where id = auth.uid()
$$;

create function public.workspace_start_contributing() returns public.workspace_members
language plpgsql security definer set search_path = ''
as $$
declare member public.workspace_members;
begin
  update public.workspace_members set role = 'contributor'
    where id = auth.uid() and role = 'user' returning * into member;
  if found then
    insert into public.workspace_events (actor_id, subject_id, action, note)
    values (member.id, member.id, 'role_change', 'user → contributor');
  else
    select * into member from public.workspace_members where id = auth.uid();
    if not found then raise exception 'Join the workspace first'; end if;
  end if;
  return member;
end $$;
revoke execute on function public.workspace_start_contributing() from public, anon, authenticated;
grant execute on function public.workspace_start_contributing() to authenticated;

create or replace function public.workspace_set_role(member_id uuid, next_role text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  target_role text;
begin
  perform pg_catalog.pg_advisory_xact_lock(392712);
  select role into actor_role from public.workspace_members where id = actor;
  if actor_role is null or actor_role not in ('admin', 'master_admin') or member_id = actor then
    raise exception 'An administrator must update another member';
  end if;
  if next_role is null or next_role not in ('user', 'contributor', 'reviewer', 'admin', 'master_admin') then
    raise exception 'Invalid role';
  end if;
  select role into target_role from public.workspace_members where id = member_id for update;
  if not found then raise exception 'Member not found'; end if;
  if actor_role = 'admin' and (target_role in ('admin', 'master_admin') or next_role in ('admin', 'master_admin')) then
    raise exception 'Only a master admin can manage administrator access';
  end if;
  if target_role = next_role then return; end if;

  update public.workspace_members set role = next_role where id = member_id;
  insert into public.workspace_events (actor_id, subject_id, action, note)
  values (actor, member_id, 'role_change', target_role || ' → ' || next_role);
end $$;

create function public.workspace_update_profile(display_name_input text) returns public.workspace_members
language plpgsql security definer set search_path = ''
as $$
declare member public.workspace_members;
begin
  if coalesce(char_length(btrim(display_name_input)), 0) not between 1 and 80 then
    raise exception 'Enter a display name between 1 and 80 characters';
  end if;
  update public.workspace_members set display_name = btrim(display_name_input)
  where id = auth.uid() returning * into member;
  if not found then raise exception 'Join the workspace first'; end if;
  return member;
end $$;
revoke execute on function public.workspace_update_profile(text) from public, anon, authenticated;
grant execute on function public.workspace_update_profile(text) to authenticated;

create function public.workspace_queue_counts() returns table(status text, total bigint)
language sql stable security invoker set search_path = ''
as $$
  select p.status, count(*) from public.workspace_proposals p group by p.status
$$;
revoke execute on function public.workspace_queue_counts() from public, anon, authenticated;
grant execute on function public.workspace_queue_counts() to authenticated;

create table public.workspace_saved_programs (
  member_id uuid not null default auth.uid() references public.workspace_members(id) on delete cascade,
  program_key text not null check (program_key ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  saved_at timestamptz not null default now(),
  primary key (member_id, program_key)
);

alter table public.workspace_saved_programs enable row level security;
revoke all on public.workspace_saved_programs from public, anon, authenticated;
grant select, delete on public.workspace_saved_programs to authenticated;
grant insert (program_key) on public.workspace_saved_programs to authenticated;
create policy workspace_saved_select on public.workspace_saved_programs for select to authenticated
using (member_id = (select auth.uid()));
create policy workspace_saved_insert on public.workspace_saved_programs for insert to authenticated
with check (member_id = (select auth.uid()));
create policy workspace_saved_delete on public.workspace_saved_programs for delete to authenticated
using (member_id = (select auth.uid()));
