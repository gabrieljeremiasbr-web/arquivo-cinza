create table public.character_progression (
  id uuid primary key default gen_random_uuid(),
  campaign_id text not null,
  character_id text not null,
  kind text not null check (kind in ('grant', 'upgrade', 'training', 'use')),
  target text not null default '',
  description text not null check (char_length(description) between 1 and 1000),
  status text not null check (status in ('pending', 'approved', 'rejected')),
  points integer not null check (points between -3 and 100),
  requested_by uuid not null,
  created_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 1000),
  foreign key (campaign_id, character_id) references public.campaign_characters(campaign_id, id) on delete cascade
);

create index character_progression_character_idx
  on public.character_progression (campaign_id, character_id, created_at desc, id desc);
alter table public.character_progression enable row level security;
alter publication supabase_realtime add table public.character_progression;
revoke all on public.character_progression from public, anon, authenticated;
grant select on public.character_progression to authenticated;

create policy character_progression_read on public.character_progression
for select to authenticated using (
  exists (
    select 1 from public.campaign_characters c
    where c.campaign_id = character_progression.campaign_id
      and c.id = character_progression.character_id
  )
);

-- Existing sheet editors still own the base values. Only the approval RPC can
-- write the progression metadata, and stale saves cannot overwrite an approval.
create function public.guard_character_progression() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.data := new.data - 'progression';
    elsif new.data->'progression' is distinct from old.data->'progression' then
      raise exception 'A evolução da ficha mudou. Atualize a página e tente novamente.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_character_progression() from public, anon, authenticated;
create trigger guard_character_progression before insert or update on public.campaign_characters
for each row execute function public.guard_character_progression();

