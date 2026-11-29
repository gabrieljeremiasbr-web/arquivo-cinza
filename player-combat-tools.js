export function calcularDano(expressao, random=Math.random){
 const m=String(expressao).trim().match(/^(\d{1,2})d(4|6|8|10|12|20)(?:\s*([+-])\s*(\d{1,3}))?$/i);
 if(!m||+m[1]<1||+m[1]>30)throw Error('Use uma expressão como 1d6 ou 2d8 + 3 (até 30 dados).');
 const dados=Array.from({length:+m[1]},()=>Math.floor(random()*+m[2])+1),bonus=(m[3]==='-'?-1:1)*Number(m[4]||0);
 return {dados,bonus,total:Math.max(0,dados.reduce((a,b)=>a+b,0)+bonus)};
}
export function calcularAcerto(atributo,bonus,random=Math.random){
 if(!Number.isInteger(atributo)||atributo<0||atributo>6||!Number.isInteger(bonus)||Math.abs(bonus)>999)throw Error('Confira o atributo e os bônus.');
 const dados=Array.from({length:atributo===0?2:atributo},()=>Math.floor(random()*20)+1);
 return {dados,total:(atributo===0?Math.min(...dados):Math.max(...dados))+bonus};
}
export function iniciarFerramentasCombate(api){
 const player=document.getElementById('player-combat-tools'),master=document.getElementById('master-combat-tools');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const status=el('p','');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 let identity='',signature='',epoch=0,historyList=null,loading=false;
 const drafts=new Map();
 function own(f){const c=api.context();return c.papel==='jogador'&&f.tipo==='pj'&&f.ownerUid===c.uid;}
 async function registro(f,tipo,texto){
  const c=api.context();if(!c.codigo||!own(f))throw Error('Sem permissão para registrar esta ação.');
  const {error}=await api.db.from('campaign_combat_actions').insert({id:crypto.randomUUID(),campaign_id:c.codigo,sheet_id:f.id,author_uid:c.uid,tipo,texto:texto.slice(0,2000),estado:tipo==='acao'?'pendente':'registrada'});
  if(error)throw error;await history();
 }
 async function run(button,fn){button.disabled=true;status.textContent='Salvando…';try{await fn();status.textContent='Salvo.';return true;}catch(e){status.textContent=e.message||'Não foi possível salvar.';return false;}finally{button.disabled=false;}}
 async function history(){
  const context=api.context();if(!context.codigo||!['mestre','jogador'].includes(context.papel))return;
  const c=api.context(),token=epoch;if(!c.codigo||!historyList||loading)return;loading=true;
  try{
   const {data,error}=await api.db.from('campaign_combat_actions').select('id,sheet_id,tipo,texto,estado,decisao,created_at').eq('campaign_id',c.codigo).order('created_at',{ascending:false}).limit(40);
   if(token!==epoch)return;if(error)throw error;historyList.replaceChildren();
   if(!data?.length)historyList.append(el('p','Nenhuma ação registrada ainda.'));
   for(const r of data||[]){const row=el('article',undefined,'combat-tool-event');const nome=api.sheets().find(f=>f.id===r.sheet_id)?.titulo||'Personagem';row.append(el('strong',nome+' · '+(r.estado==='pendente'?'Aguardando mestre':r.estado==='resolvida'?'Resolvida':'Registrada')),el('small',new Date(r.created_at).toLocaleString('pt-BR')),el('p',r.texto));if(r.decisao)row.append(el('p','Mestre: '+r.decisao));
    if(c.papel==='mestre'&&r.tipo==='acao'&&r.estado==='pendente'){
     const form=el('form'),input=el('textarea');input.rows=2;input.maxLength=2000;input.placeholder='Descreva o resultado da ação';input.required=true;input.setAttribute('aria-label','Resultado da ação de '+nome);const b=el('button','Resolver ação','outline');b.type='submit';form.append(input,b);form.onsubmit=e=>{e.preventDefault();run(b,async()=>{if(api.context().papel!=='mestre')throw Error('Sem permissão');const {data,error}=await api.db.from('campaign_combat_actions').update({estado:'resolvida',decisao:input.value.trim()}).eq('campaign_id',c.codigo).eq('id',r.id).select('id').single();if(error||!data)throw Error('Não foi possível resolver a ação.');await history();});};row.append(form);
    }
    historyList.append(row);
   }
  }catch{if(token===epoch)status.textContent='Histórico indisponível. Verifique sua conexão.';}finally{loading=false;}
 }
 function render(){
  const c=api.context(),dest=c.papel==='mestre'?master:player;if(!dest)return;
  player.replaceChildren();master.replaceChildren();historyList=null;
  if(!c.codigo||!['mestre','jogador'].includes(c.papel))return;
  const root=el('section',undefined,'combat-tools');root.append(el('h4',c.papel==='mestre'?'Ações dos jogadores':'Ataques e ações'));dest.append(root);root.append(status);if(c.combate?.ultimaAcao){const last=el('p','Última ação: '+c.combate.ultimaAcao,'combat-tool-event');last.setAttribute('role','status');root.append(last);}
  if(c.papel==='jogador')for(const f of api.sheets().filter(own)){
   const box=el('details',undefined,'combat-tool-card');box.append(el('summary','Ações · '+f.titulo));box.open=true;
   const entry=c.combate?.ordem?.find(x=>x.sheetId===f.id);if(entry?.condicoes?.length)box.append(el('p','Condições: '+entry.condicoes.join(', ')));else box.append(el('p','Sem condições compartilhadas pelo mestre.'));
   const current=c.combate?.ordem?.[c.combate?.turno];if(c.combate?.fase!=='iniciativas'&&current?.sheetId===f.id){const turn=el('p','É SUA VEZ!','combat-your-turn');turn.setAttribute('role','status');box.append(turn);box.open=true;}
   const initBox=el('section',undefined,'combat-initiative-card');
   initBox.append(el('h4','Iniciativa · '+f.titulo));
   const pending=c.combate?.fase==='iniciativas'&&entry?.iniciativaPendente;
   const initiativeButton=el('button',pending?'Rolar minha iniciativa':'Iniciativa '+(entry&&!entry.iniciativaPendente&&entry.iniciativa!=null?'· '+entry.iniciativa:'aguardando'),'primary');initiativeButton.type='button';initiativeButton.disabled=!pending;
   initiativeButton.onclick=async()=>{initiativeButton.disabled=true;status.textContent='Rolando iniciativa…';try{const r=await api.auto('rolar_iniciativa',{ator:f.id,ciclo:c.combate.iniciativaId});status.textContent=r.mensagem;await history();}catch(e){status.textContent=e.message||'Não foi possível rolar a iniciativa.';initiativeButton.disabled=false;}};
   initBox.append(initiativeButton);
   if(pending)initBox.append(el('p','Role sua Agilidade + Iniciativa. Os dados definem a ordem dos turnos automaticamente.'));
   else if(entry&&!entry.iniciativaPendente&&entry.iniciativa!=null){
    initBox.append(el('p','Resultado: '+entry.iniciativa+(entry.dadosIniciativa?.length?' · d20: '+entry.dadosIniciativa.join(', '):'')+(c.combate?.fase==='iniciativas'?' · Aguardando os demais jogadores.':' · Posição '+((c.combate.ordem||[]).indexOf(entry)+1)+' na ordem dos turnos.')));
   }else initBox.append(el('p',entry?'Aguarde o mestre iniciar uma nova rodada de iniciativas.':'O mestre precisa adicionar seu personagem e compartilhar o combate para liberar a rolagem.'));
   root.append(initBox);
   const automatic=el('section',undefined,'combat-auto-attack');
   automatic.append(el('h5','Atacar um NPC'));
   if(!c.combate?.automatico){automatic.append(el('p','O mestre precisa compartilhar o combate novamente para ativar a iniciativa e os ataques automáticos.'));}
   else{
    const alvo=el('select');alvo.setAttribute('aria-label','NPC alvo');alvo.add(new Option('Escolha o NPC alvo',''));
    for(const t of c.combate.ordem||[])if(t.tipo==='npc'&&t.sheetId&&t.disponivel!==false)alvo.add(new Option(t.nome,t.sheetId));
    const weapon=el('select');weapon.setAttribute('aria-label','Arma para ataque automático');(f.ataques||[]).forEach((a,i)=>weapon.add(new Option((a.nome||'Arma')+' · '+(Number(a.custoPE)||0)+' PE',String(i))));
    const mode=el('select');mode.setAttribute('aria-label','Tipo de ataque');mode.add(new Option('Corpo a corpo · Força + Luta','corpo'));mode.add(new Option('À distância · Agilidade + Pontaria','distancia'));
    const attack=el('button','Atacar','primary'),pass=el('button','Encerrar meu turno','outline');attack.type=pass.type='button';
    const isTurn=c.combate?.fase!=='iniciativas'&&current?.sheetId===f.id;
    attack.disabled=!isTurn||c.combate?.ataqueRealizado||!(f.ataques||[]).length;pass.disabled=!isTurn;
    automatic.append(alvo,weapon,mode,attack,pass,el('small','Usa dano, crítico e custo de PE cadastrados na arma. Desconta PE mesmo se errar; sem PE suficiente, o ataque é bloqueado. Rola no servidor, desconta o dano se acertar sem encerrar o turno. Depois, clique em Encerrar meu turno. Bônus situacionais, resistências, ataques extras devem ser resolvidos manualmente pelo mestre.'));
    const execute=async(action,payload)=>{attack.disabled=pass.disabled=true;status.textContent='Resolvendo turno…';try{const r=await api.auto(action,payload);status.textContent=r.mensagem;await history();}catch(e){status.textContent=e.message||'Não foi possível resolver o ataque.';attack.disabled=!isTurn||c.combate?.ataqueRealizado||!(f.ataques||[]).length;pass.disabled=!isTurn;}};
    attack.onclick=()=>{if(!alvo.value){status.textContent='Escolha um NPC alvo.';return;}execute('atacar',{ator:f.id,alvo:alvo.value,arma:Number(weapon.value),modo:mode.value});};
    pass.onclick=()=>execute('passar',{ator:f.id});
   }
   box.append(automatic);
   const roll=el('details',undefined,'combat-roll-panel');roll.open=false;roll.append(el('summary','Rolagens manuais (sem aplicar dano)'));
   const weapons=el('select');weapons.setAttribute('aria-label','Arma de '+f.titulo);const attacks=Array.isArray(f.ataques)?f.ataques:[];attacks.forEach((a,i)=>weapons.add(new Option(a.nome||'Ataque '+(i+1),String(i))));
   if(!attacks.length)weapons.add(new Option('Ataque personalizado','0'));
   const attr=el('select');attr.setAttribute('aria-label','Atributo do ataque');for(const [key,name] of [['for','Força'],['agl','Agilidade']])attr.add(new Option(name,key));
   const skill=el('select');skill.setAttribute('aria-label','Perícia de ataque');for(const n of ['Luta','Pontaria'])skill.add(new Option(n,n));
   const extra=el('input');extra.type='number';extra.min='-99';extra.max='99';extra.step='1';extra.value='0';
   const damage=el('input');damage.placeholder='Ex.: 1d6 + 2';damage.maxLength=30;
   const out=el('p','Os resultados não aplicam dano nem crítico automaticamente.');out.setAttribute('role','status');
   const rollGrid=el('div',undefined,'combat-roll-grid');roll.append(rollGrid);const label=(name,input)=>{const l=el('label',name);l.append(input);rollGrid.append(l);};
   label('Arma',weapons);label('Atributo',attr);label('Perícia',skill);label('Bônus adicional',extra);label('Expressão de dano',damage);
   const fill=()=>{const raw=attacks[+weapons.value]?.dano||'';damage.value=/^\s*\d{1,2}d(?:20|12|10|8|6|4)(?:\s*[+-]\s*\d{1,3})?\s*$/i.test(raw)?raw:'';};weapons.onchange=fill;fill();
   const hit=el('button','Rolar acerto','outline'),hurt=el('button','Rolar dano','outline');hit.type=hurt.type='button';
   const announce=async(button,text)=>{out.textContent=text;try{await registro(f,'rolagem',text);status.textContent='Rolagem registrada (informada pelo jogador). O mestre decide o resultado.';}catch{status.textContent='O resultado está na tela, mas não foi registrado no histórico. Não repita a rolagem só para reenviar.';}finally{button.disabled=false;}};
   hit.onclick=()=>{try{const bonus=Number(f.pericias?.[skill.value]||0)+Number(extra.value);const r=calcularAcerto(Number(f.atributos?.[attr.value]||0),bonus);hit.disabled=true;announce(hit,(attacks[+weapons.value]?.nome||'Ataque')+' · '+attr.value.toUpperCase()+' + '+skill.value+' · d20 ['+r.dados.join(', ')+'] · bônus '+bonus+' · total '+r.total);}catch(e){out.textContent=e.message;}};
   hurt.onclick=()=>{try{const r=calcularDano(damage.value);hurt.disabled=true;announce(hurt,(attacks[+weapons.value]?.nome||'Ataque')+' · dano '+damage.value+' · dados ['+r.dados.join(', ')+'] · total '+r.total);}catch(e){out.textContent=e.message;}};
   roll.append(hit,hurt,out,el('small','Acerto: role os d20 do atributo e use o maior; atributo 0 usa o menor de 2d20. Some o treinamento e o bônus. Crítico e modificadores situacionais são resolvidos pelo mestre.'));
   box.append(roll);
   const abilities=el('details');abilities.append(el('summary','Habilidades usadas'));
   const used=Array.isArray(f.combateHabilidadesUsadas)?f.combateHabilidadesUsadas:[];
   for(const ability of api.abilities(f)){
    const l=el('label',undefined,'combat-ability-check'),check=el('input');check.type='checkbox';check.checked=used.includes(ability);l.append(check,el('span',ability));
    check.onchange=async()=>{const marcado=check.checked;const ok=await run(check,async()=>{const fresh=api.sheets().find(x=>x.id===f.id);if(!fresh||!own(fresh))throw Error('Sem permissão');const list=new Set(fresh.combateHabilidadesUsadas||[]);if(check.checked)list.add(ability);else list.delete(ability);await api.saveOwn({...fresh,combateHabilidadesUsadas:[...list]});});if(!ok)check.checked=!marcado;};abilities.append(l);
   }
   abilities.append(el('small','Marcação manual: não gasta PE nem renova usos automaticamente. Desmarque quando o mestre autorizar uma nova cena ou missão.'));
   box.append(abilities);
   const form=el('form'),text=el('textarea');text.rows=3;text.maxLength=1500;text.required=true;text.placeholder='Ex.: Quero ajudar o aliado a alcançar uma cobertura.';text.setAttribute('aria-label','Declarar ação de '+f.titulo);text.value=drafts.get(f.id)||'';text.oninput=()=>drafts.set(f.id,text.value);const send=el('button','Enviar ação ao mestre','primary');send.type='submit';form.append(el('h5','Declarar ação'),text,send);form.onsubmit=e=>{e.preventDefault();if(!text.value.trim())return;run(send,async()=>{await registro(f,'acao',text.value.trim());drafts.delete(f.id);text.value='';});};box.append(form);root.append(box);
  }
  const h=el('details',undefined,'combat-tool-card');h.append(el('summary',c.papel==='mestre'?'Histórico e ações pendentes':'Seu histórico de ações'));h.open=c.papel==='mestre';historyList=el('div');h.append(historyList);root.append(h);
 }
 function sync(){const c=api.context();const id=c.codigo+'|'+c.uid+'|'+c.papel;if(id!==identity){identity=id;signature='';epoch++;loading=false;}const sig=JSON.stringify([id,c.combate,api.sheets().filter(f=>c.papel==='mestre'||own(f)).map(f=>[f.id,f.titulo,f.ataques,f.pericias,f.atributos,f.habilidades,f.combateHabilidadesUsadas])]);if(sig!==signature){signature=sig;render();history();}}
 const timer=setInterval(()=>{if(!document.hidden)history();},10000);window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
 return {sync,registro};
}
