create table public.campaigns (
  id text primary key check (id ~ '^[a-f0-9]{16}$'),
  title text not null,
  description text not null default '',
  owner_uid uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  constraint campaigns_id_is_invite_code check (id = invite_code)
);

create table public.campaign_members (
  campaign_id text not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('mestre', 'jogador')),
  invite_code text not null,
  created_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create table public.campaign_characters (
  campaign_id text not null references public.campaigns(id) on delete cascade,
  id text not null,
  owner_uid uuid references auth.users(id) on delete set null,
  tipo text not null check (tipo in ('pj', 'npc')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, id)
);

create table public.campaign_records (
  campaign_id text not null references public.campaigns(id) on delete cascade,
  id text not null,
  liberado boolean not null default false,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, id)
);

create index campaign_members_user_idx on public.campaign_members(user_id, campaign_id);
create index campaign_characters_campaign_type_idx on public.campaign_characters(campaign_id, tipo);
create index campaign_records_campaign_release_idx on public.campaign_records(campaign_id, liberado);

alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_characters enable row level security;
alter table public.campaign_records enable row level security;

grant usage on schema public to authenticated;
revoke all on table public.campaigns, public.campaign_members,
  public.campaign_characters, public.campaign_records from anon;
grant select, insert on public.campaigns to authenticated;
grant select, insert, update on public.campaign_members to authenticated;
grant select, insert, update, delete on public.campaign_characters to authenticated;
grant select, insert, update, delete on public.campaign_records to authenticated;

create policy campaigns_read_member_or_owner
  on public.campaigns for select to authenticated
  using (
    owner_uid = (select auth.uid())
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaigns.id and m.user_id = (select auth.uid())
    )
  );

create policy campaigns_create_as_owner
  on public.campaigns for insert to authenticated
  with check (owner_uid = (select auth.uid()) and id = invite_code);

create policy campaign_members_read_self
  on public.campaign_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy campaign_members_create_master_for_owned_campaign
  on public.campaign_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'mestre'
    and invite_code = campaign_id
    and exists (
      select 1 from public.campaigns c
      where c.id = campaign_id and c.owner_uid = (select auth.uid())
        and c.invite_code = campaign_members.invite_code
    )
  );

create policy campaign_members_update_own_player_role
  on public.campaign_members for update to authenticated
  using (user_id = (select auth.uid()) and role = 'jogador')
  with check (user_id = (select auth.uid()) and role = 'jogador' and invite_code = campaign_id);

create policy campaign_characters_read_by_campaign_role
  on public.campaign_characters for select to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or campaign_characters.tipo = 'pj')
    )
  );

create policy campaign_characters_create_by_campaign_role
  on public.campaign_characters for insert to authenticated
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (
          m.role = 'mestre'
          or (m.role = 'jogador' and campaign_characters.tipo = 'pj'
            and campaign_characters.owner_uid = (select auth.uid()))
        )
    )
  );

create policy campaign_characters_update_by_campaign_role
  on public.campaign_characters for update to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or (m.role = 'jogador'
          and campaign_characters.tipo = 'pj'
          and campaign_characters.owner_uid = (select auth.uid())))
    )
  )
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or (m.role = 'jogador'
          and campaign_characters.tipo = 'pj'
          and campaign_characters.owner_uid = (select auth.uid())))
    )
  );

create policy campaign_characters_delete_master
  on public.campaign_characters for delete to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_characters.campaign_id
        and m.user_id = (select auth.uid()) and m.role = 'mestre'
    )
  );

create policy campaign_records_read_by_campaign_role
  on public.campaign_records for select to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_records.campaign_id
        and m.user_id = (select auth.uid())
        and (m.role = 'mestre' or campaign_records.liberado)
    )
  );

create policy campaign_records_create_master
  on public.campaign_records for insert to authenticated
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_records.campaign_id
        and m.user_id = (select auth.uid()) and m.role = 'mestre'
    )
  );

create policy campaign_records_update_master
  on public.campaign_records for update to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_records.campaign_id
        and m.user_id = (select auth.uid()) and m.role = 'mestre'
    )
  )
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_records.campaign_id
        and m.user_id = (select auth.uid()) and m.role = 'mestre'
    )
  );

create policy campaign_records_delete_master
  on public.campaign_records for delete to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_records.campaign_id
        and m.user_id = (select auth.uid()) and m.role = 'mestre'
    )
  );

create or replace function public.create_campaign(
  p_campaign_id text,
  p_title text,
  p_description text default ''
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_campaign_id !~ '^[a-f0-9]{16}$' or length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'invalid_campaign' using errcode = '22023';
  end if;

  insert into public.campaigns (id, title, description, owner_uid, invite_code)
  values (p_campaign_id, trim(p_title), coalesce(p_description, ''), auth.uid(), p_campaign_id);

  insert into public.campaign_members (campaign_id, user_id, role, invite_code)
  values (p_campaign_id, auth.uid(), 'mestre', p_campaign_id);
end;
$function$;

create or replace function public.join_campaign(p_campaign_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_invite_code text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select c.invite_code into v_invite_code
  from public.campaigns c
  where c.id = p_campaign_id and c.invite_code = p_campaign_id;

  if v_invite_code is null then
    raise exception 'campaign_not_found' using errcode = 'P0002';
  end if;

  insert into public.campaign_members (campaign_id, user_id, role, invite_code)
  values (p_campaign_id, v_uid, 'jogador', v_invite_code)
  on conflict (campaign_id, user_id) do nothing;
end;
$function$;

revoke all on function public.create_campaign(text, text, text) from public, anon;
revoke all on function public.join_campaign(text) from public, anon;
grant execute on function public.create_campaign(text, text, text) to authenticated;
grant execute on function public.join_campaign(text) to authenticated;

alter table public.campaign_characters replica identity full;
alter table public.campaign_records replica identity full;

do $block$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'campaign_characters'
  ) then
    execute 'alter publication supabase_realtime add table public.campaign_characters';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'campaign_records'
  ) then
    execute 'alter publication supabase_realtime add table public.campaign_records';
  end if;
end;
$block$;
