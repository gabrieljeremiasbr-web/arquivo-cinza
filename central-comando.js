// Central de Comando: usa as mesmas fichas, campanhas e registros da aplicação.
export function iniciarCentral(api) {
  const $ = id => document.getElementById(id);
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const button = (text, action) => { const n = make('button', text); n.type = 'button'; n.onclick = action; return n; };
  const empty = (root, text) => root.append(make('p', text, 'command-muted'));
  const status = value => ({planejada:'Planejada',andamento:'Em andamento',concluida:'Concluída'}[value] || 'Planejada');
  const canManage = () => api.context().uid && api.context().papel !== 'jogador';
  const showTab = name => { api.open(); api.tab(name); };
  document.querySelectorAll('[data-command-tab]').forEach(n => n.onclick = () => showTab(n.dataset.commandTab));
  function records() {
    const rows = [];
    for (const [tipo, key, tab] of [['Caso','casos','arquivo'],['Anotação','anotacoes','notas'],['Objetivo','objetivos','objetivos']]) {
      for (const r of api.read(key)) rows.push({tipo, titulo:r.titulo||r.nome||'Sem título', texto:r.descricao||'', id:r.id, tab});
    }
    for (const f of api.sheets()) rows.push({tipo:'Personagem',titulo:f.titulo||'Sem nome',texto:[f.classe,f.historia].join(' '),id:f.id,tab:'fichas'});
    for (const r of api.archive()) rows.push({tipo:'Arquivo',titulo:r.titulo||'Sem título',texto:[r.tipo,r.texto,r.caso].join(' '),id:r.id,tab:'arquivo'});
    return rows;
  }
  function search() {
    const term = $('command-search-input').value.trim().toLocaleLowerCase('pt-BR');
    const tipo = $('command-search-type').value;
    const root = $('command-search-results'); root.replaceChildren(); root.hidden = !term;
    $('command-search-status').textContent = '';
    if (!term) return;
    const rows = records().filter(r => (!tipo || r.tipo === tipo) && [r.titulo,r.texto].join(' ').toLocaleLowerCase('pt-BR').includes(term));
    $('command-search-status').textContent = `${rows.length} resultado(s) · mostrando até 30`;
    rows.slice(0,30).forEach(r => {
      const n = button('', () => { if (r.tipo === 'Personagem') api.openSheet(r.id); else if (r.tipo === 'Caso') api.openCases(); else showTab(r.tab); });
      n.append(make('small',r.tipo),make('strong',r.titulo),make('span','Abrir ↗')); root.append(n);
    });
    if (!rows.length) empty(root,'Nenhum resultado. Tente outro termo ou filtro.');
  }
  $('command-search-input').oninput = search;
  $('command-search-type').onchange = search;
  function resetNote(){ $('command-note-form').reset();$('command-note-id').value=''; }
  $('command-note-cancel').onclick=resetNote;
  $('command-note-form').onsubmit=event=>{
    event.preventDefault();if(!canManage())return;
    const id=$('command-note-id').value||crypto.randomUUID();const titulo=$('command-note-title').value.trim(),descricao=$('command-note-text').value.trim();
    if(!titulo||!descricao)return;
    const rows=api.read('anotacoes');const old=rows.find(r=>r.id===id)||{};
    if(api.save('anotacoes',[...rows.filter(r=>r.id!==id),{...old,id,titulo,descricao}])){resetNote();api.refresh();$('command-note-feedback').textContent='Anotação salva.';}
  };
  function ensureUltimaMadrugadaScript(){
    const rows=api.read('anotacoes');
    const title='Caso 01 — O desaparecimento de Gabriel | Roteiro do mestre';
    if(rows.some(r=>r.id==='roteiro-caso-01-gabriel'||r.titulo===title))return;
    const descricao=`CASO 01 — O DESAPARECIMENTO DE GABRIEL
ROTEIRO PRIVADO DO MESTRE

PREMISSA
Gabriel desapareceu. As primeiras buscas indicam que ele se envolveu com pessoas perigosas, mas a verdade está dividida entre a família, um antigo amigo e os rastros deixados nos lugares que frequentava.

OBJETIVO DOS INVESTIGADORES
Descobrir o que aconteceu com Gabriel, entender sua ligação com Carlos Cabanga e encontrá-lo antes que seja tarde.

CENA 1 — A CASA DE GABRIEL
Os investigadores começam na casa de Gabriel. Ao vasculhar o local, encontram sinais de que ele estava envolvido em alguma atividade suspeita ou ilegal. Não explique de imediato o que era: deixe que os jogadores formulem hipóteses a partir dos objetos e documentos encontrados.

GANCHO
As descobertas levam o grupo a procurar a mãe de Gabriel.

CENA 2 — O CARRO ABANDONADO
No caminho, os investigadores encontram o carro de Gabriel. Há marcas de sangue e indícios de que o porta-malas foi usado para transportar alguém. Não há sinais claros de que Gabriel tenha conseguido se defender. Entre os pertences está o endereço da oficina onde ele trabalha.

GANCHO
O endereço aponta para a oficina. O grupo pode ir até lá agora ou continuar procurando informações com a família.

CENA 3 — A OFICINA (VISITA ANTECIPADA)
Se os jogadores forem à oficina antes de obter a chave, encontram o local revirado, pegadas de sangue e sinais de passagem recente. Uma área ou compartimento permanece trancado. A chave necessária ainda está em outro ponto da investigação.

CENA 4 — A MÃE DE GABRIEL
Ao ser interrogada, a mãe conta que Gabriel discutia frequentemente com a irmã, Letícia, e com Marcos, um antigo amigo de quem se afastou. Ela não sabe tudo sobre os conflitos, mas confirma que as relações estavam tensas.

GANCHO
Marcos e Letícia tornam-se pessoas importantes para a investigação.

CENA 5 — MARCOS E O TRABALHO
Marcos inicialmente evita explicar o motivo do afastamento e não revela qual era o trabalho de Gabriel. Se os investigadores conquistarem sua confiança ou insistirem, ele conta sobre Carlos Cabanga, um dos chefes da máfia, e alerta que se aproximar dele é perigoso. Marcos afirma que Letícia sabe do que ele está falando.

ATAQUE À CASA
Depois de falar demais, quatro homens invadem o local para intimidar Marcos e os investigadores. Eles dizem que o grupo está fazendo perguntas demais. Inicia-se um combate. Após o confronto, os investigadores podem revistar os invasores e encontrar a chave da oficina.

CENA 6 — LETÍCIA
Os investigadores interrogam Letícia. As respostas e evidências revelam que ela está envolvida no conflito e tentou assassinar o próprio irmão. Gabriel, porém, conseguiu fugir antes de ser capturado.

GANCHO
Os rastros levam de volta à oficina.

CENA 7 — O RESGATE DE GABRIEL
Com a chave, os investigadores conseguem acessar a área trancada da oficina. Lá encontram Gabriel ferido, em estado crítico e quase morto. O grupo precisa retirá-lo dali e decidir como lidar com ele.

CENA 8 — A REVELAÇÃO NO ESCRITÓRIO
Quando os investigadores chegam ao escritório para interrogar Gabriel ou levá-lo sob custódia, encontram homens ligados à máfia mortos no local. A cena levanta novas perguntas: quem chegou antes deles, o que aconteceu ali e por que Gabriel era tão importante?

ENCERRAMENTO DO CASO
Termine a sessão com as consequências das escolhas do grupo e deixe as perguntas em aberto para o próximo capítulo.

LEMBRETES DO MESTRE
- Não revele a ligação de Gabriel com a máfia antes dos jogadores encontrarem as pistas.
- Marcos não conta tudo logo no primeiro contato.
- A visita antecipada à oficina deve mostrar rastros, mas não permitir acesso à área trancada sem a chave.
- A tentativa de assassinato por Letícia deve ser descoberta por investigação, não entregue gratuitamente.
- A identidade de quem matou os homens no escritório não está definida neste roteiro; decida ou revele isso em uma etapa posterior.`;
    api.save('anotacoes',[...rows,{id:'roteiro-caso-01-gabriel',titulo:title,descricao}]);
  }
  function renderNotes(){
    const root=$('command-note-list');root.replaceChildren();const term=$('command-note-search').value.toLocaleLowerCase('pt-BR');
    const rows=api.read('anotacoes').slice().reverse().filter(r=>[r.titulo,r.descricao].join(' ').toLocaleLowerCase('pt-BR').includes(term));
    if(!rows.length)empty(root,'Nenhuma anotação encontrada.');
    rows.forEach(r=>{const n=make('article',undefined,'command-card');n.append(make('h4',r.titulo||'Anotação'),make('p',r.descricao||''));if(canManage())n.append(button('Editar anotação',()=>{ $('command-note-id').value=r.id;$('command-note-title').value=r.titulo||'Anotação';$('command-note-text').value=r.descricao||'';$('command-note-title').focus();}));root.append(n)});
  }
  $('command-note-search').oninput=renderNotes;
  function overview(){
    const context=api.context();const campaign=api.read('campanha')[0];
    $('command-campaign').textContent=campaign?.titulo||'Sua central de investigação';
    $('command-mode').textContent=context.codigo?`Campanha conectada · ${context.papel==='mestre'?'Mestre':'Jogador'}`:'Modo local privado';
    const objectives=$('command-objectives');objectives.replaceChildren();const goals=api.read('objetivos').filter(r=>!r.concluido&&r.status!=='concluida');
    if(!goals.length)empty(objectives,'Sem objetivos pendentes. Defina os próximos passos na aba Objetivos.');
    goals.slice(0,4).forEach(r=>objectives.append(make('p','◇ '+(r.titulo||r.nome||'Objetivo'))));
    const cases=$('command-cases');cases.replaceChildren();const rows=api.read('casos').slice(-3).reverse();
    if(!rows.length)empty(cases,'Reúna casos, pistas, locais e documentos no arquivo de investigação.');
    rows.forEach(r=>cases.append(button(r.titulo||'Sem título',()=>api.openCases())));
    const readonly=context.papel==='jogador';
    for(const id of ['command-note-form'])$(id).querySelectorAll('input,select,textarea,button').forEach(n=>n.disabled=readonly);
  }
  function render(){if(!api.context().uid)return;ensureUltimaMadrugadaScript();overview();renderNotes();search();}
  window.addEventListener('command-data-change',render);
  return {render};
}
