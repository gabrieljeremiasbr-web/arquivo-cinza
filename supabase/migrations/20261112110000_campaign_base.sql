create table public.campaign_base (
 campaign_id text primary key references public.campaigns(id) on delete cascade,
 balance bigint not null default 0 check (balance between 0 and 100000000000),
 created_at timestamptz not null default now()
);
create table public.campaign_base_catalog (
 campaign_id text not null references public.campaign_base(campaign_id) on delete cascade,
 room_key text not null check (room_key in ('enfermaria','laboratorio','arquivo','oficina','seguranca')),
 level integer not null check (level between 1 and 3),
 price bigint not null check (price between 0 and 100000000000),
 benefit text not null check (length(benefit) between 1 and 2000),
 primary key (campaign_id,room_key,level)
);
create table public.campaign_base_rooms (
 campaign_id text not null references public.campaign_base(campaign_id) on delete cascade,
 room_key text not null,
 level integer not null check (level between 1 and 3),
 benefit text not null,
 primary key (campaign_id,room_key)
);
create table public.campaign_base_requests (
 id uuid primary key default gen_random_uuid(),
 campaign_id text not null references public.campaign_base(campaign_id) on delete cascade,
 author_uid uuid not null references auth.users(id),
 room_key text not null,
 level integer not null check (level between 1 and 3),
 price bigint not null check (price between 0 and 100000000000),
 benefit text not null,
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 operation_id uuid not null,
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 unique (campaign_id,operation_id)
);
create unique index base_pending_room on public.campaign_base_requests(campaign_id,room_key) where status='pending';
create table public.campaign_base_ledger (
 id uuid primary key default gen_random_uuid(),
 campaign_id text not null references public.campaign_base(campaign_id) on delete cascade,
 actor_uid uuid not null references auth.users(id),
 amount bigint not null check (amount between -100000000000 and 100000000000),
 reason text not null check (length(reason) between 1 and 500),
 balance_after bigint not null check (balance_after between 0 and 100000000000),
 request_id uuid unique references public.campaign_base_requests(id) on delete set null,
 operation_id uuid not null,
 created_at timestamptz not null default now(),
 unique(campaign_id,operation_id)
);
alter table public.campaign_base enable row level security;
alter table public.campaign_base_catalog enable row level security;
alter table public.campaign_base_rooms enable row level security;
alter table public.campaign_base_requests enable row level security;
alter table public.campaign_base_ledger enable row level security;
grant select on public.campaign_base,public.campaign_base_catalog,public.campaign_base_rooms,public.campaign_base_requests,public.campaign_base_ledger to authenticated;
create policy base_read on public.campaign_base for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=campaign_base.campaign_id and m.user_id=(select auth.uid()))
);
create policy base_catalog_read on public.campaign_base_catalog for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=campaign_base_catalog.campaign_id and m.user_id=(select auth.uid()))
);
create policy base_rooms_read on public.campaign_base_rooms for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=campaign_base_rooms.campaign_id and m.user_id=(select auth.uid()))
);
create policy base_requests_read on public.campaign_base_requests for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=campaign_base_requests.campaign_id and m.user_id=(select auth.uid()))
);
create policy base_ledger_read on public.campaign_base_ledger for select to authenticated using (
 exists(select 1 from public.campaign_members m where m.campaign_id=campaign_base_ledger.campaign_id and m.user_id=(select auth.uid()))
);

