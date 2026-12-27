-- Materialize filtered and catalog-stats CTEs in public.search_live_programs
-- to avoid repeated scans of public.workspace_live_programs, and add an
-- expression index on public.workspace_parse_review_date(rulepack_spec) for
-- public.workspace_editorial_summary() (#445).

-- public.workspace_parse_review_date(jsonb) is IMMUTABLE (strict YYYY-MM-DD
-- validation before ::date cast). A full B-tree expression index supports
-- overdue (< today), approaching (<= today + 30), and missing (IS NULL) checks.
create index if not exists workspace_live_programs_review_date_idx
on public.workspace_live_programs (
    public.workspace_parse_review_date(rulepack_spec)
);

create or replace function public.search_live_programs(
    query_input text default '',
    region_input text default '',
    category_input text default '',
    has_check boolean default false,
    page_limit integer default 9,
    cursor_published_at timestamptz default null,
    cursor_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
    with settings as (
        select
            greatest(
                1,
                least(coalesce(page_limit, 9), 100)
            ) as result_limit
    ),

    search_words as (
        select
            word,
            '%' ||
            replace(
                replace(
                    replace(word, '!', '!!'),
                    '%', '!%'
                ),
                '_', '!_'
            ) || '%' as pattern
        from regexp_split_to_table(
            lower(btrim(coalesce(query_input, ''))),
            '[[:space:]]+'
        ) as word
        where word <> ''
    ),

    first_search_word as (
        select pattern
        from search_words
        order by length(word) desc, word asc
        limit 1
    ),

    filtered as materialized (
        select p.*
        from public.workspace_live_programs p
        where p.source like 'https://%'

        and (
            coalesce(region_input, '') = ''
            or p.region = region_input
        )

        and (
            coalesce(category_input, '') = ''
            or p.category = category_input
        )

        and (
            not coalesce(has_check, false)
            or (
                jsonb_typeof(p.rulepack_spec -> 'id') = 'string'
                and p.rulepack_spec ->> 'id' <> ''
                and jsonb_typeof(p.questions_spec) = 'object'
                and p.questions_spec <> '{}'::jsonb
            )
        )

        and (
            not exists (
                select 1 from search_words
            )
            or lower(
                p.title || ' ' ||
                p.authority || ' ' ||
                p.region || ' ' ||
                p.category || ' ' ||
                p.description
            ) like (
                select pattern
                from first_search_word
            ) escape '!'
        )

        and not exists (
            select 1
            from search_words sw
            where lower(
                p.title || ' ' ||
                p.authority || ' ' ||
                p.region || ' ' ||
                p.category || ' ' ||
                p.description
            ) not like sw.pattern escape '!'
        )
    ),

    catalog_stats as materialized (
        select
            count(*)::bigint as catalog_count,
            coalesce(
                jsonb_agg(distinct p.region order by p.region),
                '[]'::jsonb
            ) as regions,
            coalesce(
                jsonb_agg(distinct p.category order by p.category),
                '[]'::jsonb
            ) as categories
        from public.workspace_live_programs p
        where p.source like 'https://%'
    ),

    page_candidates as materialized (
        select f.*
        from filtered f
        where (
            -- Missing either cursor component means the cursor is incomplete;
            -- fall back to the first page instead of silently returning no rows.
            cursor_published_at is null
            or cursor_id is null
            or f.published_at < cursor_published_at
            or (
                f.published_at = cursor_published_at
                and f.id > cursor_id
            )
        )
        order by f.published_at desc, f.id asc
        limit (
            select result_limit + 1
            from settings
        )
    ),

    page_rows as materialized (
        select *
        from page_candidates
        order by published_at desc, id asc
        limit (
            select result_limit
            from settings
        )
    ),

    last_row as (
        select published_at, id
        from page_rows
        order by published_at asc, id desc
        limit 1
    )

    select jsonb_build_object(
        'programs',
        coalesce(
            (
                select jsonb_agg(
                    to_jsonb(p)
                    order by p.published_at desc, p.id asc
                )
                from page_rows p
            ),
            '[]'::jsonb
        ),

        'total_count',
        (select count(*) from filtered),

        'catalog_count',
        (select catalog_count from catalog_stats),

        'facets',
        jsonb_build_object(
            'regions',
            (select regions from catalog_stats),

            'categories',
            (select categories from catalog_stats)
        ),

        'has_more',
        (
            select count(*) > (
                select result_limit from settings
            )
            from page_candidates
        ),

        'next_cursor',
        case
            when (
                select count(*) > (
                    select result_limit from settings
                )
                from page_candidates
            )
            then (
                select jsonb_build_object(
                    'published_at', published_at,
                    'id', id
                )
                from last_row
            )
            else null
        end
    );
$$;

revoke all on function public.search_live_programs(
    text,
    text,
    text,
    boolean,
    integer,
    timestamptz,
    uuid
) from public;

grant execute on function public.search_live_programs(
    text,
    text,
    text,
    boolean,
    integer,
    timestamptz,
    uuid
) to anon, authenticated;
