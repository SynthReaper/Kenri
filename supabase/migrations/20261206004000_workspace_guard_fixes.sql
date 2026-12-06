-- Harden workspace_save role locking, URL normalization, and import batch limits.
alter table public.workspace_imports
  drop constraint workspace_imports_proposal_id_fkey,
  add constraint workspace_imports_proposal_id_fkey
    foreign key (proposal_id) references public.workspace_proposals(id) on delete set null;

create or replace function public.workspace_import_batch(batch jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare changed integer;
begin
  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) not between 1 and 2000 then
    raise exception 'Invalid import batch';
  end if;
  insert into public.workspace_imports as existing (source, title, category, description)
  select source, title, category, description
  from jsonb_to_recordset(batch) as guide(source text, title text, category text, description text)
  where char_length(source) <= 750
    and source ~ '^https://www\.gov\.uk/[a-z0-9-]+$'
    and char_length(title) between 3 and 150
    and char_length(category) between 2 and 60
    and char_length(description) between 15 and 700
  on conflict (source) do update set
    title = excluded.title, category = excluded.category, description = excluded.description, refreshed_at = now()
  where (existing.title, existing.category, existing.description)
    is distinct from (excluded.title, excluded.category, excluded.description);
  get diagnostics changed = row_count;
  return changed;
end $$;

create or replace function public.workspace_save(
  proposal uuid, expected_version integer, title_input text, region_input text,
  category_input text, authority_input text, description_input text, source_input text, evidence_input text
) returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  normalized_source text := regexp_replace(btrim(source_input), '^([^?#]*?)/+([?#].*)?$', '\1\2');
  item public.workspace_proposals;
begin
  select case role when 'master_admin' then 'admin' when 'user' then null else role end
    into actor_role from public.workspace_members where id = actor for share;
  if actor_role is null then raise exception 'Join the workspace first'; end if;

  if proposal is null then
    insert into public.workspace_proposals (author_id, title, region, category, authority, description, source, evidence)
    values (actor, btrim(title_input), btrim(region_input), btrim(category_input), btrim(authority_input),
      btrim(description_input), normalized_source, btrim(evidence_input))
    returning * into item;
  else
    update public.workspace_proposals
      set title = btrim(title_input), region = btrim(region_input), category = btrim(category_input),
          authority = btrim(authority_input), description = btrim(description_input), source = normalized_source,
          evidence = btrim(evidence_input), version = version + 1, updated_at = now()
      where id = proposal and author_id = actor and status in ('draft', 'changes_requested')
        and version = expected_version
      returning * into item;
    if not found then raise exception 'This proposal cannot be edited or its version has changed'; end if;
  end if;
  return item;
end $$;
