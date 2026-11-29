create policy campaign_board_player_card_insert
on public.campaign_records for insert to authenticated
with check (
  id ~ '^board-card-[0-9a-f-]{36}$' and liberado
  and data->>'autor' = (select auth.uid())::text
  and data->>'tipo' in ('Pista', 'Suspeito', 'Pergunta em aberto')
  and char_length(btrim(data->>'titulo')) between 1 and 100
  and char_length(coalesce(data->>'texto', '')) <= 500
  and exists (
    select 1 from public.campaign_members m
    where m.campaign_id = campaign_records.campaign_id
      and m.user_id = (select auth.uid()) and m.role = 'jogador'
  )
);
