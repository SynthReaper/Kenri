begin;

insert into auth.users(id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004');
insert into public.workspace_members(id,display_name,role) values
  ('10000000-0000-4000-8000-000000000002','Reviewer','reviewer'),
  ('10000000-0000-4000-8000-000000000003','Administrator','admin'),
  ('10000000-0000-4000-8000-000000000004','Master administrator','master_admin');

do $$
declare batch jsonb := '[{"source":"https://www.gov.uk/test-benefit","title":"Synthetic staged program","category":"Test","description":"Synthetic staging fixture for review."}]';
begin
  if public.workspace_import_batch(batch) <> 1 or public.workspace_import_batch(batch) <> 0 then
    raise exception 'Import retries created additional changes';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);

do $$
declare item public.workspace_proposals;
begin
  if (public.workspace_join()).role is distinct from 'user' then raise exception 'Unexpected default role'; end if;
  if (select count(*) from public.workspace_members) <> 1 then raise exception 'Contributor can see other member records'; end if;
  if (public.workspace_update_profile(' Guide Reader ')).display_name is distinct from 'Guide Reader' then raise exception 'Profile name was not saved'; end if;
  insert into public.workspace_saved_programs(program_key) values ('tv-licence'), ('canada-dental');
  insert into public.workspace_saved_programs(program_key) values ('tv-licence') on conflict (member_id, program_key) do nothing;
  if (select count(*) from public.workspace_saved_programs) <> 2 then raise exception 'Duplicate bookmark created'; end if;
  begin
    insert into public.workspace_saved_programs(member_id, program_key)
    values ('10000000-0000-4000-8000-000000000002', 'tv-licence');
    raise sqlstate 'P0004' using message = 'Contributor wrote another member bookmark';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.workspace_imports) then raise exception 'A reader can see the editorial import queue'; end if;
  begin
    perform public.workspace_claim_import('https://www.gov.uk/test-benefit');
    raise sqlstate 'P0004' using message = 'A reader can draft without opting into contribution';
  exception when raise_exception then null;
  end;
  begin
    perform public.workspace_editorial_summary();
    raise sqlstate 'P0004' using message = 'A reader accessed editorial summary';
  exception when raise_exception then null;
  end;
  if (public.workspace_start_contributing()).role is distinct from 'contributor' then raise exception 'Could not opt into contribution'; end if;
  if (public.workspace_start_contributing()).role is distinct from 'contributor' then raise exception 'Opt-in retry did not preserve role'; end if;
  item := public.workspace_claim_import('https://www.gov.uk/test-benefit');
  if item.status is distinct from 'draft' or (select count(*) from public.workspace_imports) <> 0 then raise exception 'Claiming did not stage a private draft'; end if;
  begin
    perform public.workspace_claim_import('https://www.gov.uk/test-benefit');
    raise sqlstate 'P0004' using message = 'Duplicate claim accepted';
  exception when raise_exception then null;
  end;
  begin
    update public.workspace_members set role = 'admin' where id = auth.uid();
    raise exception 'Contributor has direct write access';
  exception when insufficient_privilege then null;
  end;
  item := public.workspace_save(null, null, 'Synthetic housing guide', 'Canada', 'Housing', 'Test Authority',
    'This is a synthetic catalog entry.', 'https://example.gov/test/?path=/eligibility/#section/', 'Synthetic official source evidence.');
  if item.source <> 'https://example.gov/test?path=/eligibility/#section/' then raise exception 'Create changed query or fragment'; end if;
  perform set_config('test.proposal', item.id::text, true);

  begin
    perform public.workspace_transition(item.id, item.version, 'publish', '');
    raise sqlstate 'P0004' using message = 'Contributor published a draft';
  exception when raise_exception then null;
  end;
  item := public.workspace_transition(item.id, item.version, 'submit', '');
  if item.status <> 'submitted' or item.version <> 2 then raise exception 'Submission did not advance'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
declare item public.workspace_proposals;
begin
  if exists (select 1 from public.workspace_saved_programs) then raise exception 'Reviewer saw another member bookmark'; end if;
  delete from public.workspace_saved_programs where program_key = 'tv-licence';
  if found then raise exception 'Reviewer removed another member bookmark'; end if;
  if exists (select 1 from public.workspace_queue_counts() where status = 'draft') then
    raise exception 'Reviewer can count another member private drafts';
  end if;
  item := public.workspace_save(null, null, 'Synthetic duplicate guide', 'Canada', 'Housing', 'Test Authority',
    'This is a synthetic duplicate source.', 'https://example.gov/test', 'Synthetic duplicate official source evidence.');
  item := public.workspace_transition(item.id, item.version, 'submit', '');
  perform set_config('test.duplicate', item.id::text, true);
  begin
    perform public.workspace_transition(item.id, item.version, 'approve', 'Technical eligibility details verified');
    raise sqlstate 'P0004' using message = 'Reviewer approved their own submission';
  exception when raise_exception then null;
  end;
  item := public.workspace_transition(current_setting('test.proposal')::uuid, 2, 'request_changes', 'Improve source and coverage note.');
  if item.status <> 'changes_requested' then raise exception 'Reviewer could not return a proposal'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare item public.workspace_proposals;
