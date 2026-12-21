// Painel independente: conteúdo renderizado como texto, sem HTML de usuários.
export function iniciarPainel(api) {
 const tipos=['Caso','Pista','Suspeito','Pergunta em aberto','Personagem','Local','Documento','Anotação','Habilidade','Inimigo'];
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const root=el('section',null,'arquivo-workspace');root.id='arquivo-workspace';
 const heading=el('header',null,'arquivo-heading'); const title=el('div');title.append(el('small','DOSSIÊS · CENTRAL DA MESA'),el('h3','Arquivo de investigação'),el('p','Organize a verdade. Escolha o que revelar.'));heading.append(title);root.append(heading);
 const overview=el('section',null,'arquivo-case-overview');const overviewCopy=el('div',null,'arquivo-case-copy');const overviewLabel=el('small','DOSSIÊ ATIVO');const overviewTitle=el('h4','Sua investigação');const overviewText=el('p','Reúna casos, pistas e pessoas envolvidas em um arquivo organizado.');overviewCopy.append(overviewLabel,overviewTitle,overviewText);const overviewStats=el('div',null,'arquivo-case-stats');overview.append(overviewCopy,overviewStats);root.append(overview);
 const playerView=el('section',null,'arquivo-player-view');playerView.setAttribute('aria-live','polite');const playerViewHeading=el('div');playerViewHeading.append(el('small','VISÃO DO JOGADOR'));const playerViewTitle=el('h4','Área de investigação do jogador');const playerViewCopy=el('p','Você verá somente os registros que o mestre liberou para a campanha.');playerView.append(playerViewHeading,playerViewTitle,playerViewCopy);playerView.hidden=true;root.append(playerView);
 const shortcuts=el('nav',null,'arquivo-shortcuts');shortcuts.setAttribute('aria-label','Acesso rápido à investigação');
 const shortcutItems=[['records','⌕','Arquivo geral','Casos, documentos e envolvidos'],['clues','⚑','Pistas','Prepare e libere pistas aos jogadores'],['board','▧','Quadro de pistas','Conecte as descobertas'],['riddles','◇','Enigmas','Desafios e celulares'],['sheets','♙','Fichas','Consulte os personagens']];
 const shortcutButtons={};shortcutItems.forEach(([key,icon,label,description])=>{const button=el('button',null,'arquivo-shortcut');button.type='button';button.dataset.shortcut=key;button.setAttribute('aria-label',`${label}: ${description}`);const symbol=el('span',icon,'arquivo-shortcut-icon');symbol.setAttribute('aria-hidden','true');const copy=el('span',null,'arquivo-shortcut-copy');copy.append(el('strong',label),el('small',description));button.append(symbol,copy,el('span','↗','arquivo-shortcut-arrow'));shortcuts.append(button);shortcutButtons[key]=button;});root.append(shortcuts);
 const clueMode=el('section',null,'arquivo-clue-mode');clueMode.append(el('strong','Área exclusiva de pistas'),el('p','Aqui ficam somente os registros classificados como Pista. Prepare cada uma como reservada e libere individualmente quando quiser. O botão de liberação em massa, nesta área, libera apenas pistas.'));clueMode.hidden=true;root.append(clueMode);
 const spotlights=el('section',null,'arquivo-spotlights');const clueSpotlight=el('section',null,'arquivo-spotlight');const peopleSpotlight=el('section',null,'arquivo-spotlight');clueSpotlight.append(el('small','EM FOCO'),el('h4','Pistas em destaque'));peopleSpotlight.append(el('small','ENVOLVIDOS'),el('h4','Pessoas da investigação'));const clueSpotlightList=el('div',null,'arquivo-spotlight-list');const peopleSpotlightList=el('div',null,'arquivo-spotlight-list');clueSpotlight.append(clueSpotlightList);peopleSpotlight.append(peopleSpotlightList);spotlights.append(clueSpotlight,peopleSpotlight);root.append(spotlights);
 const status=el('p',null,'arquivo-status');status.setAttribute('role','status');root.append(status);
 const tools=el('div',null,'arquivo-tools');const search=el('input');search.type='search';search.placeholder='Buscar título, conteúdo ou caso…';search.setAttribute('aria-label','Buscar no arquivo');const category=el('select');category.setAttribute('aria-label','Filtrar categoria');['Todos os tipos',...tipos].forEach(t=>category.add(new Option(t,t)));const visibility=el('select');visibility.setAttribute('aria-label','Filtrar visibilidade');['Todas as visibilidades','Reservado','Liberado'].forEach(t=>visibility.add(new Option(t,t)));const importButton=el('button','Importar registros existentes','outline');importButton.type='button';const add=el('button','＋ Novo registro','primary');add.type='button';const releaseAll=el('button','Liberar todos aos jogadores','outline');releaseAll.type='button';const preview=el('button','Ver como jogador','outline');preview.type='button';tools.append(search,category,visibility,add,releaseAll,importButton,preview);root.append(tools);
 const layout=el('div',null,'arquivo-layout'),list=el('div',null,'arquivo-list'),aside=el('aside',null,'arquivo-dice');layout.append(list,aside);root.append(layout);
 const asideSummary=el('section',null,'arquivo-dossier-summary');asideSummary.append(el('small','VISÃO GERAL'),el('h4','Este dossiê'));const summaryRows=el('div',null,'arquivo-summary-rows');asideSummary.append(summaryRows);aside.append(asideSummary,el('small','TESTES & DESTINO'),el('h4','Mesa de dados'));const dicebox=el('div',null,'arquivo-dice-buttons');aside.append(dicebox);const qty=el('input');qty.type='number';qty.min='1';qty.max='20';qty.value='1';const qlabel=el('label','Quantidade de dados');qlabel.append(qty);aside.append(qlabel);const result=el('output','Escolha um dado','arquivo-dice-result');result.setAttribute('aria-live','polite');aside.append(result); const hist=el('div',null,'arquivo-history');aside.append(el('h4','Últimas rolagens'),hist);
 let rows=[],stop=null,context='',playerPreview=false,rolling=false,activeSection='records';let history=[];
 const key=()=>api.localKey('arquivo-painel');const read=()=>{try{return JSON.parse(localStorage.getItem(key())||'[]')}catch{return []}};


 function ensureGabrielClues(){
  if(role()==='jogador')return;
  const current=read();
  const clues=[
   ['gabriel-pista-casa-documentos','Documentos suspeitos na casa de Gabriel','Na casa de Gabriel, os investigadores encontram objetos e documentos que indicam envolvimento com atividades suspeitas. O conteúdo específico deve ser definido pelo mestre conforme a investigação.'],
   ['gabriel-pista-carta-verdadeira','Carta verdadeira de Gabriel para a mãe','Encontrada na casa de Gabriel. A carta é um aviso verdadeiro escrito por Gabriel para a mãe: “Mãe, se esta carta chegou até você, preciso que tome muito cuidado com quem está ao seu redor. Não acredite em qualquer pessoa, principalmente na minha irmã. Não sei exatamente o que ela pode ter contado, mas, por favor, não confie cegamente no que ela disser. Ela provavelmente está mentindo. Eu queria poder explicar tudo pessoalmente, mas, neste momento, não sei em quem posso confiar. Tem coisas acontecendo que saíram completamente do controle, e tenho medo de que você acabe envolvida nisso também. Por favor, não tente me procurar e não conte a ninguém sobre esta carta. Só preciso que confie em mim desta vez. Com carinho, Gabriel.”'];
   ['gabriel-pista-carro-sangue','Carro de Gabriel com sangue','O carro de Gabriel está abandonado e apresenta marcas de sangue. Não há sinais claros de que ele tenha conseguido se defender.'],
   ['gabriel-pista-porta-malas','Indícios no porta-malas','O porta-malas apresenta sinais de que pode ter sido usado para transportar alguém.'],
   ['gabriel-pista-endereco-oficina','Endereço da oficina','Entre os pertences ou documentos encontrados no carro está o endereço da oficina onde Gabriel trabalha.'],
   ['gabriel-pista-pegadas-oficina','Pegadas de sangue na oficina','A oficina parece ter sido revirada. Há pegadas de sangue e sinais de passagem recente. Uma área permanece trancada.'],
   ['gabriel-pista-mae-conflitos','Relato da mãe de Gabriel','A mãe conta que Gabriel discutia frequentemente com a irmã, Letícia, e com Marcos, um antigo amigo de quem se afastou.'],
   ['gabriel-pista-marcos-carlos','O relato de Marcos sobre Carlos Cabanga','Marcos revela que Gabriel conseguiu um trabalho ligado a Carlos Cabanga, um dos chefes da máfia. Ele alerta que se aproximar desse homem é perigoso e afirma que Letícia sabe mais sobre o assunto.'],
   ['gabriel-pista-chave-oficina','Chave da oficina','Depois do confronto com os quatro invasores, os investigadores podem encontrar uma chave que abre a área trancada da oficina.'],
   ['gabriel-pista-leticia','O envolvimento de Letícia','As evidências e o interrogatório apontam que Letícia estava envolvida no conflito e tentou assassinar o irmão. Gabriel conseguiu fugir.'],
   ['gabriel-pista-gabriel-ferido','Gabriel encontrado na oficina','Na área trancada da oficina, os investigadores encontram Gabriel ferido, em estado crítico e quase morto.'],
   ['gabriel-pista-escritorio-mortos','Mortos no escritório','Ao chegarem ao escritório, os investigadores encontram homens ligados à máfia mortos. Quem os matou e o que aconteceu ali ainda precisam ser esclarecidos.']
  ].map(([id,titulo,texto])=>({id,tipo:'Pista',titulo,caso:'Caso 01 — O desaparecimento de Gabriel',texto,liberado:false}));
  const known=new Set(current.map(item=>item.id));
  const additions=clues.filter(item=>!known.has(item.id));
  if(additions.length)localStorage.setItem(key(),JSON.stringify([...additions,...current]));
 }
 const role=()=>api.context().papel; const canEdit=()=>role()!=='jogador'&&!playerPreview;
 let luaSeedStarted=false;
 function criarLuaLoja(){
  return {
   id:'npc-lua-loja',
   tipo:'Personagem',
   titulo:'Lua — Proprietária da cafeteria',
   caso:'NPC · Comércio',
   texto:`LUA
NPC · PROPRIETÁRIA DA CAFETERIA

Aparência: cabelos longos vermelho-escuros presos em um coque volumoso e bagunçado. Usa camisa preta, calça escura, sapatos pretos e avental marrom com o símbolo de uma xícara.

Personalidade: reservada, observadora, sarcástica e pouco comunicativa. Reconhece clientes frequentes e memoriza rostos, horários e hábitos. Não gosta de perguntas sobre sua vida.

LOJA — CAFETERIA DA LUA
Lua atende os clientes e também vende suprimentos úteis para investigadores. Os jogadores podem conversar com ela para consultar o estoque e negociar.

CATÁLOGO INICIAL
• Kit de investigação — conjunto básico para coleta e organização de evidências.
• Lanterna compacta — iluminação para locais escuros.
• Pilhas extras — reposição para lanternas e equipamentos.
• Luvas descartáveis — proteção durante a análise de objetos.
• Gravador portátil — registro de conversas e depoimentos.
• Caderno de campo — anotações, mapas e observações.
• Kit de primeiros socorros — cuidados básicos para ferimentos leves.

Preços e disponibilidade: definidos pelo mestre durante a sessão. O catálogo é uma referência inicial e pode ser editado no registro da Lua.

Frase característica: "Vai querer o de sempre ou hoje pretende me surpreender?"`,
   habilidades:'Memória excelente; observação; negociação discreta.',
   atributos:'INT 2, PRE 2, AGI 1, VIG 1, FOR 0',
   defesa:10,
   dificuldade:15,
   liberado:true
  };
 }
 async function garantirLuaNaCampanha(){
  if(role()!=='mestre'||luaSeedStarted)return;
  if(rows.some(r=>r.id==='npc-lua-loja'))return;
  luaSeedStarted=true;
  const record=criarLuaLoja();
  try{
   if(api.context().codigo){await api.save(record);}
   else{
    const current=read();
    if(!current.some(r=>r.id===record.id)){current.unshift(record);localStorage.setItem(key(),JSON.stringify(current));}
    rows=read();render();
   }
   msg('Lua foi adicionada ao arquivo como NPC com sua loja liberada aos jogadores.');
  }catch(error){luaSeedStarted=false;msg('Não foi possível cadastrar Lua na campanha. Verifique a conexão e tente novamente.');}
 }
 const masterMount=document.getElementById('master-panel-arquivo'),playerMount=document.getElementById('player-investigation-area');
 function mountForRole(){const target=role()==='jogador'?playerMount:masterMount;if(target&&root.parentElement!==target)target.append(root)}
 const msg=t=>status.textContent=t;
 function drawHistory(){hist.replaceChildren();history.slice(0,30).forEach(h=>hist.append(el('p',`${h.time} · ${h.count}d${h.sides}: [${h.values.join(', ')}] = ${h.values.reduce((a,b)=>a+b,0)}`)));}
 [4,6,8,10,12,20].forEach(sides=>{const b=el('button','d'+sides);b.type='button';dicebox.append(b);b.onclick=async()=>{if(rolling)return;const count=Number(qty.value);if(!Number.isInteger(count)||count<1||count>20){result.textContent='Escolha de 1 a 20 dados.';return;}rolling=true;dicebox.querySelectorAll('button').forEach(x=>x.disabled=true);result.classList.add('rolling');result.textContent='Rolando…';await new Promise(r=>setTimeout(r,650));const values=Array.from({length:count},()=>{let v;const max=Math.floor(4294967296/sides)*sides;do{v=crypto.getRandomValues(new Uint32Array(1))[0]}while(v>=max);return v%sides+1});result.textContent=`${count}d${sides} · ${values.join(' + ')} = ${values.reduce((a,b)=>a+b,0)}`;result.classList.remove('rolling');history.unshift({time:new Date().toLocaleTimeString('pt-BR'),sides,count,values});history=history.slice(0,100);try{localStorage.setItem(api.localKey('arquivo-rolagens'),JSON.stringify(history))}catch{msg('Não foi possível salvar o histórico neste navegador.')}drawHistory();rolling=false;dicebox.querySelectorAll('button').forEach(x=>x.disabled=false);};});
 function renderSpotlight(target,entries,empty){target.replaceChildren();if(!entries.length){target.append(el('p',empty,'arquivo-spotlight-empty'));return;}entries.slice(0,3).forEach(record=>{const card=el('button',null,'arquivo-spotlight-item');card.type='button';const meta=el('small',record.tipo.toUpperCase());const title=el('strong',record.titulo||'Sem título');const excerpt=el('span',(record.texto||record.caso||'Registro da investigação').replace(/\s+/g,' ').slice(0,112));card.append(meta,title,excerpt);card.onclick=()=>{search.value=record.titulo||'';category.selectedIndex=0;openShortcut('records');render()};target.append(card);});}
 function render(){mountForRole();clueMode.hidden=activeSection!=='clues';category.disabled=activeSection==='clues';if(activeSection==='clues')category.value='Pista';add.textContent=activeSection==='clues'?'＋ Nova pista':'＋ Novo registro';releaseAll.textContent=activeSection==='clues'?'Liberar todas as pistas':'Liberar todos aos jogadores';queueMicrotask(() => window.dispatchEvent(new Event('command-data-change')));const isPlayer=role()==='jogador';const isPlayerView=isPlayer||playerPreview;playerView.hidden=!isPlayerView;playerViewTitle.textContent=isPlayer?'Área de investigação do jogador':'Prévia da visão do jogador';playerViewCopy.textContent=isPlayer?'Você verá somente os registros que o mestre liberou para a campanha.':'Esta prévia mostra apenas o conteúdo que os jogadores podem consultar.';visibility.hidden=isPlayer;add.hidden=!canEdit();releaseAll.hidden=!canEdit();importButton.hidden=!canEdit();preview.hidden=isPlayer;preview.textContent=playerPreview?'Voltar ao mestre':'Ver como jogador';const visibleRows=rows.filter(r=>(role()!=='jogador'&&!playerPreview)||r.liberado);const cases=visibleRows.filter(r=>r.tipo==='Caso');const clues=visibleRows.filter(r=>r.tipo==='Pista');const people=visibleRows.filter(r=>['Suspeito','Personagem','Inimigo'].includes(r.tipo));const locations=visibleRows.filter(r=>r.tipo==='Local');const overviewRecord=cases.find(r=>r.caso)||cases[0];overviewLabel.textContent=isPlayerView?'ARQUIVO COMPARTILHADO':'DOSSIÊ DA CAMPANHA';overviewTitle.textContent=overviewRecord?.caso||overviewRecord?.titulo||'Sua investigação';overviewText.textContent=overviewRecord?.texto||'Reúna casos, pistas e pessoas envolvidas em um arquivo organizado.';overviewStats.replaceChildren();[[visibleRows.length,'REGISTROS'],[clues.length,'PISTAS'],[people.length,'ENVOLVIDOS'],[locations.length,'LOCAIS']].forEach(([value,label])=>{const stat=el('div',null,'arquivo-case-stat');stat.append(el('strong',String(value)),el('small',label));overviewStats.append(stat)});summaryRows.replaceChildren();[[cases.length,'Casos'],[clues.length,'Pistas'],[people.length,'Envolvidos'],[locations.length,'Locais']].forEach(([value,label])=>{const row=el('div',null,'arquivo-summary-row');row.append(el('span',label),el('strong',String(value)));summaryRows.append(row)});renderSpotlight(clueSpotlightList,clues,'As pistas liberadas aparecerão aqui.');renderSpotlight(peopleSpotlightList,people,'As pessoas envolvidas aparecerão aqui.');list.replaceChildren();const term=search.value.trim().toLocaleLowerCase('pt-BR');const filtered=rows.filter(r=>(!playerPreview&&role()!=='jogador'||r.liberado)&& (activeSection!=='clues'||r.tipo==='Pista')&& (category.selectedIndex===0||r.tipo===category.value)&&(visibility.selectedIndex===0||(r.liberado?'Liberado':'Reservado')===visibility.value)&&[r.titulo,r.texto,r.caso,r.habilidades,r.atributos].join(' ').toLocaleLowerCase('pt-BR').includes(term));list.append(el('small',`${activeSection==='clues'?'PISTAS · ':''}${filtered.length} REGISTRO(S) · ${playerPreview||role()==='jogador'?'VISÃO DO JOGADOR':'VISÃO DO MESTRE'}`));if(!filtered.length)list.append(el('div',rows.length?'Nenhum registro corresponde aos filtros.':'Seu arquivo começa aqui. Crie um caso e reúna suas pistas.', 'arquivo-empty'));
 filtered.forEach(r=>{const card=el('article',null,'arquivo-record');card.append(el('small',`${r.tipo} · ${r.liberado?'LIBERADO':'RESERVADO'}`),el('h4',r.titulo));if(r.caso)card.append(el('p','Caso: '+r.caso));card.append(el('p',r.texto));if(r.atributos)card.append(el('p','Atributos: '+r.atributos));if(r.habilidades)card.append(el('p','Habilidades: '+r.habilidades));if(['Inimigo','Personagem'].includes(r.tipo))card.append(el('p',`Defesa ${r.defesa??10} · Dificuldade fixa ${r.dificuldade??15}`));if(r.documento){try{const u=new URL(r.documento);if(['https:','http:'].includes(u.protocol)){const a=el('a','Abrir documento ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}}catch{}}
 if(canEdit()&&r.testeMestre?.ativo){const t=r.testeMestre;const box=el('section',null,'arquivo-test-master');box.append(el('small','TESTE · SOMENTE MESTRE'),el('p',`${t.pericia||'Perícia a definir'} · DT ${t.dt}`));if(t.essencial)box.append(el('p','Pista essencial: a falha não impede o avanço; use a consequência definida.'));if(t.sucesso)box.append(el('p','Sucesso: '+t.sucesso));if(t.falha)box.append(el('p','Falha: '+t.falha));card.append(box);}
 if(canEdit()){const actions=el('div',null,'arquivo-actions');const edit=el('button','Editar');edit.onclick=()=>editor(r);const reveal=el('button',r.liberado?'Reservar':'Liberar aos jogadores');reveal.onclick=()=>save({...r,liberado:!r.liberado});const copy=el('button','Duplicar');copy.onclick=()=>editor({...r,id:undefined,titulo:r.titulo+' (cópia)',liberado:false});const remove=el('button','Excluir');remove.onclick=async()=>{if(confirm('Excluir “'+r.titulo+'”?'))try{await api.remove(r.id);if(!api.context().codigo){rows=rows.filter(x=>x.id!==r.id);localStorage.setItem(key(),JSON.stringify(rows));render()}}catch{msg('Não foi possível excluir. Verifique conexão e permissões.')}};actions.append(edit,copy,reveal,remove);card.append(actions)}list.append(card)});
 }
 async function save(record){try{if(role()==='jogador')throw Error();if(api.context().codigo)await api.save(record);else{const next=rows.filter(x=>x.id!==record.id);next.unshift(record);localStorage.setItem(key(),JSON.stringify(next));rows=next;render()}msg(api.context().codigo?'Registro salvo na campanha.':'Rascunho salvo neste navegador. Conecte uma campanha para compartilhar.');return true}catch{msg('Não foi possível salvar. Confira a conexão e publique as regras do Firestore para o arquivo compartilhado.');return false}}
 function editor(record={}){
  if(!canEdit())return;
  const dialog=el('dialog',null,'arquivo-dialog');
  const form=el('form',null,'arquivo-editor-form');
  const fields={},labels={};
  const header=el('header',null,'arquivo-editor-heading');
  const headingCopy=el('div');
  headingCopy.append(el('small','CENTRAL DA MESA · NOVO DOSSIÊ'),el('h3',record.id?'Editar registro':'Novo registro'),el('p','Organize as informações e escolha o que compartilhar com os jogadores.'));
  const close=el('button','×','arquivo-dialog-close');close.type='button';close.setAttribute('aria-label','Fechar formulário');close.onclick=()=>dialog.close();
  header.append(headingCopy,close);form.append(header);
  function section(title,cls=''){
   const box=el('section',null,`arquivo-editor-section ${cls}`.trim());
   if(title)box.append(el('h4',title));
   form.append(box);return box;
  }
  function field(name,label,kind='input',parent=form){
   const l=el('label',label,`arquivo-field arquivo-field-${name}`);
   const input=el(kind);input.name=name;input.id=`arquivo-editor-${name}`;
   if(kind!=='input'&&kind!=='textarea'&&kind!=='select')input.type=kind;
   fields[name]=input;labels[name]=l;l.append(input);parent.append(l);return input;
  }
  const main=section('Dados do registro','arquivo-editor-grid');
  const type=field('tipo','Categoria','select',main);tipos.forEach(t=>type.add(new Option(t,t)));type.value=activeSection==='clues'?'Pista':(record.tipo||'Caso');type.disabled=activeSection==='clues';
  field('titulo','Título','input',main).required=true;
  field('caso','Caso relacionado (opcional)','input',main).placeholder='Vincule a um caso da investigação';
  const content=field('texto','Descrição e conteúdo','textarea',main);content.rows=5;content.classList.add('arquivo-field-wide');content.placeholder='Registre o que o grupo precisa consultar…';
  const details=section('Dados de personagem ou ameaça','arquivo-editor-grid arquivo-editor-optional');
  const skills=field('habilidades','Habilidades','textarea',details);skills.rows=3;skills.placeholder='Uma habilidade por linha';
  field('atributos','Atributos (ex.: FOR 2, AGL 1, INT 3)','input',details).placeholder='FOR 2, AGL 1, INT 3';
  for(const [k,l,defaultValue] of [['defesa','Defesa',10],['dificuldade','Dificuldade fixa',15]]){
   const n=field(k,l,'input',details);n.type='number';n.min='0';n.max='999';n.value=record[k]??defaultValue;
  }
  const test=section('Teste e consequências · somente mestre','arquivo-editor-grid');
  const enabled=field('testeAtivo','Usar teste neste registro','input',test);enabled.type='checkbox';enabled.checked=!!record.testeMestre?.ativo;
  const skill=field('testePericia','Perícia','select',test);
  ['Investigação','Percepção','Medicina','Tecnologia','Crime','Diplomacia','Enganação','Intimidação','Intuição','Atletismo','Fortitude','Reflexos','Sobrevivência','Outra (descreva no resultado)'].forEach(v=>skill.add(new Option(v,v)));
  skill.value=record.testeMestre?.pericia||'Investigação';
  const dt=field('testeDT','DT','input',test);dt.type='number';dt.min='1';dt.max='99';dt.step='1';dt.value=record.testeMestre?.dt??15;
  test.append(el('small','Referência: fácil 10 · média 15 · difícil 20 · muito difícil 25. Defina a perícia conforme a abordagem.'));
  const essential=field('testeEssencial','Pista essencial: a falha não bloqueia a história','input',test);essential.type='checkbox';essential.checked=!!record.testeMestre?.essencial;
  const success=field('testeSucesso','Em caso de sucesso','textarea',test);success.rows=3;success.value=record.testeMestre?.sucesso||'';success.placeholder='O que descobrem ou conseguem fazer?';
  const failure=field('testeFalha','Em caso de falha','textarea',test);failure.rows=3;failure.value=record.testeMestre?.falha||'';failure.placeholder='Ex.: encontram a pista, mas demoram e chamam atenção.';
  test.append(el('small','Estes campos ficam reservados ao mestre mesmo quando o registro é liberado. A rolagem e as consequências são conduzidas pelo mestre.'));
  function updateTest(){for(const key of ['testePericia','testeDT','testeEssencial','testeSucesso','testeFalha'])fields[key].disabled=!enabled.checked;dt.required=enabled.checked;}
  enabled.addEventListener('change',updateTest);updateTest();
  const docs=section('Documento de apoio','arquivo-editor-section-documents');
  const doc=field('documento','Link do documento','input',docs);doc.type='url';doc.placeholder='https://…';doc.autocomplete='url';
  const docActions=el('div',null,'arquivo-document-actions');
  const paste=el('button','▣ Colar link','outline');paste.type='button';
  const preview=el('a','Abrir documento ↗','arquivo-document-preview');preview.target='_blank';preview.rel='noopener noreferrer';preview.hidden=true;
  const docStatus=el('small','Cole o link do documento ou use o botão para colar da área de transferência.');docStatus.setAttribute('role','status');docStatus.setAttribute('aria-live','polite');
  docActions.append(paste,preview);labels.documento.append(docActions,docStatus);
  function updateDocumentPreview(){
   try{const url=new URL(doc.value.trim());const valid=['https:','http:'].includes(url.protocol);preview.href=valid?url.href:'#';preview.hidden=!valid;docStatus.textContent=valid?'Link pronto. Confira se os jogadores têm permissão para abrir o documento.':'Insira um link começando com https://.';}
   catch{preview.hidden=true;docStatus.textContent=doc.value.trim()?'Confira se o endereço do documento está completo.':'Cole o link do documento ou use o botão para colar da área de transferência.';}
  }
  doc.addEventListener('input',updateDocumentPreview);
  paste.onclick=async()=>{try{const text=await navigator.clipboard.readText();if(!text.trim())throw Error();doc.value=text.trim();doc.dispatchEvent(new Event('input'));doc.focus();}catch{doc.focus();docStatus.textContent='Não foi possível ler a área de transferência. Clique no campo e cole com Ctrl+V.';}};
  const sharing=el('div',null,'arquivo-editor-sharing');
  const released=field('liberado','Liberar este registro aos jogadores','input',sharing);released.type='checkbox';released.checked=!!record.liberado;
  const notice=el('small','Registros reservados ficam visíveis apenas ao mestre.');sharing.append(notice);form.append(sharing);
  const feedback=el('p',null,'arquivo-editor-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');form.append(feedback);
  const actions=el('div',null,'arquivo-editor-actions');
  const submit=el('button',record.id?'Salvar alterações':'Salvar registro','primary');submit.type='submit';
  const cancel=el('button','Cancelar','outline');cancel.type='button';cancel.onclick=()=>dialog.close();actions.append(cancel,submit);form.append(actions);
  for(const k of ['titulo','caso','texto','habilidades','atributos','documento'])fields[k].value=record[k]||'';
  function updateCategoryFields(){
   const typeValue=type.value;
   labels.habilidades.hidden=!['Personagem','Habilidade','Inimigo'].includes(typeValue);
   for(const key of ['atributos','defesa','dificuldade'])labels[key].hidden=!['Personagem','Inimigo'].includes(typeValue);
   details.hidden=!['Personagem','Habilidade','Inimigo'].includes(typeValue);
  }
  type.addEventListener('change',updateCategoryFields);updateCategoryFields();updateDocumentPreview();
  form.onsubmit=async e=>{
   e.preventDefault();submit.disabled=true;feedback.textContent='Salvando registro…';
   const r={id:record.id||crypto.randomUUID(),tipo:type.value,liberado:released.checked};
   for(const k of ['titulo','caso','texto','habilidades','atributos','documento'])r[k]=fields[k].value.trim();
   r.defesa=Number(fields.defesa.value||10);r.dificuldade=Number(fields.dificuldade.value||15);
   const value=Number(dt.value);
   if(enabled.checked&&(!Number.isInteger(value)||value<1||value>99)){feedback.textContent='Informe uma DT inteira entre 1 e 99.';submit.disabled=false;return;}
   r.testeMestre={ativo:enabled.checked,pericia:skill.value,dt:value,essencial:essential.checked,sucesso:success.value.trim(),falha:failure.value.trim()};
   if(await save(r))dialog.close();else{feedback.textContent='Não foi possível salvar. Confira a conexão e as permissões da campanha.';submit.disabled=false;}
  };
  dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 }
 releaseAll.onclick=async()=>{if(!canEdit())return;if(!api.context().codigo){msg('Conecte ou crie uma campanha para liberar registros aos jogadores.');return}const pending=rows.filter(r=>!r.liberado&&(activeSection==='clues'?r.tipo==='Pista':activeSection==='npcs'?['Suspeito','Personagem','Inimigo'].includes(r.tipo):true));if(!pending.length){playerPreview=true;render();msg('Todos os registros já estão liberados. A prévia dos jogadores está aberta.');return}if(!confirm(`Liberar ${pending.length} ${activeSection==='clues'?'pista(s)':activeSection==='npcs'?'NPC(s)':'registro(s)'} aos jogadores? ${activeSection==='clues'?'Somente as pistas desta área serão liberadas.':activeSection==='npcs'?'Somente NPCs reservados serão liberados.':'Todos os registros reservados serão liberados.'} Você poderá reservar cada registro depois.`))return;releaseAll.disabled=true;let count=0;for(const record of pending){const updated={...record,liberado:true};if(!await save(updated))break;rows=rows.map(item=>item.id===updated.id?updated:item);count++}releaseAll.disabled=false;playerPreview=true;render();msg(count===pending.length?`Todos os ${count} ${activeSection==='npcs'?'NPCs':'registros'} foram liberados. A prévia mostra o que os jogadores verão.`:`${count} de ${pending.length} registros foram liberados. Confira a conexão e tente novamente para os restantes.`)};
 function openShortcut(which){const isPlayer=role()==='jogador';if(which==='clues'){activeSection='clues';category.disabled=true;category.value='Pista';search.value='';render();list.scrollIntoView({behavior:'smooth',block:'start'});return;}if(which==='records'){activeSection='records';category.disabled=false;category.value='Todos os tipos';if(isPlayer)document.getElementById('player-view-tab-records')?.click();else list.scrollIntoView({behavior:'smooth',block:'start'});return;}if(which==='sheets'){activeSection='records';category.disabled=false;category.value='Todos os tipos';if(isPlayer)document.getElementById('player-view-tab-sheets')?.click();else document.getElementById('master-tab-fichas')?.click();return;}if(which==='board'||which==='riddles'){activeSection='records';category.disabled=false;category.value='Todos os tipos';if(isPlayer)document.getElementById('player-view-tab-records')?.click();else document.getElementById(which==='riddles'?'master-tab-enigmas':'master-tab-arquivo')?.click();const target=document.getElementById(which==='board'?'investigation-board-heading':'investigation-phone-heading');if(target){target.parentElement.open=true;target.scrollIntoView({behavior:'smooth',block:'center'});}}}
 Object.entries(shortcutButtons).forEach(([which,button])=>button.addEventListener('click',()=>openShortcut(which)));
 importButton.onclick=async()=>{if(!canEdit())return;const originals=api.existing?.()||[];const candidates=[...read(),...originals].filter(r=>!rows.some(x=>x.id===r.id));if(!candidates.length){msg('Nenhum registro novo para importar neste navegador.');return}if(!confirm(`Copiar ${candidates.length} registro(s) para este arquivo? Os originais serão preservados e as cópias ficarão reservadas.`))return;for(const r of candidates){if(!await save({...r,liberado:false}))return}msg('Registros importados como reservados. Revise antes de liberar.');};
 add.onclick=()=>editor(activeSection==='clues'?{tipo:'Pista',liberado:false}:{});preview.onclick=()=>{playerPreview=!playerPreview;render()};[search,category,visibility].forEach(n=>n.addEventListener('input',render));
 masterMount?.append(root);
 const entry=el('button','◈ Arquivo da mesa','outline');entry.type='button';entry.onclick=()=>{api.open();if(role()==='jogador')document.getElementById('master-view-tab-players')?.click();else document.getElementById('master-tab-arquivo')?.click();root.scrollIntoView({behavior:'smooth'})};entry.className='menu-card';document.querySelector('#painel-principal .dashboard-tools .menu').append(entry);
 async function sync(){const c=api.context();entry.textContent=c.papel==='jogador'?'♙ Investigações liberadas':'◈ Arquivo da mesa';const next=[c.uid,c.codigo,c.papel].join(':');if(context===next)return;context=next;stop?.();stop=null;rows=[];playerPreview=false;if(c.papel!=='jogador')ensureGabrielClues();if(!c.uid){history=[];drawHistory();render();return}try{history=JSON.parse(localStorage.getItem(api.localKey('arquivo-rolagens'))||'[]')}catch{history=[]}drawHistory();if(!c.uid){render();return}if(!c.codigo){rows=read();msg('Modo rascunho privado · salvo neste navegador. Para jogar em grupo, conecte uma campanha em Configuração.');render();return}msg(`Campanha ${c.codigo} · ${c.papel==='mestre'?'Mestre':'Jogador'} · conectando…`);render();stop=api.subscribe(c,items=>{if(context!==next)return;rows=items;render();if(c.papel==='mestre')garantirLuaNaCampanha();msg(`Campanha ${c.codigo} · ${c.papel==='mestre'?'Mestre · escolha o que liberar':'Jogador · somente conteúdo liberado'}`);},()=>msg('Arquivo compartilhado indisponível. As regras do Firestore precisam permitir esta coleção; nenhum conteúdo reservado foi carregado.'));}
 return {sync, records: () => rows.filter(r => role() !== 'jogador' || r.liberado).map(r => ({...r})), playerRecords: () => rows.filter(r => r.liberado).map(({testeMestre,...r}) => ({...r}))};
}
