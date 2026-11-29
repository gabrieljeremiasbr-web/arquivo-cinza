export function iniciarEspacoInvestigacao({ banco, contexto }) {
  const root = document.createElement('section');
  root.className = 'investigation-workspace';
  let rows = [];
  let contextKey = '';
  let request = 0;
  let fingerprint = '';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const titles = { suspeito: 'Dossiês de suspeitos', evento: 'Linha do tempo', atencao: 'Atenção da máfia', nota: 'Caderno da equipe' };
  function node(tag, text) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function button(text, action) {
    const element = node('button', text);
    element.type = 'button';
    element.className = 'outline';
    element.onclick = action;
    return element;
  }
  function same(session) {
    const now = contexto();
    return now.codigo === session.codigo && now.uid === session.uid;
  }
  async function save(data, id) {
    const session = contexto();
    if (!session.codigo || !session.uid || session.previa) throw Error('Abra sua própria visão para editar.');
    const payload = { ...data, campaign_id: session.codigo };
    const query = id
      ? banco.from('investigation_workspace').update(payload).eq('campaign_id', session.codigo).eq('id', id)
      : banco.from('investigation_workspace').insert({ ...payload, owner_uid: session.uid });
    const { error } = await query.select('id').single();
    if (error) throw error;
    if (same(session)) { status.textContent = 'Registro salvo.'; await refresh(); }
  }
  function editor(category, record = {}, related) {
    const session = contexto();
    const dialog = node('dialog');
    dialog.className = 'workspace-dialog';
    const form = node('form');
    form.append(node('h3', record.id ? 'Editar registro' : 'Novo registro'));
    function field(label, name, kind, value) {
      const wrapper = node('label', label);
      const input = node(kind);
      input.name = name;
      input.value = value || '';
      wrapper.append(input);
      form.append(wrapper);
      return input;
    }
    const title = field('Título ou nome', 'title', 'input', record.title);
    title.required = true;
    title.maxLength = 160;
    const body = field(category === 'segredo' ? 'Verdade reservada ao mestre' : 'Depoimento, evidências ou descrição', 'body', 'textarea', record.body);
    body.rows = 4;
    body.maxLength = 6000;
    const audience = field('Visibilidade', 'audience', 'select');
    const options = category === 'segredo' ? [['mestre','Somente mestre']]
      : session.papel === 'mestre' ? [['grupo','Compartilhar com a equipe'],['mestre','Somente mestre'],['particular','Somente minha conta']]
      : [['particular','Somente minha conta'],['grupo','Compartilhar com a equipe']];
    options.forEach(([value,label]) => audience.add(new Option(label,value)));
    audience.value = record.audience || options[0][0];
    let moment, image, level;
    if (category === 'evento') {
      moment = field('Data e horário do acontecimento (opcional)', 'moment', 'input', record.moment);
      moment.type = 'datetime-local';
    }
    if (category === 'suspeito') {
      image = field('Link da foto (opcional)', 'image', 'input', record.image_url);
      image.type = 'url';
    }
    if (category === 'atencao') {
      level = field('Nível de 0 a 5', 'level', 'input', String(record.level ?? 0));
      level.type = 'number'; level.min = 0; level.max = 5; level.required = true;
    }
    const feedback = node('p'); feedback.setAttribute('role','status');
    const submit = node('button','Salvar'); submit.type = 'submit'; submit.className = 'primary';
    form.append(feedback, submit, button('Cancelar', () => dialog.close()));
    form.onsubmit = async event => {
      event.preventDefault(); submit.disabled = true;
      try {
        await save({ category, title: title.value.trim(), body: body.value.trim(), audience: audience.value,
          related_id: related || record.related_id || null, moment: moment?.value || '',
          image_url: image?.value || '', level: level ? Number(level.value) : null }, record.id);
        dialog.close();
      } catch { feedback.textContent = 'Não foi possível salvar. Confira a conexão e suas permissões.'; }
      finally { submit.disabled = false; }
    };
    dialog.append(form);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  }
  function render() {
    const session = contexto();
    const mount = document.getElementById(session.papel === 'jogador' || session.previa ? 'player-workspace-extra' : 'master-workspace-extra');
    if (!mount) return;
    mount.append(root);
    const opened = new Set([...root.querySelectorAll('details[open]')].map(detail => detail.dataset.category));
    root.replaceChildren(status);
    const visible = rows.filter(row => {
      if (session.previa) return row.audience === 'grupo';
      if (row.audience === 'particular') return row.owner_uid === session.uid;
      if (row.audience === 'mestre') return session.papel === 'mestre';
      return true;
    });
    for (const [category,title] of Object.entries(titles)) {
      const detail = node('details'); detail.dataset.category = category; detail.open = opened.has(category);
      detail.append(node('summary', title));
      if (!session.previa && (session.papel === 'mestre' || ['evento','nota'].includes(category))) {
        detail.append(button('Adicionar', () => editor(category)));
      }
      let records = visible.filter(row => row.category === category);
      if (category === 'evento') records = [...records].sort((a,b) => a.moment.localeCompare(b.moment, 'pt-BR', {numeric:true}) || a.created_at.localeCompare(b.created_at));
      if (category === 'atencao') records = records.slice(0,1);
      if (!records.length) detail.append(node('p','Nenhum registro disponível.'));
      for (const row of records) {
        const card = node('article'); card.className = 'workspace-entry';
        card.append(node('small', row.audience === 'grupo' ? 'COMPARTILHADO' : row.audience === 'mestre' ? 'RESERVADO AO MESTRE' : 'PARTICULAR'));
        card.append(node('h4',row.title));
        if (row.moment) {
          const data = new Date(row.moment);
          card.append(node('p', Number.isNaN(data.getTime()) ? row.moment : data.toLocaleString('pt-BR')));
        }
        if (row.image_url) {
          try {
            const url = new URL(row.image_url);
            if (url.protocol === 'https:') { const image = node('img'); image.src = url.href; image.alt = row.title; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer'; card.append(image); }
          } catch { /* Endereços inválidos não são exibidos. */ }
        }
        if (row.level !== null) {
          card.append(node('p','Nível ' + row.level + ' de 5'));
          const meter = node('meter'); meter.min = 0; meter.max = 5; meter.value = row.level; meter.setAttribute('aria-label','Atenção da máfia'); card.append(meter);
        }
        card.append(node('p',row.body));
        const canEdit = !session.previa && (row.owner_uid === session.uid || (session.papel === 'mestre' && row.audience !== 'particular'));
        if (canEdit) card.append(button('Editar', () => editor(category,row)));
        if (category === 'suspeito') {
          for (const related of visible.filter(item => item.related_id === row.id)) {
            const note = node('blockquote');
            note.append(node('strong',related.category === 'segredo' ? 'Verdade do mestre' : 'Hipótese da equipe'),node('p',related.body));
            if (!session.previa && related.owner_uid === session.uid) note.append(button('Editar', () => editor(related.category,related)));
            card.append(note);
          }
          if (!session.previa) {
            card.append(button('Registrar hipótese', () => editor('hipotese',{},row.id)));
            if (session.papel === 'mestre') card.append(button('Guardar verdade do mestre', () => editor('segredo',{},row.id)));
          }
        }
        detail.append(card);
      }
      root.append(detail);
    }
  }
  async function refresh() {
    const session = contexto();
    const key = [session.uid,session.codigo,session.papel].join(':');
    if (key !== contextKey) { contextKey = key; rows = []; fingerprint = ''; status.textContent = ''; render(); }
    if (!session.uid || !session.codigo) { root.hidden = true; return; }
    root.hidden = false;
    const number = ++request;
    const { data,error } = await banco.from('investigation_workspace').select('*').eq('campaign_id',session.codigo).order('created_at',{ascending:false});
    if (!same(session) || number !== request) return;
    if (error) { status.textContent = 'Não foi possível carregar o caderno da investigação.'; return; }
    const next = JSON.stringify(data);
    if (next !== fingerprint) { rows = data || []; fingerprint = next; render(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  setInterval(() => { if (!document.hidden && !root.closest('[hidden]')) void refresh(); }, 12000);
  return { sync() { render(); void refresh(); } };
}
