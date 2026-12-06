-- Dedicated editorial workflow. The public catalog receives listing metadata only.
create table public.workspace_members (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role text not null default 'contributor' check (role in ('contributor', 'reviewer', 'admin')),
  joined_at timestamptz not null default now()
);

create table public.workspace_proposals (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.workspace_members(id) on delete restrict,
  title text not null check (char_length(title) between 3 and 150),
  region text not null check (char_length(region) between 2 and 60),
  category text not null check (char_length(category) between 2 and 60),
  authority text not null check (char_length(authority) between 2 and 100),
  description text not null check (char_length(description) between 15 and 700),
  source text not null check (char_length(source) <= 800 and source ~ '^https://[[:alnum:]][[:alnum:].-]*\.[[:alpha:]]{2,}(/[^[:space:][:cntrl:]]*)?$'),
  evidence text not null check (char_length(evidence) between 15 and 3000),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'changes_requested', 'approved', 'published', 'withdrawn')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspace_proposals_author on public.workspace_proposals (author_id, updated_at desc);
create index workspace_proposals_queue on public.workspace_proposals (status, updated_at desc);

create table public.workspace_events (
  id bigint generated always as identity primary key,
  proposal_id uuid references public.workspace_proposals(id) on delete restrict,
  actor_id uuid not null references public.workspace_members(id) on delete restrict,
  subject_id uuid references public.workspace_members(id) on delete restrict,
  action text not null,
  note text not null default '',
  happened_at timestamptz not null default now()
);
create index workspace_events_proposal on public.workspace_events (proposal_id, happened_at);

create table public.workspace_live_programs (
  id uuid primary key references public.workspace_proposals(id) on delete restrict,
  title text not null,
  region text not null,
  category text not null,
  authority text not null,
  description text not null,
  source text not null,
  published_at timestamptz not null default now(),
  constraint workspace_live_source_unique unique (source)
);

alter table public.workspace_members enable row level security;
alter table public.workspace_proposals enable row level security;
alter table public.workspace_events enable row level security;
alter table public.workspace_live_programs enable row level security;

revoke all on public.workspace_members, public.workspace_proposals, public.workspace_events, public.workspace_live_programs from public, anon, authenticated;
grant select on public.workspace_members, public.workspace_proposals, public.workspace_events to authenticated;
grant select on public.workspace_live_programs to anon, authenticated;

create function public.workspace_role() returns text
language sql stable security definer set search_path = ''
as $$ select role from public.workspace_members where id = auth.uid() $$;

create policy workspace_members_read on public.workspace_members for select to authenticated
using (id = (select auth.uid()) or (select public.workspace_role()) = 'admin');
create policy workspace_proposals_read on public.workspace_proposals for select to authenticated
using (author_id = (select auth.uid()) or ((select public.workspace_role()) in ('reviewer', 'admin') and status <> 'draft'));
create policy workspace_events_read on public.workspace_events for select to authenticated
using ((select public.workspace_role()) = 'admin' or
       exists (select 1 from public.workspace_proposals p where p.id = workspace_events.proposal_id));
create policy workspace_public_read on public.workspace_live_programs for select to anon, authenticated using (true);

create function public.workspace_join() returns public.workspace_members
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  member public.workspace_members;
  name text := btrim(left(coalesce(auth.jwt()->'user_metadata'->>'user_name', ''), 80));
begin
  if actor is null then raise exception 'Sign in to join'; end if;
  insert into public.workspace_members (id, display_name)
  values (actor, coalesce(nullif(name, ''), 'Contributor'))
  on conflict (id) do nothing;
  select * into strict member from public.workspace_members where id = actor;
  return member;
end $$;