begin
  item := public.workspace_save(current_setting('test.proposal')::uuid, 3, 'Synthetic housing guide revised', 'Canada', 'Housing',
    'Test Authority', 'This is a synthetic catalog entry.', 'https://example.gov/test?path=/eligibility/', 'Revised synthetic source evidence.');
  if item.source <> 'https://example.gov/test?path=/eligibility/' then raise exception 'Update changed query value'; end if;
  item := public.workspace_save(item.id, item.version, 'Synthetic housing guide revised', 'Canada', 'Housing',
    'Test Authority', 'This is a synthetic catalog entry.', 'https://example.gov/test/', 'Revised synthetic source evidence.');
  item := public.workspace_transition(item.id, item.version, 'submit', '');
  if item.version <> 6 or item.source <> 'https://example.gov/test' then raise exception 'Resubmit or source normalization failed'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
declare item public.workspace_proposals;
begin
  item := public.workspace_transition(current_setting('test.proposal')::uuid, 6, 'approve', 'Reviewed the synthetic source.');
  if item.status <> 'approved' then raise exception 'Independent approval failed'; end if;
  begin
    perform public.workspace_transition(item.id, item.version, 'publish', '');
    raise sqlstate 'P0004' using message = 'Reviewer published without admin permissions';
  exception when raise_exception then null;
  end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$
declare item public.workspace_proposals;
  duplicate public.workspace_proposals;
begin
  begin
    perform public.workspace_transition(current_setting('test.proposal')::uuid, 6, 'publish', '');
    raise sqlstate 'P0004' using message = 'A stale request succeeded';
  exception when raise_exception then null;
  end;
  if exists (select 1 from public.workspace_live_programs)
    or exists (select 1 from public.workspace_events where action = 'publish') then
    raise exception 'Stale publish created a public listing or event';
  end if;
  item := public.workspace_transition(current_setting('test.proposal')::uuid, 7, 'publish', '');
  if item.status <> 'published' then raise exception 'Admin publish failed'; end if;
  duplicate := public.workspace_transition(current_setting('test.duplicate')::uuid, 2, 'approve', 'Reviewed the duplicate source.');
  begin
    perform public.workspace_transition(duplicate.id, duplicate.version, 'publish', '');
    raise sqlstate 'P0004' using message = 'A duplicate source was published';
  exception when unique_violation then null;
  end;
  duplicate := public.workspace_transition(duplicate.id, duplicate.version, 'request_changes', 'Correct the source before publishing.');
  if duplicate.status <> 'changes_requested' or (select count(*) from public.workspace_live_programs where id = item.id) <> 1 then
    raise exception 'Duplicate could not be returned without affecting the live listing';
  end if;
  begin
    perform public.workspace_set_role(auth.uid(), 'contributor');
    raise sqlstate 'P0004' using message = 'Admin removed own access';
  exception when raise_exception then null;
  end;
  perform public.workspace_set_role('10000000-0000-4000-8000-000000000001', 'reviewer');
  if exists (select 1 from public.workspace_events where action = 'role_change') then
    raise exception 'Ordinary admin could read master admin audit history';
  end if;
  if exists (select 1 from public.workspace_saved_programs) then raise exception 'Admin saw another member bookmark'; end if;
  begin
    perform public.workspace_set_role('10000000-0000-4000-8000-000000000001', 'admin');
    raise sqlstate 'P0004' using message = 'Admin granted administrator access';
  exception when raise_exception then null;
  end;
  begin
    perform public.workspace_set_role('10000000-0000-4000-8000-000000000004', 'contributor');
    raise sqlstate 'P0004' using message = 'Admin removed master administrator access';
  exception when raise_exception then null;
  end;
  if (select count(*) from public.workspace_events where proposal_id = item.id) <> 5 then
    raise exception 'Expected a durable audit record for each transition';
  end if;
end $$;

set local role anon;
do $$
begin
  if (select count(*) from public.workspace_live_programs) <> 1 then raise exception 'Approved publication is not public'; end if;
  begin
    perform 1 from public.workspace_proposals;
    raise exception 'Anonymous user can read submissions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.workspace_saved_programs;
    raise exception 'Anonymous user can read bookmarks';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$
