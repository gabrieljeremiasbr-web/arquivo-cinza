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
    const title='A Última Madrugada — roteiro do mestre';
    if(rows.some(r=>r.id==='roteiro-base-ultima-madrugada'||r.titulo===title))return;
    const descricao=`CAMPANHA: A Última Madrugada
GÊNERO: terror slasher / mistério
SEGREDO DO MESTRE: o responsável é conhecido como “O Silencioso”. Mantenha sua identidade e motivação ocultas até a revelação.

PREMISSA
Seis amigos chegam a uma casa isolada. A energia e o sinal desaparecem, um dos amigos some e surge a mensagem: “Antes do amanhecer, vocês vão descobrir por que estão aqui”.

PERSONAGENS DO GRUPO
Carlos, Isabela, Bruno, Melissa, Gabriel e Laura.

ROTEIRO POR CENAS
1. CHEGADA À CASA — sexta-feira, 18h42.
Apresente a casa isolada e o grupo chegando. Dê espaço para conversas e exploração inicial antes de a situação ficar ameaçadora.

2. O PRIMEIRO SINAL.
A energia e o sinal deixam de funcionar. Um amigo desaparece. O grupo recebe a mensagem: “Antes do amanhecer, vocês vão descobrir por que estão aqui”.

3. BARULHO NO ANDAR SUPERIOR.
Uma pancada é ouvida no andar de cima. Bruno decide investigar. Durante a exploração, surgem a fotografia antiga, a fotografia recente e a chave enferrujada (detalhes separados na área Pistas).

4. O PORÃO INTERDITADO.
Gabriel conta que o porão está interditado e que o aluguel barato foi parte do motivo para escolherem a casa. Use essa informação para direcionar a investigação sem revelar de imediato o que há no local.

5. ESCALADA E REVELAÇÃO.
Aumente a tensão conforme o grupo conecta as pistas. O Silencioso permanece como ameaça; não revele identidade ou motivação antes do momento dramático adequado.

6. DESFECHO.
Conduza a conclusão a partir das escolhas e consequências da mesa. A identidade e a motivação do Silencioso devem ser reveladas pela história, não antecipadas neste roteiro.

LEMBRETES DO MESTRE
- Não entregue as pistas automaticamente: libere cada uma na área Pistas quando os personagens a encontrarem.
- Preserve a autonomia dos jogadores e deixe as consequências das escolhas acontecerem.
- As pistas cadastradas são rascunhos privados e podem ser editadas antes da sessão.`;
    api.save('anotacoes',[...rows,{id:'roteiro-base-ultima-madrugada',titulo:title,descricao}]);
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
