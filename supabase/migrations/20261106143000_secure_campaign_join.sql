create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_join_campaign(
  p_campaign_id text,
  p_user_id uuid
) returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user_id = auth.uid()
    and auth.uid() is not null
    and exists (
      select 1 from public.campaigns c
      where c.id = p_campaign_id and c.invite_code = p_campaign_id
    );
$function$;

revoke all on function private.can_join_campaign(text, uuid) from public, anon;
grant execute on function private.can_join_campaign(text, uuid) to authenticated;

create policy campaign_members_create_player_with_valid_invite
  on public.campaign_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'jogador'
    and invite_code = campaign_id
    and private.can_join_campaign(campaign_id, user_id)
  );

create or replace function public.join_campaign(p_campaign_id text)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.can_join_campaign(p_campaign_id, v_uid) then
    raise exception 'campaign_not_found' using errcode = 'P0002';
  end if;

  insert into public.campaign_members (campaign_id, user_id, role, invite_code)
  values (p_campaign_id, v_uid, 'jogador', p_campaign_id)
  on conflict (campaign_id, user_id) do nothing;
end;
$function$;

revoke all on function public.join_campaign(text) from public, anon;
grant execute on function public.join_campaign(text) to authenticated;