begin
  if (public.workspace_join()).role <> 'master_admin' then raise exception 'Master admin role was normalized in the profile'; end if;
  if exists (select 1 from public.workspace_saved_programs) then raise exception 'Master admin saw another member bookmark'; end if;
  perform public.workspace_set_role('10000000-0000-4000-8000-000000000001', 'admin');
  if not exists (select 1 from public.workspace_events where actor_id = auth.uid() and action = 'role_change' and note = 'reviewer → admin') then
    raise exception 'Elevated role change was not audited';
  end if;
  begin
    perform public.workspace_set_role(auth.uid(), 'admin');
    raise sqlstate 'P0004' using message = 'Master admin could change their own role';
  exception when raise_exception then null;
  end;
  perform public.workspace_transition(current_setting('test.proposal')::uuid, 8, 'withdraw', 'Synthetic correction after publication.');
  perform public.workspace_set_role('10000000-0000-4000-8000-000000000002', 'moderator');
  if (public.workspace_bulk_submit('[{"title":"Synthetic bulk scheme","region":"United Kingdom","category":"Housing","authority":"Test Council","description":"Synthetic bulk submission for moderator test.","source":"https://example.gov/bulk-test","evidence":"Synthetic official guidance link for review."}]'::jsonb, true)) <> 1 then
    raise exception 'Bulk submit did not create 1 proposal';
  end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
declare
  bulk_id uuid;
  fresh_id uuid;
  summary jsonb;
  due_soon text := to_char(((now() at time zone 'utc')::date + 10), 'YYYY-MM-DD');
begin
  select id into bulk_id from public.workspace_proposals where title = 'Synthetic bulk scheme';
  if (public.workspace_transition(bulk_id, 1, 'approve', 'Moderator verified synthetic source.')).status is distinct from 'approved' then
    raise exception 'Moderator could not approve submitted proposal';
  end if;
  if public.workspace_parse_review_date('{"provenance":{"review_by":"2026-12-25"}}'::jsonb) is distinct from date '2026-12-25'
    or public.workspace_parse_review_date('{"review_by":"2026-02-30"}'::jsonb) is not null then
    raise exception 'workspace_parse_review_date failed date parsing checks';
  end if;
  fresh_id := (public.workspace_save_spec(
    null,
    null,
    'Synthetic freshness scheme',
    'United Kingdom',
    'Housing',
    'Test Council',
    'Synthetic live scheme approaching review_by.',
    'https://example.gov/freshness-test',
    'Synthetic official guidance link for freshness review.',
    'synthetic-freshness-scheme',
    '{}'::jsonb,
    jsonb_build_object('id', 'uk.gov.freshness_test', 'provenance', jsonb_build_object('review_by', due_soon))
  )).id;
  perform public.workspace_transition(fresh_id, 1, 'submit', '');
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
  perform public.workspace_transition(fresh_id, 2, 'approve', 'Master admin verified freshness fixture.');
  perform public.workspace_transition(fresh_id, 3, 'publish', 'Published freshness fixture.');
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  summary := public.workspace_editorial_summary();
  if coalesce((summary->>'live_total')::int, 0) <> 1
    or coalesce((summary->>'awaiting_review')::int, -1) <> 0
    or jsonb_array_length(summary->'by_region') <> 1
    or jsonb_array_length(summary->'by_category') <> 1
    or jsonb_array_length(summary->'approaching_review') <> 1
    or summary->'approaching_review'->0->>'review_by' is distinct from due_soon then
    raise exception 'Unexpected workspace_editorial_summary output: %', summary;
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
  perform public.workspace_transition(fresh_id, 4, 'withdraw', 'Clean up freshness fixture.');
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select count(*) from public.workspace_saved_programs) <> 2 then raise exception 'Bookmarks were lost when the owner changed roles'; end if;
  delete from public.workspace_saved_programs where program_key = 'tv-licence';
  if (select count(*) from public.workspace_saved_programs) <> 1 then raise exception 'Owner could not remove a bookmark'; end if;
end $$;
set local role anon;
do $$
begin
  if exists (select 1 from public.workspace_live_programs) then raise exception 'Withdrawn material is still public'; end if;
end $$;
reset role;
delete from auth.users where id = '10000000-0000-4000-8000-000000000001';
do $$
begin
  if not exists (select 1 from public.workspace_proposals where id = current_setting('test.proposal')::uuid and author_id is null)
    or not exists (select 1 from public.workspace_events where action = 'role_change' and actor_id is null and subject_id is null)
    or not exists (select 1 from public.workspace_events where action = 'submit' and actor_id is null and proposal_id = current_setting('test.proposal')::uuid)
    or exists (select 1 from public.workspace_saved_programs where member_id = '10000000-0000-4000-8000-000000000001') then
    raise exception 'Auth deletion failed to detach editorial identities and remove bookmarks';
  end if;
end $$;
rollback;
