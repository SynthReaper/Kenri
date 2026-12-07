-- Add moderator role, dynamic rulepack/question metadata, and bulk submission/triage RPCs.
alter table public.workspace_members
  drop constraint workspace_members_role_check,
  add constraint workspace_members_role_check
    check (role in ('user', 'contributor', 'moderator', 'reviewer', 'admin', 'master_admin'));

alter table public.workspace_proposals
  add column if not exists slug text,
  add column if not exists questions_spec jsonb not null default '{}'::jsonb,
  add column if not exists rulepack_spec jsonb not null default '{}'::jsonb;

alter table public.workspace_live_programs
  add column if not exists slug text,
  add column if not exists questions_spec jsonb not null default '{}'::jsonb,
  add column if not exists rulepack_spec jsonb not null default '{}'::jsonb;

create index if not exists workspace_live_programs_slug on public.workspace_live_programs (slug) where slug is not null;

-- Refresh workspace_role() and role-management helpers to recognize moderator.
create or replace function public.workspace_role() returns text
language sql stable security definer set search_path = ''
as $$
  select case role
    when 'master_admin' then 'admin'
    when 'user' then null
    else role
  end
  from public.workspace_members where id = (select auth.uid());
$$;

drop policy if exists workspace_proposals_read on public.workspace_proposals;
create policy workspace_proposals_read on public.workspace_proposals for select to authenticated
using (author_id = (select auth.uid()) or ((select public.workspace_role()) in ('moderator', 'reviewer', 'admin') and status <> 'draft'));

