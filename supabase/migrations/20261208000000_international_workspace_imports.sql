-- Support international official-source imports while preserving existing GOV.UK rows.

alter table public.workspace_imports
  add column region text not null default 'United Kingdom'
    check (char_length(region) between 2 and 60),
  add column authority text not null default 'GOV.UK'
    check (char_length(authority) between 2 and 100);

alter table public.workspace_imports
  drop constraint workspace_imports_source_check;

alter table public.workspace_imports
  add constraint workspace_imports_source_check
  check (
    char_length(source) <= 800
    and source ~ '^https://[[:alnum:]][[:alnum:].-]*\.[[:alpha:]]{2,}(:[0-9]{1,5})?(/[^[:space:][:cntrl:]]*)?$'
  );

create or replace function public.workspace_import_batch(batch jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  changed integer;
begin
  if jsonb_typeof(batch) <> 'array'
     or jsonb_array_length(batch) not between 1 and 2000 then
    raise exception 'Invalid import batch';
  end if;

  insert into public.workspace_imports as existing
    (source, title, region, category, authority, description)
  select
    source,
    title,
    coalesce(nullif(btrim(region), ''), 'United Kingdom'),
    category,
    coalesce(nullif(btrim(authority), ''), 'GOV.UK'),
    description
  from jsonb_to_recordset(batch) as guide(
    source text,
    title text,
    region text,
    category text,
    authority text,
    description text
  )
  where char_length(source) <= 800
    and source ~ '^https://[[:alnum:]][[:alnum:].-]*\.[[:alpha:]]{2,}(:[0-9]{1,5})?(/[^[:space:][:cntrl:]]*)?$'
    and source !~ '^https://[^/]*@'
    and char_length(title) between 3 and 150
    and char_length(coalesce(nullif(btrim(region), ''), 'United Kingdom')) between 2 and 60
    and char_length(category) between 2 and 60
    and char_length(coalesce(nullif(btrim(authority), ''), 'GOV.UK')) between 2 and 100
    and char_length(description) between 15 and 700
  on conflict (source) do update set
    title = excluded.title,
    region = excluded.region,
    category = excluded.category,
    authority = excluded.authority,
    description = excluded.description,
    refreshed_at = now()
  where (existing.title, existing.region, existing.category, existing.authority, existing.description)
    is distinct from (excluded.title, excluded.region, excluded.category, excluded.authority, excluded.description);

  get diagnostics changed = row_count;
  return changed;
end
$$;

create or replace function public.workspace_claim_import(source_input text)
returns public.workspace_proposals
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate public.workspace_imports;
  item public.workspace_proposals;
begin
  if public.workspace_role() is null then
    raise exception 'Join the workspace first';
  end if;

  select *
    into candidate
    from public.workspace_imports
   where source = source_input
   for update;

  if not found or candidate.proposal_id is not null then
    raise exception 'This listing is unavailable or has already been claimed';
  end if;

  item := public.workspace_save(
    null,
    null,
    candidate.title,
    candidate.region,
    candidate.category,
    candidate.authority,
    candidate.description,
    candidate.source,
    'Imported from an official government feed. Confirm the official source and record coverage limits before submission.'
  );

  update public.workspace_imports
     set proposal_id = item.id
   where source = source_input;

  return item;
end
$$;