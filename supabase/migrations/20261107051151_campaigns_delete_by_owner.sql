grant delete on public.campaigns to authenticated;

create policy campaigns_delete_by_owner
  on public.campaigns for delete to authenticated
  using (owner_uid = (select auth.uid()));