create or replace function public.workspace_set_role(member_id uuid, next_role text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_actual_role text;
  target_role text;
begin
  perform pg_catalog.pg_advisory_xact_lock(392712);
  select role into actor_actual_role from public.workspace_members where id = actor;
  if actor_actual_role not in ('admin', 'master_admin') or member_id = actor then
    raise exception 'Only an admin can change another member role';
  end if;
  if next_role not in ('user', 'contributor', 'moderator', 'reviewer', 'admin') then
    raise exception 'Unsupported role';
  end if;
  select role into target_role from public.workspace_members where id = member_id;
  if target_role is null then raise exception 'Member not found'; end if;
  if target_role = 'master_admin' or (target_role = 'admin' and actor_actual_role <> 'master_admin') then
    raise exception 'Only a master admin can change an admin role';
  end if;
  if next_role = 'admin' and actor_actual_role <> 'master_admin' then
    raise exception 'Only a master admin can grant admin';
  end if;

  update public.workspace_members set role = next_role where id = member_id;
  insert into public.workspace_events (actor_id, subject_id, action, note)
  values (actor, member_id, 'role_change', target_role || ' → ' || next_role);
end $$;

-- Allow moderator alongside reviewer/admin for review & withdrawal transitions.
create or replace function public.workspace_transition(proposal uuid, expected_version integer, action_input text, note_input text default '')
returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
  item public.workspace_proposals;
  next_status text;
  review_note text := coalesce(btrim(note_input), '');
begin
  select case role when 'master_admin' then 'admin' when 'user' then null else role end
    into actor_role from public.workspace_members where id = actor for share;
  if actor_role is null then raise exception 'Join the workspace first'; end if;
  if char_length(review_note) > 1000 then raise exception 'The note is too long'; end if;

  select * into item from public.workspace_proposals where id = proposal for update;
  if not found or item.version is distinct from expected_version then
    raise exception 'Proposal unavailable or version changed';
  end if;

  case action_input
    when 'submit' then
      if item.author_id is distinct from actor or item.status not in ('draft', 'changes_requested') then
        raise exception 'Only the owner can submit a draft or a returned proposal';
      end if;
      next_status := 'submitted';
    when 'approve', 'request_changes' then
      if actor_role not in ('moderator', 'reviewer', 'admin') or item.author_id = actor
        or (item.status <> 'submitted' and not (item.status = 'approved' and action_input = 'request_changes')) then
        raise exception 'An independent reviewer or moderator must review a submission';
      end if;
      if char_length(review_note) < 10 then raise exception 'Add a review note of at least 10 characters'; end if;
      next_status := case when action_input = 'approve' then 'approved' else 'changes_requested' end;
    when 'publish' then
      if actor_role <> 'admin' or item.status <> 'approved' then raise exception 'Only an admin can publish an approved proposal'; end if;
      insert into public.workspace_live_programs (id, slug, title, region, category, authority, description, source, questions_spec, rulepack_spec)
      values (item.id, item.slug, item.title, item.region, item.category, item.authority, item.description, item.source, item.questions_spec, item.rulepack_spec);
      next_status := 'published';
    when 'withdraw' then
      if actor_role not in ('moderator', 'admin') or item.status <> 'published' then
        raise exception 'Only a moderator or admin can withdraw a published listing';
      end if;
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

-- Save proposal with optional dynamic questions/rulepack specs.
create or replace function public.workspace_save_spec(
  proposal uuid, expected_version integer, title_input text, region_input text,
  category_input text, authority_input text, description_input text, source_input text, evidence_input text,
  slug_input text default null,
  questions_input jsonb default '{}'::jsonb,
  rulepack_input jsonb default '{}'::jsonb
) returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
  normalized_source text := regexp_replace(btrim(source_input), '^([^?#]*?)/+([?#].*)?$', '\1\2');
  clean_slug text := nullif(btrim(coalesce(slug_input, '')), '');
  item public.workspace_proposals;
begin
  select case role when 'master_admin' then 'admin' when 'user' then null else role end
    into actor_role from public.workspace_members where id = actor for share;
  if actor_role is null then raise exception 'Join the workspace first'; end if;

  if proposal is null then
    insert into public.workspace_proposals (
      author_id, slug, title, region, category, authority, description, source, evidence, questions_spec, rulepack_spec
    )
    values (
      actor, clean_slug, btrim(title_input), btrim(region_input), btrim(category_input), btrim(authority_input),
      btrim(description_input), normalized_source, btrim(evidence_input),
      coalesce(questions_input, '{}'::jsonb), coalesce(rulepack_input, '{}'::jsonb)
    )
    returning * into item;
  else
    update public.workspace_proposals
      set slug = clean_slug,
          title = btrim(title_input), region = btrim(region_input), category = btrim(category_input),
          authority = btrim(authority_input), description = btrim(description_input), source = normalized_source,
          evidence = btrim(evidence_input),
          questions_spec = coalesce(questions_input, '{}'::jsonb),
          rulepack_spec = coalesce(rulepack_input, '{}'::jsonb),
          version = version + 1, updated_at = now()
      where id = proposal and author_id = actor and status in ('draft', 'changes_requested')
        and version = expected_version
      returning * into item;
    if not found then raise exception 'This proposal cannot be edited or its version has changed'; end if;
  end if;
  return item;
end $$;

-- Bulk submit up to 200 proposals in one transaction.
create or replace function public.workspace_bulk_submit(items jsonb, submit_immediately boolean default true)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
  created_count integer := 0;
  rec record;
  inserted_id uuid;
  initial_status text := case when submit_immediately then 'submitted' else 'draft' end;
begin
  select case role when 'master_admin' then 'admin' when 'user' then null else role end
    into actor_role from public.workspace_members where id = actor for share;
  if actor_role is null then raise exception 'Join the workspace first'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 200 then
    raise exception 'Bulk batch must contain 1 to 200 items';
  end if;

  for rec in
    select * from jsonb_to_recordset(items) as x(
      slug text, title text, region text, category text, authority text,
      description text, source text, evidence text,
      questions_spec jsonb, rulepack_spec jsonb
    )
  loop
    insert into public.workspace_proposals (
      author_id, slug, title, region, category, authority, description, source, evidence, status, questions_spec, rulepack_spec
    )
    values (
      actor,
      nullif(btrim(coalesce(rec.slug, '')), ''),
      btrim(rec.title),
      btrim(rec.region),
      btrim(rec.category),
      btrim(rec.authority),
      btrim(rec.description),
      regexp_replace(btrim(rec.source), '^([^?#]*?)/+([?#].*)?$', '\1\2'),
      btrim(rec.evidence),
      initial_status,
      coalesce(rec.questions_spec, '{}'::jsonb),
      coalesce(rec.rulepack_spec, '{}'::jsonb)
    )
    returning id into inserted_id;

    insert into public.workspace_events (proposal_id, actor_id, action, note)
    values (inserted_id, actor, case when submit_immediately then 'submit' else 'bulk_draft' end, 'Bulk workspace import');
    created_count := created_count + 1;
  end loop;

  return created_count;
end $$;

revoke all on function public.workspace_save_spec(uuid, integer, text, text, text, text, text, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.workspace_save_spec(uuid, integer, text, text, text, text, text, text, text, text, jsonb, jsonb) to authenticated;

revoke all on function public.workspace_bulk_submit(jsonb, boolean) from public, anon;
grant execute on function public.workspace_bulk_submit(jsonb, boolean) to authenticated;
