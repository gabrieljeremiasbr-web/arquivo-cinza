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
  function render(){if(!api.context().uid)return;overview();renderNotes();search();}
  window.addEventListener('command-data-change',render);
  return {render};
}
