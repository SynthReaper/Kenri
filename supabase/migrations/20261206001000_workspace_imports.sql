-- The scheduled importer stages official metadata for a human to claim and review.
create table public.workspace_imports (
  source text primary key check (source ~ '^https://www\.gov\.uk/[a-z0-9-]+$'),
  title text not null check (char_length(title) between 3 and 150),
  category text not null check (char_length(category) between 2 and 60),
  description text not null check (char_length(description) between 15 and 700),
  refreshed_at timestamptz not null default now(),
  proposal_id uuid unique references public.workspace_proposals(id) on delete restrict
);
create index workspace_imports_pending on public.workspace_imports (refreshed_at desc) where proposal_id is null;
alter table public.workspace_imports enable row level security;
revoke all on public.workspace_imports from public, anon, authenticated;
grant select on public.workspace_imports to authenticated;
create policy workspace_imports_member on public.workspace_imports for select to authenticated
using ((select public.workspace_role()) is not null and proposal_id is null);

create function public.workspace_import_batch(batch jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare changed integer;
begin
  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) not between 1 and 500 then
    raise exception 'Invalid import batch';
  end if;
  insert into public.workspace_imports as existing (source, title, category, description)
  select source, title, category, description
  from jsonb_to_recordset(batch) as guide(source text, title text, category text, description text)
  where source ~ '^https://www\.gov\.uk/[a-z0-9-]+$'
    and char_length(title) between 3 and 150 and char_length(category) between 2 and 60
    and char_length(description) between 15 and 700
  on conflict (source) do update set
    title = excluded.title, category = excluded.category, description = excluded.description, refreshed_at = now()
  where (existing.title, existing.category, existing.description)
    is distinct from (excluded.title, excluded.category, excluded.description);
  get diagnostics changed = row_count;
  return changed;
end $$;

create function public.workspace_claim_import(source_input text) returns public.workspace_proposals
language plpgsql security definer set search_path = ''
as $$
declare
  candidate public.workspace_imports;
  item public.workspace_proposals;
begin
  if public.workspace_role() is null then raise exception 'Join the workspace first'; end if;
  select * into candidate from public.workspace_imports where source = source_input for update;
  if not found or candidate.proposal_id is not null then
    raise exception 'This listing is unavailable or has already been claimed';
  end if;
  item := public.workspace_save(null, null, candidate.title, 'United Kingdom', candidate.category, 'GOV.UK',
    candidate.description, candidate.source, 'Imported from the GOV.UK Search API. Confirm the official source and record coverage limits before submission.');
  update public.workspace_imports set proposal_id = item.id where source = source_input;
  return item;
end $$;

revoke execute on function public.workspace_import_batch(jsonb) from public, anon, authenticated;
revoke execute on function public.workspace_claim_import(text) from public, anon, authenticated;
grant execute on function public.workspace_claim_import(text) to authenticated;
