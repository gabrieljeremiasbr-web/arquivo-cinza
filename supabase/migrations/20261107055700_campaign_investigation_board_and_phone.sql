create policy campaign_board_player_insert
on public.campaign_records for insert to authenticated
with check (
  id like 'board-link-%' and liberado
  and data->>'autor' = (select auth.uid())::text
  and exists (select 1 from public.campaign_members m
    where m.campaign_id = campaign_records.campaign_id
      and m.user_id = (select auth.uid()) and m.role = 'jogador')
);

create function public.unlock_campaign_phone(p_campaign text, p_phone text, p_pin text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  segredo jsonb;
  telefone jsonb;
begin
  if auth.uid() is null or p_phone !~ '^phone-device-[0-9a-f-]{36}$' or not exists (
    select 1 from public.campaign_members m where m.campaign_id = p_campaign and m.user_id = auth.uid()
  ) then return null;
  end if;

  select data into telefone from public.campaign_records
    where campaign_id = p_campaign and id = p_phone and liberado for update;
  if not found then return null; end if;
  if telefone ? 'conteudo' then return telefone->>'conteudo'; end if;

  select data into segredo from public.campaign_records
    where campaign_id = p_campaign and id = 'phone-secret-' || substring(p_phone from 14) and not liberado;
  if segredo is null or segredo->>'pin' is distinct from p_pin then return null; end if;

  update public.campaign_records set data = data || jsonb_build_object('conteudo', segredo->>'conteudo')
    where campaign_id = p_campaign and id = p_phone;
  return segredo->>'conteudo';
end;
$$;

revoke all on function public.unlock_campaign_phone(text,text,text) from public, anon;
grant execute on function public.unlock_campaign_phone(text,text,text) to authenticated;
