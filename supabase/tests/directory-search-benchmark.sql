\set ON_ERROR_STOP on

begin;

insert into public.workspace_proposals (
    id,
    title,
    region,
    category,
    authority,
    description,
    source,
    evidence,
    status
)
select
    (
        '40000000-0000-4000-8000-' ||
        lpad(n::text, 12, '0')
    )::uuid,

    case
        when n % 3 = 0 then 'Merit Scholarship ' || n
        when n % 3 = 1 then 'Housing Assistance ' || n
        else 'Healthcare Benefit ' || n
    end,

    case
        when n % 4 = 0 then 'India'
        when n % 4 = 1 then 'Canada'
        when n % 4 = 2 then 'United Kingdom'
        else 'United States'
    end,

    case
        when n % 3 = 0 then 'Education'
        when n % 3 = 1 then 'Housing'
        else 'Health'
    end,

    'Benchmark Authority',
    'Synthetic program for directory performance testing.',
    'https://example.gov/benchmark/' || n,
    'Synthetic benchmark source evidence.',
    'published'

from generate_series(1, 10000) as n;


insert into public.workspace_live_programs (
    id,
    title,
    region,
    category,
    authority,
    description,
    source,
    published_at
)
select
    id,
    title,
    region,
    category,
    authority,
    description,
    source,
    '2026-12-08T00:00:00Z'::timestamptz
from public.workspace_proposals
where source like 'https://example.gov/benchmark/%';

analyze public.workspace_live_programs;

select count(*) as benchmark_records
from public.workspace_live_programs;

\timing on
-- Benchmark 1: Initial catalog page
select
    result -> 'total_count' as total_count,
    jsonb_array_length(result -> 'programs') as returned,
    result -> 'has_more' as has_more
from (
    select public.search_live_programs(
        page_limit => 9
    ) as result
) response;


-- Benchmark 2: Partial-word search
select public.search_live_programs(
    query_input => 'scholar'
) -> 'total_count';


-- Benchmark 3: Combined filters
select public.search_live_programs(
    query_input => 'scholar',
    region_input => 'India',
    category_input => 'Education',
    page_limit => 9
) -> 'total_count';


-- Benchmark 4: Selective search
select public.search_live_programs(
    query_input => 'scholarship 9999',
    page_limit => 9
) -> 'total_count';


-- Benchmark 5: Complete RPC execution plan
explain (analyze, buffers, verbose)
select public.search_live_programs(
    query_input => 'scholarship 9999',
    page_limit => 9
);


-- Benchmark 6: Direct trigram index execution plan
explain (analyze, buffers)
select id, title
from public.workspace_live_programs
where lower(
    title || ' ' ||
    authority || ' ' ||
    region || ' ' ||
    category || ' ' ||
    description
) like '%scholarship 9999%';


-- Benchmark 7: Region and pagination index
explain (analyze, buffers)
select id, title
from public.workspace_live_programs
where region = 'India'
order by published_at desc, id asc
limit 9;


-- Remove all benchmark data.
rollback;