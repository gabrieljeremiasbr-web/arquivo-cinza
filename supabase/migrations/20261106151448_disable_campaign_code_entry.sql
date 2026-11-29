alter table public.campaigns
  drop constraint campaigns_id_check;

alter table public.campaigns
  add constraint campaigns_id_check
  check (id ~ '^[a-f0-9]{16}$');

create or replace function public.create_campaign(
  p_campaign_id text,
  p_title text,
  p_description text default ''
)
returns void
language plpgsql
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_campaign_id !~ '^[a-f0-9]{16}$'
     or length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'invalid_campaign' using errcode = '22023';
  end if;

  insert into public.campaigns (id, title, description, owner_uid, invite_code)
  values (p_campaign_id, trim(p_title), coalesce(p_description, ''), auth.uid(), p_campaign_id);

  insert into public.campaign_members (campaign_id, user_id, role, invite_code)
  values (p_campaign_id, auth.uid(), 'mestre', p_campaign_id);
end;
$function$;

revoke execute on function public.create_campaign(text, text, text) from public, anon, authenticated;
revoke execute on function public.join_campaign(text) from public, anon, authenticated;

drop policy if exists campaigns_create_as_owner on public.campaigns;
drop policy if exists campaign_members_create_master_for_owned_campaign on public.campaign_members;
drop policy if exists campaign_members_create_player_with_valid_invite on public.campaign_members;
