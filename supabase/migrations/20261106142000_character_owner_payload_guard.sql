create policy campaign_characters_owner_payload_guard_insert
  on public.campaign_characters as restrictive
  for insert to authenticated
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (
          m.role = 'mestre'
          or (m.role = 'jogador' and campaign_characters.tipo = 'pj'
            and campaign_characters.owner_uid = (select auth.uid())
            and campaign_characters.data ->> 'ownerUid' = campaign_characters.owner_uid::text)
        )
    )
  );

create policy campaign_characters_owner_payload_guard_update
  on public.campaign_characters as restrictive
  for update to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or (m.role = 'jogador'
          and campaign_characters.tipo = 'pj'
          and campaign_characters.owner_uid = (select auth.uid())
          and campaign_characters.data ->> 'ownerUid' = campaign_characters.owner_uid::text))
    )
  )
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or (m.role = 'jogador'
          and campaign_characters.tipo = 'pj'
          and campaign_characters.owner_uid = (select auth.uid())
          and campaign_characters.data ->> 'ownerUid' = campaign_characters.owner_uid::text))
    )
  );
