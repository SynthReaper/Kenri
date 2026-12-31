-- Workspace-wide member totals per role for the admin Team tab (#541).
create function public.workspace_team_role_counts() returns table(role text, total bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.workspace_members m
    where m.id = (select auth.uid()) and m.role in ('admin', 'master_admin')
  ) then
    raise exception 'Only an admin can view team role totals';
  end if;
  return query select m.role, count(*) from public.workspace_members m group by m.role;
end $$;
revoke execute on function public.workspace_team_role_counts() from public, anon, authenticated;
grant execute on function public.workspace_team_role_counts() to authenticated;
