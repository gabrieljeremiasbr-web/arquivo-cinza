create table public.investigation_workspace (
 id uuid primary key default gen_random_uuid(),
 campaign_id text not null references public.campaigns(id) on delete cascade,
 owner_uid uuid not null default auth.uid() references auth.users(id),
 category text not null check (category in ('suspeito','segredo','hipotese','evento','atencao','nota')),
 audience text not null check (audience in ('particular','mestre','grupo')),
 title text not null check (length(title) between 1 and 160),
 body text not null default '' check (length(body) <= 6000),
 related_id uuid references public.investigation_workspace(id) on delete cascade,
 moment text not null default '',
 image_url text not null default '',
 level integer check (level between 0 and 5),
 created_at timestamptz not null default now()
);
alter table public.investigation_workspace enable row level security;
grant select,insert,update,delete on public.investigation_workspace to authenticated;
create index investigation_workspace_campaign on public.investigation_workspace(campaign_id,created_at);
create policy workspace_read on public.investigation_workspace for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=investigation_workspace.campaign_id and m.user_id=(select auth.uid())
 and (audience='grupo' or (audience='particular' and owner_uid=(select auth.uid())) or (audience='mestre' and m.role='mestre')))
);
create policy workspace_insert on public.investigation_workspace for insert to authenticated with check (
 owner_uid=(select auth.uid()) and exists(select 1 from public.campaign_members m where m.campaign_id=investigation_workspace.campaign_id and m.user_id=(select auth.uid())
 and (m.role='mestre' or (category in ('hipotese','evento','nota') and audience in ('particular','grupo'))))
);
create policy workspace_update on public.investigation_workspace for update to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=investigation_workspace.campaign_id and m.user_id=(select auth.uid())
 and ((owner_uid=(select auth.uid()) and (audience in ('particular','grupo') or m.role='mestre')) or (m.role='mestre' and audience in ('grupo','mestre'))))
) with check (
 exists(select 1 from public.campaign_members m where m.campaign_id=investigation_workspace.campaign_id and m.user_id=(select auth.uid())
 and ((owner_uid=(select auth.uid()) and (m.role='mestre' or (category in ('hipotese','evento','nota') and audience in ('particular','grupo')))) or (m.role='mestre' and audience in ('grupo','mestre'))))
);
create policy workspace_delete on public.investigation_workspace for delete to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=investigation_workspace.campaign_id and m.user_id=(select auth.uid())
 and ((owner_uid=(select auth.uid()) and (audience in ('particular','grupo') or m.role='mestre')) or (m.role='mestre' and audience in ('grupo','mestre'))))
);