create function public.workspace_save(
  proposal uuid, expected_version integer, title_input text, region_input text,
  category_input text, authority_input text, description_input text, source_input text, evidence_input text
) returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  item public.workspace_proposals;
begin
  if public.workspace_role() is null then raise exception 'Join the workspace first'; end if;

  if proposal is null then
    insert into public.workspace_proposals (author_id, title, region, category, authority, description, source, evidence)
    values (actor, btrim(title_input), btrim(region_input), btrim(category_input), btrim(authority_input),
      btrim(description_input), rtrim(btrim(source_input), '/'), btrim(evidence_input))
    returning * into item;
  else
    update public.workspace_proposals
      set title = btrim(title_input), region = btrim(region_input), category = btrim(category_input),
          authority = btrim(authority_input), description = btrim(description_input), source = rtrim(btrim(source_input), '/'),
          evidence = btrim(evidence_input), version = version + 1, updated_at = now()
      where id = proposal and author_id = actor and status in ('draft', 'changes_requested')
        and version = expected_version
      returning * into item;
    if not found then raise exception 'This proposal cannot be edited or its version has changed'; end if;
  end if;
  return item;
end $$;

create function public.workspace_transition(proposal uuid, expected_version integer, action_input text, note_input text default '')
returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text := public.workspace_role();
  item public.workspace_proposals;
  next_status text;
  review_note text := coalesce(btrim(note_input), '');
begin
  if actor_role is null then raise exception 'Join the workspace first'; end if;
  if char_length(review_note) > 1000 then raise exception 'The note is too long'; end if;

  select * into item from public.workspace_proposals where id = proposal for update;
  if not found or item.version is distinct from expected_version then
    raise exception 'Proposal unavailable or version changed';
  end if;

  case action_input
    when 'submit' then
      if item.author_id <> actor or item.status not in ('draft', 'changes_requested') then
        raise exception 'Only the owner can submit a draft or a returned proposal';
      end if;
      next_status := 'submitted';
    when 'approve', 'request_changes' then
      if actor_role not in ('reviewer', 'admin') or item.author_id = actor or item.status <> 'submitted' then
        raise exception 'A submitted proposal needs an independent reviewer';
      end if;
      if char_length(review_note) < 10 then raise exception 'Add a review note of at least 10 characters'; end if;
      next_status := case when action_input = 'approve' then 'approved' else 'changes_requested' end;
    when 'publish' then
      if actor_role <> 'admin' or item.status <> 'approved' then raise exception 'Only an admin can publish an approved proposal'; end if;
      insert into public.workspace_live_programs (id, title, region, category, authority, description, source)
      values (item.id, item.title, item.region, item.category, item.authority, item.description, item.source);
      next_status := 'published';
    when 'withdraw' then
      if actor_role <> 'admin' or item.status <> 'published' then raise exception 'Only an admin can withdraw a published listing'; end if;
      if char_length(review_note) < 10 then raise exception 'Add a withdrawal reason of at least 10 characters'; end if;
      delete from public.workspace_live_programs where id = item.id;
      next_status := 'withdrawn';
    else raise exception 'Unknown workflow action';
  end case;

  update public.workspace_proposals
    set status = next_status, updated_at = now(), version = version + 1
    where id = proposal returning * into item;
  insert into public.workspace_events (proposal_id, actor_id, action, note) values (item.id, actor, action_input, review_note);
  return item;
end $$;

create function public.workspace_set_role(member_id uuid, next_role text) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  perform pg_catalog.pg_advisory_xact_lock(392712);
  if public.workspace_role() is distinct from 'admin' or member_id = actor then
    raise exception 'An administrator must update another member';
  end if;
  if next_role is null or next_role not in ('contributor', 'reviewer', 'admin') then raise exception 'Invalid role'; end if;

  update public.workspace_members set role = next_role where id = member_id and role <> next_role;
  if found then
    insert into public.workspace_events (actor_id, subject_id, action, note) values (actor, member_id, 'role_change', next_role);
  end if;
end $$;

revoke execute on function public.workspace_role(), public.workspace_join(),
  public.workspace_save(uuid, integer, text, text, text, text, text, text, text),
  public.workspace_transition(uuid, integer, text, text), public.workspace_set_role(uuid, text) from public, anon, authenticated;
grant execute on function public.workspace_role(), public.workspace_join(),
  public.workspace_save(uuid, integer, text, text, text, text, text, text, text),
  public.workspace_transition(uuid, integer, text, text), public.workspace_set_role(uuid, text) to authenticated;
