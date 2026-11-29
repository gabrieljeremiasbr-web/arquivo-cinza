grant execute on function public.create_campaign(text, text, text) to authenticated;
grant execute on function public.join_campaign(text) to authenticated;

create policy campaigns_create_as_owner
on public.campaigns
for insert
to authenticated
with check (
  owner_uid = (select auth.uid())
  and id = invite_code
);

create policy campaign_members_create_master_for_owned_campaign
on public.campaign_members
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and role = 'mestre'
  and invite_code = campaign_id
  and exists (
    select 1
    from public.campaigns c
    where c.id = campaign_members.campaign_id
      and c.owner_uid = (select auth.uid())
      and c.invite_code = campaign_members.invite_code
  )
);

create policy campaign_members_create_player_with_valid_invite
on public.campaign_members
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and role = 'jogador'
  and invite_code = campaign_id
  and private.can_join_campaign(campaign_id, user_id)
);