create function public.manage_campaign_base(p_campaign text,p_action text,p_payload jsonb,p_operation uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 papel text;
 saldo bigint;
 quantia bigint;
 motivo text;
 chave text;
 nivel integer;
 atual integer;
 oferta public.campaign_base_catalog%rowtype;
 pedido public.campaign_base_requests%rowtype;
 pedido_id uuid;
begin
 if auth.uid() is null or p_operation is null then raise exception 'Entre na sua conta.'; end if;
 select role into papel from public.campaign_members where campaign_id=p_campaign and user_id=auth.uid();
 if papel is null then raise exception 'Sem acesso à campanha.'; end if;
 if p_action not in ('initialize','funds','catalog','request','approve','reject') then raise exception 'Ação inválida.'; end if;
 if p_action <> 'request' and papel <> 'mestre' then raise exception 'Somente o mestre pode realizar esta ação.'; end if;

 if p_action='initialize' then
  insert into public.campaign_base(campaign_id) values(p_campaign) on conflict do nothing;
 end if;
 select balance into saldo from public.campaign_base where campaign_id=p_campaign for update;
 if not found then raise exception 'O mestre precisa preparar a base.'; end if;

 if p_action='initialize' then
  insert into public.campaign_base_catalog(campaign_id,room_key,level,price,benefit)
  select p_campaign,v.room_key,v.level,v.price,v.benefit from (values
   ('enfermaria',1,200000::bigint,'Material e espaço para atendimentos na base. O responsável realiza o teste da sua especialidade.'),
   ('enfermaria',2,400000::bigint,'Leitos e instrumentos para acompanhar a recuperação de feridos entre missões.'),
   ('enfermaria',3,600000::bigint,'Estrutura para estabilizar casos graves e coordenar cuidados especializados.'),
   ('laboratorio',1,200000::bigint,'Permite examinar amostras e vestígios com equipamento básico.'),
   ('laboratorio',2,400000::bigint,'Permite comparar amostras e registrar laudos com mais recursos.'),
   ('laboratorio',3,600000::bigint,'Instrumentos avançados para análises complexas autorizadas pelo mestre.'),
   ('arquivo',1,50000::bigint,'Organiza e conserva documentos e evidências dos casos.'),
   ('arquivo',2,150000::bigint,'Catálogo que facilita cruzar informações de casos anteriores.'),
   ('arquivo',3,300000::bigint,'Arquivo protegido e indexado para pesquisas extensas.'),
   ('oficina',1,100000::bigint,'Bancada e ferramentas para pequenos consertos de equipamentos.'),
   ('oficina',2,250000::bigint,'Equipamento para preparar ferramentas específicas para uma missão.'),
   ('oficina',3,500000::bigint,'Estrutura para reparos complexos aprovados pelo mestre.'),
   ('seguranca',1,100000::bigint,'Fechaduras e armazenamento protegido para provas e equipamentos.'),
   ('seguranca',2,250000::bigint,'Monitoramento e alarmes para avisar sobre movimentações suspeitas.'),
   ('seguranca',3,500000::bigint,'Proteção reforçada e planejamento de resposta a invasões.')
  ) as v(room_key,level,price,benefit)
  on conflict do nothing;
  return jsonb_build_object('ok',true);
 elsif p_action='funds' then
  if exists(select 1 from public.campaign_base_ledger where campaign_id=p_campaign and operation_id=p_operation) then
   if not exists(select 1 from public.campaign_base_ledger where campaign_id=p_campaign and operation_id=p_operation
     and amount=(p_payload->>'amount')::bigint and reason=btrim(p_payload->>'reason')) then
    raise exception 'Esta operação já foi registrada com outro valor. Abra um novo registro.';
   end if;
   return jsonb_build_object('ok',true);
  end if;
  quantia=(p_payload->>'amount')::bigint;
  motivo=btrim(p_payload->>'reason');
  if quantia is null or quantia=0 or abs(quantia)>100000000000 or coalesce(length(motivo),0) not between 1 and 500 then raise exception 'Preencha valor e motivo válidos.'; end if;
  if saldo+quantia not between 0 and 100000000000 then raise exception 'Saldo insuficiente ou valor acima do limite.'; end if;
  update public.campaign_base set balance=saldo+quantia where campaign_id=p_campaign;
  insert into public.campaign_base_ledger(campaign_id,actor_uid,amount,reason,balance_after,operation_id)
  values(p_campaign,auth.uid(),quantia,motivo,saldo+quantia,p_operation);
  return jsonb_build_object('ok',true);
 elsif p_action='catalog' then
  quantia=(p_payload->>'price')::bigint;
  motivo=btrim(p_payload->>'benefit');
  update public.campaign_base_catalog set price=quantia,benefit=motivo
  where campaign_id=p_campaign and room_key=p_payload->>'room_key' and level=(p_payload->>'level')::integer;
  if not found then raise exception 'Melhoria não encontrada.'; end if;
  return jsonb_build_object('ok',true);
 elsif p_action='request' then
  if exists(select 1 from public.campaign_base_requests where campaign_id=p_campaign and operation_id=p_operation) then return jsonb_build_object('ok',true); end if;
  chave=p_payload->>'room_key';
  select level into atual from public.campaign_base_rooms where campaign_id=p_campaign and room_key=chave;
  nivel=coalesce(atual,0)+1;
  select * into oferta from public.campaign_base_catalog where campaign_id=p_campaign and room_key=chave and level=nivel;
  if not found then raise exception 'Não há próxima melhoria para este cômodo.'; end if;
  if (p_payload ? 'expected_level' and (p_payload->>'expected_level')::integer<>oferta.level)
    or (p_payload ? 'expected_price' and (p_payload->>'expected_price')::bigint<>oferta.price)
    or (p_payload ? 'expected_benefit' and p_payload->>'expected_benefit'<>oferta.benefit)
  then raise exception 'O catálogo mudou. Atualize a base e confira o preço antes de solicitar.'; end if;
  if exists(select 1 from public.campaign_base_requests where campaign_id=p_campaign and room_key=chave and status='pending') then raise exception 'Já existe um pedido pendente para este cômodo.'; end if;
  insert into public.campaign_base_requests(campaign_id,author_uid,room_key,level,price,benefit,operation_id)
  values(p_campaign,auth.uid(),chave,nivel,oferta.price,oferta.benefit,p_operation);
  return jsonb_build_object('ok',true);
 end if;

 pedido_id=(p_payload->>'request_id')::uuid;
 select * into pedido from public.campaign_base_requests where campaign_id=p_campaign and id=pedido_id for update;
 if not found then raise exception 'Pedido não encontrado.'; end if;
 if (p_action='approve' and pedido.status='approved') or (p_action='reject' and pedido.status='rejected') then return jsonb_build_object('ok',true); end if;
 if pedido.status<>'pending' then raise exception 'Este pedido já foi decidido.'; end if;
 if p_action='reject' then
  update public.campaign_base_requests set status='rejected',decided_at=now() where id=pedido.id;
  return jsonb_build_object('ok',true);
 end if;
 select level into atual from public.campaign_base_rooms where campaign_id=p_campaign and room_key=pedido.room_key;
 if pedido.level<>coalesce(atual,0)+1 then raise exception 'O nível deste cômodo mudou. Recuse este pedido e crie outro.'; end if;
 if saldo<pedido.price then raise exception 'Saldo insuficiente para aprovar a melhoria.'; end if;
 update public.campaign_base set balance=saldo-pedido.price where campaign_id=p_campaign;
 insert into public.campaign_base_rooms(campaign_id,room_key,level,benefit)
 values(p_campaign,pedido.room_key,pedido.level,pedido.benefit)
 on conflict(campaign_id,room_key) do update set level=excluded.level,benefit=excluded.benefit;
 update public.campaign_base_requests set status='approved',decided_at=now() where id=pedido.id;
 insert into public.campaign_base_ledger(campaign_id,actor_uid,amount,reason,balance_after,request_id,operation_id)
 values(p_campaign,auth.uid(),-pedido.price,'Melhoria · '||pedido.room_key||' · nível '||pedido.level,saldo-pedido.price,pedido.id,p_operation);
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.manage_campaign_base(text,text,jsonb,uuid) from public,anon;
grant execute on function public.manage_campaign_base(text,text,jsonb,uuid) to authenticated;
