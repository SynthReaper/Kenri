-- Indexed search and pagination for the public directory (#172).

create extension if not exists pg_trgm;

create index if not exists workspace_live_programs_search_idx
on public.workspace_live_programs
using gin (
    (
        lower(
            title || ' ' ||
            authority || ' ' ||
            region || ' ' ||
            category || ' ' ||
            description
        )
    ) gin_trgm_ops
);

create index if not exists workspace_live_programs_order_idx
on public.workspace_live_programs (
    published_at desc,
    id asc
);

create index if not exists workspace_live_programs_region_idx
on public.workspace_live_programs (
    region,
    published_at desc,
    id asc
);

create index if not exists workspace_live_programs_category_idx
on public.workspace_live_programs (
    category,
    published_at desc,
    id asc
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

    filtered as not materialized (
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

    page_candidates as (
        select f.*
        from filtered f
        where (
    (
        cursor_published_at is null
        and cursor_id is null
    )

    or (
        cursor_published_at is not null
        and cursor_id is not null

        and (
            f.published_at < cursor_published_at

            or (
                f.published_at = cursor_published_at
                and f.id > cursor_id
            )
        )
    )
)
        order by f.published_at desc, f.id asc
        limit (
            select result_limit + 1
            from settings
        )
    ),

    page_rows as (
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
        (
            select count(*)
            from public.workspace_live_programs
            where source like 'https://%'
        ),

        'facets',
        jsonb_build_object(
            'regions',
            coalesce(
                (
                    select jsonb_agg(region order by region)
                    from (
                        select distinct region
                        from public.workspace_live_programs
                        where source like 'https://%'
                    ) r
                ),
                '[]'::jsonb
            ),

            'categories',
            coalesce(
                (
                    select jsonb_agg(category order by category)
                    from (
                        select distinct category
                        from public.workspace_live_programs
                        where source like 'https://%'
                    ) c
                ),
                '[]'::jsonb
            )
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