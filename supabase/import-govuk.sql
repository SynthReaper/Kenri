-- Executed by a trusted CI database connection, outside the public Data API.
select public.workspace_import_batch(convert_from(decode(:'payload', 'base64'), 'UTF8')::jsonb) as changed_listings;
