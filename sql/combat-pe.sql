alter table public.campaign_combat_undo add column actor_id text,add column before_pe int,add column actor_stamp timestamptz;
create or replace function public.controlar_combate(p_campaign text,p_action text,p_payload jsonb,p_token text,p_request uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 uid uuid:=auth.uid(); papel text; st jsonb; oldst jsonb; ordem jsonb; item jsonb; actor jsonb; target jsonb;
 actorid text; targetid text; arma jsonb; crittext text; modo text; i int; j int; n int; faces int; bonus int; atributo int;
 raw int; best int; total int; defesa int; dano int:=0; dados jsonb:='[]'; crit bool:=false; hit bool:=false;
 match text[]; mult int:=1; turno int; rodada int; hp int; alive bool; out jsonb; prior public.campaign_combat_requests%rowtype;
 undo_row public.campaign_combat_undo%rowtype; beforehp int; pe_cost int:=0; beforepe int; actor_stamp timestamptz; stamp timestamptz; expires int; label text;
 needsinit bool:=false; ini int; previtem jsonb; novo jsonb:='[]'; msg text; estado text;
begin
 if uid is null or p_request is null then raise exception 'Entre na sua conta.';end if;
 select role into papel from public.campaign_members where campaign_id=p_campaign and user_id=uid;
 if papel is null then raise exception 'Você não participa desta campanha.';end if;
 if p_action not in ('publicar','ocultar','iniciativa','rolar_iniciativa','atacar','passar','desfazer','condicao') then raise exception 'Ação inválida.';end if;
 if p_action in ('publicar','ocultar','iniciativa','desfazer','condicao') and papel<>'mestre' then raise exception 'Somente o mestre pode fazer isso.';end if;
 perform pg_advisory_xact_lock(hashtextextended('combat:'||p_campaign,0));
 select * into prior from public.campaign_combat_requests where request_id=p_request;
 if found then
  if prior.author_uid<>uid or prior.campaign_id<>p_campaign or prior.action<>p_action or prior.payload<>p_payload or prior.token is distinct from p_token then raise exception 'Identificador já utilizado.';end if;
  return prior.result;
 end if;
 select data,case when liberado then 'ativo' else 'oculto' end into st,estado from public.campaign_records where campaign_id=p_campaign and id='combate-visao-jogadores' for update;
 oldst:=coalesce(st,'{}');
 if p_action<>'rolar_iniciativa' and oldst->>'turnoId' is distinct from p_token then raise exception 'O turno mudou. Aguarde a atualização e tente novamente.';end if;
 if p_action='desfazer' then
  select * into undo_row from public.campaign_combat_undo where campaign_id=p_campaign for update;
  if not found or undo_row.after_token is distinct from p_token then raise exception 'Não há uma ação recente que possa ser desfeita.';end if;
  if undo_row.target_id is not null then
   select updated_at into stamp from public.campaign_characters where campaign_id=p_campaign and id=undo_row.target_id for update;
   if stamp is distinct from undo_row.target_stamp then raise exception 'A ficha mudou depois do ataque. Corrija os PV manualmente para preservar as alterações.';end if;
   update public.campaign_characters set data=jsonb_set(data,'{pvAtual}',to_jsonb(undo_row.before_hp)),updated_at=clock_timestamp() where campaign_id=p_campaign and id=undo_row.target_id;
  end if;
  if undo_row.actor_id is not null then
   select updated_at into stamp from public.campaign_characters where campaign_id=p_campaign and id=undo_row.actor_id for update;
   if stamp is distinct from undo_row.actor_stamp then raise exception 'A ficha do atacante mudou. Ajuste os PE manualmente para preservar as alterações.';end if;
   update public.campaign_characters set data=jsonb_set(data,'{peAtual}',to_jsonb(undo_row.before_pe)),updated_at=clock_timestamp() where campaign_id=p_campaign and id=undo_row.actor_id;
  end if;
  st:=undo_row.before_state;ordem:=st->'ordem';msg:='O mestre desfez a última ação automática.';
  delete from public.campaign_combat_undo where campaign_id=p_campaign;
 elsif p_action='ocultar' then
  st:='{"ordem":[]}'::jsonb;
 elsif p_action='publicar' then
  ordem:=p_payload->'ordem';
  if jsonb_typeof(ordem) is distinct from 'array' or jsonb_array_length(ordem)>60 then raise exception 'Ordem inválida.';end if;
  if exists(select 1 from jsonb_array_elements(ordem) e group by e->>'id' having count(*)>1) or exists(select 1 from jsonb_array_elements(ordem) e where coalesce(e->>'id','')='') then raise exception 'Combatentes inválidos.';end if;
  needsinit:=not coalesce((oldst->>'automatico')::boolean,false) or estado is distinct from 'ativo';
  if not needsinit then
   select coalesce(jsonb_agg(e||coalesce((select jsonb_build_object('iniciativaPendente',p->'iniciativaPendente','dadosIniciativa',p->'dadosIniciativa') from jsonb_array_elements(coalesce(oldst->'ordem','[]')) p where p->>'id'=e->>'id' limit 1),'{}'::jsonb) order by idx),'[]') into ordem from jsonb_array_elements(ordem) with ordinality as x(e,idx);
  end if;
  st:=jsonb_build_object('ordem',ordem,'turno',greatest(0,least(coalesce((p_payload->>'turno')::int,0),greatest(0,jsonb_array_length(ordem)-1))),'rodada',greatest(1,coalesce((p_payload->>'rodada')::int,1)),'automatico',true,'fase',coalesce(oldst->>'fase','ativo'),'iniciativaId',oldst->>'iniciativaId','ataqueRealizado',coalesce(oldst->'ataqueRealizado','false'),'condicoesTemporarias',coalesce(oldst->'condicoesTemporarias','[]'));
 elsif estado is distinct from 'ativo' then raise exception 'Não há combate ativo compartilhado.';
 end if;
 ordem:=coalesce(st->'ordem','[]');
 if p_action='iniciativa' or needsinit then
  for item in select value from jsonb_array_elements(ordem) loop
   select data into actor from public.campaign_characters where campaign_id=p_campaign and id=item->>'sheetId';
   atributo:=greatest(0,least(6,coalesce((actor->'atributos'->>'agl')::int,1)));
   bonus:=coalesce((actor->'pericias'->>'Iniciativa')::int,0);best:=case when atributo=0 then 21 else 0 end;
   for i in 1..case when atributo=0 then 2 else atributo end loop raw:=floor(random()*20)::int+1;best:=case when atributo=0 then least(best,raw) else greatest(best,raw) end;end loop;
   ini:=case when actor->>'tipo'='pj' then null else best+bonus end;
   novo:=novo||jsonb_build_array(jsonb_build_object('id',item->>'id','sheetId',item->>'sheetId','nome',item->>'nome','iniciativa',ini,'iniciativaPendente',actor->>'tipo'='pj','tipo',coalesce(actor->>'tipo','avulso'),'disponivel',coalesce((actor->>'pvAtual')::int,(actor->>'pv')::int,1)>0,'condicoes',coalesce(item->'condicoes','[]')));
  end loop;
  select coalesce(jsonb_agg(e order by (e->>'iniciativa')::int desc nulls last,idx),'[]') into ordem from jsonb_array_elements(novo) with ordinality as x(e,idx);
  st:=st||jsonb_build_object('ordem',ordem,'turno',0,'rodada',1,'ataqueRealizado',false,'iniciativaId',gen_random_uuid()::text,'fase',case when exists(select 1 from jsonb_array_elements(ordem) e where (e->>'iniciativaPendente')::boolean) then 'iniciativas' else 'ativo' end);msg:='Cada jogador deve rolar a própria iniciativa. A ordem será organizada automaticamente.';
 end if;
 if p_action='rolar_iniciativa' then
  if st->>'fase' is distinct from 'iniciativas' or st->>'iniciativaId' is distinct from p_payload->>'ciclo' then raise exception 'Esta rodada de iniciativas já terminou ou mudou.';end if;
  actorid:=p_payload->>'ator';
  select data into actor from public.campaign_characters where campaign_id=p_campaign and id=actorid and tipo='pj' and (papel='mestre' or owner_uid=uid);
  if actor is null then raise exception 'Você só pode rolar pela própria ficha.';end if;
  if not exists(select 1 from jsonb_array_elements(ordem) e where e->>'sheetId'=actorid and (e->>'iniciativaPendente')::boolean) then raise exception 'A iniciativa deste personagem já foi rolada ou ele não está no combate.';end if;
  atributo:=greatest(0,least(6,coalesce((actor->'atributos'->>'agl')::int,0)));bonus:=coalesce((actor->'pericias'->>'Iniciativa')::int,0);best:=case when atributo=0 then 21 else 0 end;
  for i in 1..case when atributo=0 then 2 else atributo end loop raw:=floor(random()*20)::int+1;dados:=dados||to_jsonb(raw);best:=case when atributo=0 then least(best,raw) else greatest(best,raw) end;end loop;
  total:=best+bonus;
  select jsonb_agg(case when e->>'sheetId'=actorid then e||jsonb_build_object('iniciativa',total,'iniciativaPendente',false,'dadosIniciativa',dados) else e end order by idx) into ordem from jsonb_array_elements(ordem) with ordinality as x(e,idx);
  select jsonb_agg(e order by (e->>'iniciativa')::int desc nulls last,idx) into ordem from jsonb_array_elements(ordem) with ordinality as x(e,idx);
  st:=st||jsonb_build_object('ordem',ordem,'turno',0,'rodada',1,'fase',case when exists(select 1 from jsonb_array_elements(ordem) e where (e->>'iniciativaPendente')::boolean) then 'iniciativas' else 'ativo' end);
  msg:=coalesce(actor->>'titulo','Personagem')||': iniciativa d20 '||dados::text||' + bônus '||bonus||' = '||total||'.';
  if exists(select 1 from public.campaign_characters where campaign_id=p_campaign and id=actorid) then
   insert into public.campaign_combat_actions(campaign_id,sheet_id,author_uid,tipo,texto,estado) values(p_campaign,actorid,uid,'rolagem',msg,'registrada');
  end if;
 end if;
 if p_action='condicao' then
  label:=trim(coalesce(p_payload->>'nome',''));expires:=coalesce((p_payload->>'rodadas')::int,0);
  if length(label) not between 1 and 60 or expires not between 0 and 99 then raise exception 'Informe condição e duração entre 0 e 99 rodadas.';end if;
  if not exists(select 1 from jsonb_array_elements(ordem) e where e->>'id'=p_payload->>'item') then raise exception 'Combatente não encontrado.';end if;
  select jsonb_agg(case when e->>'id'=p_payload->>'item' then jsonb_set(e,'{condicoes}',coalesce(e->'condicoes','[]')||to_jsonb(label)) else e end order by idx) into ordem from jsonb_array_elements(ordem) with ordinality as x(e,idx);
  st:=jsonb_set(st,'{ordem}',ordem);
  if expires>0 then st:=jsonb_set(st,'{condicoesTemporarias}',coalesce(st->'condicoesTemporarias','[]')||jsonb_build_array(jsonb_build_object('item',p_payload->>'item','nome',label,'ate',coalesce((st->>'rodada')::int,1)+expires)));end if;
  msg:='Condição adicionada: '||label||case when expires>0 then ' por '||expires||' rodada(s).' else ' (duração manual).' end;
 end if;
 if p_action in ('atacar','passar') then
  if st->>'fase'='iniciativas' then raise exception 'Aguarde todos rolarem a iniciativa.';end if;
  turno:=coalesce((st->>'turno')::int,0);rodada:=coalesce((st->>'rodada')::int,1);item:=ordem->turno;
  actorid:=p_payload->>'ator';
  if item is null or item->>'sheetId' is distinct from actorid then raise exception 'Ainda não é o turno deste personagem.';end if;
  select data into actor from public.campaign_characters where campaign_id=p_campaign and id=actorid and (papel='mestre' or (tipo='pj' and owner_uid=uid)) for update;
  if actor is null then
   if papel='mestre' and p_action='passar' then actor:=jsonb_build_object('titulo',item->>'nome');else raise exception 'Você só pode controlar a própria ficha de jogador.';end if;
  end if;
  if p_action='atacar' and coalesce((actor->>'pvAtual')::int,(actor->>'pv')::int,0)<=0 then raise exception 'Este personagem está com 0 PV. O mestre deve resolver a situação.';end if;
  if p_action='atacar' then
   if coalesce((st->>'ataqueRealizado')::boolean,false) then raise exception 'O ataque automático deste turno já foi usado. Encerre o turno; ações extras ficam com o mestre.';end if;
   targetid:=p_payload->>'alvo';
   if targetid is null or targetid=actorid or not exists(select 1 from jsonb_array_elements(ordem) e where e->>'sheetId'=targetid) then raise exception 'Escolha um NPC que esteja neste combate.';end if;
   select data into target from public.campaign_characters where campaign_id=p_campaign and id=targetid and (tipo='npc' or (papel='mestre' and tipo='pj')) for update;
   if target is null or coalesce((target->>'pvAtual')::int,(target->>'pv')::int,0)<=0 then raise exception 'Esse NPC não é um alvo disponível.';end if;
   i:=(p_payload->>'arma')::int;
   if i is null or i<0 or jsonb_typeof(actor->'ataques') is distinct from 'array' or i>=jsonb_array_length(actor->'ataques') then raise exception 'Selecione uma arma cadastrada na ficha.';end if;
   arma:=actor->'ataques'->i;modo:=p_payload->>'modo';
   pe_cost:=coalesce((arma->>'custoPE')::int,0);
   if pe_cost<0 or pe_cost>9999 then raise exception 'Custo de PE inválido na arma. Corrija a ficha.';end if;
   beforepe:=greatest(0,coalesce((actor->>'peAtual')::int,(actor->>'pe')::int,0));
   if beforepe<pe_cost then raise exception 'PE insuficiente: precisa de %, disponível %.',pe_cost,beforepe;end if;
   if modo not in ('corpo','distancia') or modo is null then raise exception 'Escolha o tipo de ataque.';end if;
   match:=regexp_match(trim(coalesce(arma->>'dano','')),'^(\d{1,2})d(4|6|8|10|12|20)(?:\s*([+-])\s*(\d{1,3}))?$','i');
   if match is null or match[1]::int not between 1 and 30 then raise exception 'Dano incompatível com ataque automático. Cadastre algo como 1d6 ou 1d8 + 2, ou resolva manualmente com o mestre.';end if;
   atributo:=greatest(0,least(6,coalesce((actor->'atributos'->>case when modo='corpo' then 'for' else 'agl' end)::int,0)));
   bonus:=coalesce((actor->'pericias'->>case when modo='corpo' then 'Luta' else 'Pontaria' end)::int,0);
   best:=case when atributo=0 then 21 else 0 end;
   for j in 1..case when atributo=0 then 2 else atributo end loop raw:=floor(random()*20)::int+1;dados:=dados||to_jsonb(raw);best:=case when atributo=0 then least(best,raw) else greatest(best,raw) end;end loop;
   total:=best+bonus;defesa:=coalesce((target->>'defesa')::int,10);hit:=total>=defesa;
   crittext:=coalesce(arma->>'critico','20');
   if crittext~'^([1-9]|1[0-9]|20)(/x[2-5])?$' then crit:=hit and best>=split_part(crittext,'/',1)::int;mult:=case when crit then coalesce(nullif(substring(crittext from '/x([2-5])'),'')::int,2) else 1 end;end if;
   if hit then
    n:=match[1]::int*mult;faces:=match[2]::int;
    for j in 1..n loop dano:=dano+floor(random()*faces)::int+1;end loop;
    dano:=greatest(0,dano+(case when match[3]='-' then -1 else 1 end)*coalesce(match[4]::int,0));
    beforehp:=coalesce((target->>'pvAtual')::int,(target->>'pv')::int,0);
    hp:=greatest(0,coalesce((target->>'pvAtual')::int,(target->>'pv')::int,0)-dano);
    if hp=0 then select jsonb_agg(case when e->>'sheetId'=targetid then e||'{"disponivel":false}'::jsonb else e end order by idx) into ordem from jsonb_array_elements(ordem) with ordinality as z(e,idx);end if;
    update public.campaign_characters set data=jsonb_set(data,'{pvAtual}',to_jsonb(hp)),updated_at=clock_timestamp() where campaign_id=p_campaign and id=targetid returning updated_at into stamp;
   end if;
   if pe_cost>0 then update public.campaign_characters set data=jsonb_set(data,'{peAtual}',to_jsonb(beforepe-pe_cost)),updated_at=clock_timestamp() where campaign_id=p_campaign and id=actorid returning updated_at into actor_stamp;end if;
   msg:=coalesce(actor->>'titulo','Personagem')||' atacou '||coalesce(target->>'titulo','NPC')||' com '||coalesce(arma->>'nome','arma')||': acerto '||total||case when hit then ', dano '||dano||case when crit then ' (crítico)' else '' end else ', errou' end||'.';
   if pe_cost>0 then msg:=msg||' Gasto: '||pe_cost||' PE.';end if;
  else msg:=coalesce(actor->>'titulo','Personagem')||' encerrou o turno sem ataque automático.';end if;
  if p_action='passar' then
  n:=jsonb_array_length(ordem);
  for j in 1..n loop
   turno:=turno+1;if turno>=n then turno:=0;rodada:=rodada+1;end if;
   select coalesce((data->>'pvAtual')::int,(data->>'pv')::int,0)>0 into alive from public.campaign_characters where campaign_id=p_campaign and id=ordem->turno->>'sheetId';
   if alive is distinct from false then exit;end if;
  end loop;
  -- Condições expiram no início da rodada informada, sem efeitos mecânicos implícitos.
  for previtem in select value from jsonb_array_elements(coalesce(st->'condicoesTemporarias','[]')) where (value->>'ate')::int<=rodada loop
   select jsonb_agg(case when e->>'id'=previtem->>'item' then jsonb_set(e,'{condicoes}',coalesce((select jsonb_agg(v) from jsonb_array_elements(e->'condicoes') v where v#>>'{}'<>previtem->>'nome'),'[]')) else e end order by idx) into ordem from jsonb_array_elements(ordem) with ordinality as x(e,idx);
   msg:=msg||' Condição encerrada: '||(previtem->>'nome')||'.';
  end loop;
  st:=st||jsonb_build_object('ordem',ordem,'turno',turno,'rodada',rodada,'ataqueRealizado',false,'condicoesTemporarias',coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(st->'condicoesTemporarias','[]')) e where (e->>'ate')::int>rodada),'[]'));
  else st:=st||jsonb_build_object('ordem',ordem,'ataqueRealizado',true);end if;
  if exists(select 1 from public.campaign_characters where campaign_id=p_campaign and id=actorid) then
   insert into public.campaign_combat_actions(campaign_id,sheet_id,author_uid,tipo,texto,estado) values(p_campaign,actorid,uid,'rolagem',msg,'registrada');
  end if;
 end if;
 if msg is not null then st:=st||jsonb_build_object('ultimaAcao',msg);end if;
 st:=st||jsonb_build_object('turnoId',gen_random_uuid()::text);
 if p_action in ('atacar','passar') then
  insert into public.campaign_combat_undo(campaign_id,before_state,after_token,target_id,before_hp,target_stamp,actor_id,before_pe,actor_stamp) values(p_campaign,oldst,st->>'turnoId',case when hit then targetid end,beforehp,stamp,case when pe_cost>0 then actorid end,beforepe,actor_stamp)
  on conflict(campaign_id) do update set before_state=excluded.before_state,after_token=excluded.after_token,target_id=excluded.target_id,before_hp=excluded.before_hp,target_stamp=excluded.target_stamp,actor_id=excluded.actor_id,before_pe=excluded.before_pe,actor_stamp=excluded.actor_stamp;
 elsif p_action<>'desfazer' then delete from public.campaign_combat_undo where campaign_id=p_campaign;end if;
 insert into public.campaign_records(campaign_id,id,liberado,data) values(p_campaign,'combate-visao-jogadores',p_action<>'ocultar',st) on conflict(campaign_id,id) do update set liberado=excluded.liberado,data=excluded.data;
 out:=jsonb_build_object('combate',st,'mensagem',coalesce(msg,'Combate atualizado.'),'acertou',hit,'dano',dano,'critico',crit,'dadosAcerto',dados,'totalAcerto',total);
 insert into public.campaign_combat_requests(request_id,campaign_id,author_uid,action,payload,token,result) values(p_request,p_campaign,uid,p_action,p_payload,p_token,out);
 return out;
end$$;
revoke all on function public.controlar_combate(text,text,jsonb,text,uuid) from public,anon;
grant execute on function public.controlar_combate(text,text,jsonb,text,uuid) to authenticated;

