-- Preserve public listings and editorial records when an Auth user is removed.
alter table public.workspace_proposals
  drop constraint workspace_proposals_author_id_fkey,
  alter column author_id drop not null,
  add constraint workspace_proposals_author_id_fkey foreign key (author_id) references public.workspace_members(id) on delete set null,
  drop constraint workspace_proposals_source_check,
  add constraint workspace_proposals_source_check check (
    char_length(source) <= 800 and
    source ~ '^https://[[:alnum:]][[:alnum:].-]*\.[[:alpha:]]{2,}([/?#][^[:space:][:cntrl:]]*)?$'
  );

alter table public.workspace_events
  drop constraint workspace_events_actor_id_fkey,
  drop constraint workspace_events_subject_id_fkey,
  alter column actor_id drop not null,
  add constraint workspace_events_actor_id_fkey foreign key (actor_id) references public.workspace_members(id) on delete set null,
  add constraint workspace_events_subject_id_fkey foreign key (subject_id) references public.workspace_members(id) on delete set null;

drop policy workspace_events_read on public.workspace_events;
create policy workspace_events_read on public.workspace_events for select to authenticated
using (
  (action = 'role_change' and exists (
    select 1 from public.workspace_members where id = (select auth.uid()) and role = 'master_admin'
  )) or
  (action <> 'role_change' and (
    (select public.workspace_role()) = 'admin' or
    exists (select 1 from public.workspace_proposals p where p.id = workspace_events.proposal_id)
  ))
);

create or replace function public.workspace_save(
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
      btrim(description_input), regexp_replace(btrim(source_input), '^([^?#]*?)/+([?#].*)?$', '\1\2'), btrim(evidence_input))
    returning * into item;
  else
    update public.workspace_proposals
      set title = btrim(title_input), region = btrim(region_input), category = btrim(category_input),
          authority = btrim(authority_input), description = btrim(description_input), source = regexp_replace(btrim(source_input), '^([^?#]*?)/+([?#].*)?$', '\1\2'),
          evidence = btrim(evidence_input), version = version + 1, updated_at = now()
      where id = proposal and author_id = actor and status in ('draft', 'changes_requested')
        and version = expected_version
      returning * into item;
    if not found then raise exception 'This proposal cannot be edited or its version has changed'; end if;
  end if;
  return item;
end $$;

create or replace function public.workspace_transition(proposal uuid, expected_version integer, action_input text, note_input text default '')
returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  item public.workspace_proposals;
  next_status text;
  review_note text := coalesce(btrim(note_input), '');
begin
  -- Hold the caller's role until the transaction finishes so demotion and publication serialize.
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
      if actor_role not in ('reviewer', 'admin') or item.author_id = actor
        or (item.status <> 'submitted' and not (item.status = 'approved' and action_input = 'request_changes')) then
        raise exception 'An independent reviewer must review a submission or return an approved proposal';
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