create function public.manage_character_progression(
  p_campaign text, p_character text, p_action text,
  p_kind text default '', p_target text default '', p_description text default '',
  p_amount integer default 0, p_entry uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  member_role text;
  sheet public.campaign_characters%rowtype;
  entry public.character_progression%rowtype;
  sheet_data jsonb;
  progression jsonb;
  skill_names constant text[] := array[
    'Acrobacia','Adestramento','Artes','Atletismo','Atualidades','Ciências','Crime','Diplomacia',
    'Enganação','Fortitude','Furtividade','Iniciativa','Intimidação','Intuição','Investigação','Luta',
    'Medicina','Ocultismo','Percepção','Pilotagem','Pontaria','Profissão','Reflexos','Religião',
    'Sobrevivência','Tática','Tecnologia','Vontade'
  ];
  legacy boolean;
  cost integer;
  balance bigint;
  field text;
  increment integer;
  base_value integer;
  update_path text[];
begin
  p_kind := coalesce(p_kind, '');
  p_target := btrim(coalesce(p_target, ''));
  p_description := btrim(coalesce(p_description, ''));
  if actor is null or p_action is null or char_length(p_description) > 1000 then
    raise exception 'Solicitação inválida.';
  end if;

  select role into member_role from public.campaign_members
  where campaign_id = p_campaign and user_id = actor for share;
  if member_role is null then raise exception 'Sem acesso à campanha.'; end if;

  select * into sheet from public.campaign_characters
  where campaign_id = p_campaign and id = p_character
    and (member_role = 'mestre' or (tipo = 'pj' and owner_uid = actor))
  for update;
  if not found then raise exception 'Sem acesso à ficha.'; end if;

  if p_action = 'balance' then
    select coalesce(sum(points), 0) into balance from public.character_progression
    where campaign_id = p_campaign and character_id = p_character and status = 'approved';
    return jsonb_build_object('balance', balance);
  end if;

  if p_action = 'submit' then
    if p_entry is null or p_description = '' then raise exception 'Preencha a justificativa.'; end if;
    if exists (select 1 from public.character_progression
      where id = p_entry and campaign_id = p_campaign and character_id = p_character and requested_by = actor) then
      return '{}'::jsonb;
    end if;

    if p_kind = 'grant' and member_role = 'mestre' then
      if p_amount is null or p_amount not between 1 and 100 then raise exception 'Conceda entre 1 e 100 PP por registro.'; end if;
      insert into public.character_progression
        (id,campaign_id,character_id,kind,description,status,points,requested_by,reviewed_by,reviewed_at)
      values (p_entry,p_campaign,p_character,p_kind,p_description,'approved',p_amount,actor,actor,now());
      return '{}'::jsonb;
    end if;

    if p_kind not in ('upgrade','training','use') then raise exception 'Tipo de solicitação inválido.'; end if;
    legacy := coalesce(sheet.data->>'regras', '') = 'legado'
      or (coalesce(sheet.data->>'regras', '') = '' and not (coalesce(sheet.data->'atributos','{}') ? 'pre'));
    if p_kind = 'upgrade' then
      cost := case
        when p_target in ('pv','san','pe') then 1
        when p_target = 'habilidade' then 3
        when left(p_target,8) = 'pericia:' and (substring(p_target from 9) = any(skill_names)
          or (legacy and p_target = 'pericia:Persuasão')) then 2
        when left(p_target,9) = 'atributo:' and (substring(p_target from 10) in ('agl','for','int')
          or (legacy and substring(p_target from 10) in ('car','pec'))
          or (not legacy and substring(p_target from 10) in ('vig','pre'))) then 3
      end;
      if cost is null then raise exception 'Escolha uma melhoria válida.'; end if;
    elsif p_kind = 'use' and not (p_target = any(skill_names) or (legacy and p_target = 'Persuasão')) then
      raise exception 'Escolha uma perícia da ficha.';
    elsif p_kind = 'training' then
      p_target := '';
    end if;

    if (select count(*) from public.character_progression
        where campaign_id = p_campaign and character_id = p_character and status = 'pending') >= 50 then
      raise exception 'Já existem 50 pedidos aguardando revisão nesta ficha.';
    end if;
    insert into public.character_progression
      (id,campaign_id,character_id,kind,target,description,status,points,requested_by)
    values (p_entry,p_campaign,p_character,p_kind,p_target,p_description,'pending',coalesce(-cost,1),actor);
    return '{}'::jsonb;
  end if;

  if member_role <> 'mestre' or p_action not in ('approve','reject') then
    raise exception 'Somente o mestre pode decidir esta solicitação.';
  end if;
  select * into entry from public.character_progression
    where id = p_entry and campaign_id = p_campaign and character_id = p_character;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if entry.status <> 'pending' then
    if entry.status = (case when p_action = 'approve' then 'approved' else 'rejected' end) then
      return '{}'::jsonb;
    end if;
    raise exception 'Esta solicitação já foi revisada.';
  end if;

  if p_action = 'approve' and entry.kind = 'upgrade' then
    select coalesce(sum(points),0) into balance from public.character_progression
    where campaign_id = p_campaign and character_id = p_character and status = 'approved';
    if balance + entry.points < 0 then raise exception 'Saldo de PP insuficiente.'; end if;

    sheet_data := sheet.data;
    progression := coalesce(sheet_data->'progression', '{"bonuses":{},"abilities":[],"revision":0}');
    if entry.target = 'habilidade' then
      if progression->'abilities' ? entry.description then raise exception 'Esta habilidade já foi aprovada.'; end if;
      progression := jsonb_set(progression, '{abilities}', (progression->'abilities') || to_jsonb(entry.description));
    else
      field := split_part(entry.target, ':', 2);
      increment := case entry.target when 'pv' then 2 when 'san' then 2 else 1 end;
      if left(entry.target,9) = 'atributo:' then
        if not coalesce(sheet_data->'atributos' ? field,false) then raise exception 'O atributo não está mais disponível nesta ficha.'; end if;
        update_path := array['atributos',field];
        if coalesce((sheet_data #>> update_path)::integer,0) >= 10 then raise exception 'Este atributo já atingiu o limite de 10.'; end if;
      elsif left(entry.target,8) = 'pericia:' then
        update_path := array['pericias',field];
        if jsonb_typeof(sheet_data->'pericias') is distinct from 'object' then
          sheet_data := jsonb_set(sheet_data, '{pericias}', '{}');
        end if;
      else
        update_path := array[entry.target];
        if sheet_data->>(entry.target || 'Atual') is null then
          base_value := coalesce((sheet_data->>entry.target)::integer, case entry.target when 'pv' then 20 else 3 end);
          sheet_data := jsonb_set(sheet_data, array[entry.target || 'Atual'], to_jsonb(base_value));
        end if;
      end if;
      base_value := coalesce((sheet_data #>> update_path)::integer,
        case entry.target when 'pv' then 20 when 'san' then 3 when 'pe' then 3 else 0 end);
      sheet_data := jsonb_set(sheet_data, update_path, to_jsonb(base_value + increment));
      progression := jsonb_set(progression, array['bonuses',entry.target],
        to_jsonb(coalesce((progression->'bonuses'->>entry.target)::integer,0) + increment));
    end if;
    progression := jsonb_set(progression, '{revision}', to_jsonb((progression->>'revision')::integer + 1));
    update public.campaign_characters set data = jsonb_set(sheet_data, '{progression}', progression), updated_at = clock_timestamp()
    where campaign_id = p_campaign and id = p_character;
  end if;

  update public.character_progression
    set status = case when p_action = 'approve' then 'approved' else 'rejected' end,
      reviewed_by = actor, reviewed_at = now(), review_note = p_description
    where id = entry.id;
  return '{}'::jsonb;
end;
$$;
revoke all on function public.manage_character_progression(text,text,text,text,text,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.manage_character_progression(text,text,text,text,text,text,integer,uuid) to authenticated;
