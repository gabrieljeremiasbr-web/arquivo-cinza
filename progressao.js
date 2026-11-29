const tipos = {grant:'Concessão', upgrade:'Melhoria', training:'Treinamento', use:'Uso de perícia'};
const estados = {pending:'Aguardando revisão', approved:'Aprovado', rejected:'Recusado'};
const recursos = {pv:'Vida máxima +2', san:'Sanidade máxima +2', pe:'PE máximo +1', habilidade:'Nova habilidade ou aprimoramento'};

function elemento(tag, texto, atributos = {}) {
  const node = document.createElement(tag);
  node.textContent = texto;
  Object.assign(node, atributos);
  return node;
}

export function valoresComPP(ficha, sinal, progressao = ficha.progression) {
  const bonus = progressao?.bonuses;
  if (!bonus) return ficha;
  const nova = {...ficha, atributos:{...ficha.atributos}, pericias:{...ficha.pericias}, progression:progressao};
  for (const [chave, pontos] of Object.entries(bonus)) {
    const [tipo, campo] = chave.split(':');
    const grupo = tipo === 'atributo' ? nova.atributos : tipo === 'pericia' ? nova.pericias : nova;
    const alvo = campo || tipo;
    grupo[alvo] = Number(grupo[alvo] ?? 0) + sinal * pontos;
  }
  return nova;
}

export function iniciarProgressao({supabase, campanha, fichaAtual, catalogo, atualizarFicha}) {
  const fichaArea = document.getElementById('aba-progressao');
  const mestreArea = document.getElementById('master-panel-progressao');
  let ultimaRolagem;

  function montar(area, mestre) {
    let pagina = 0;
    const porPagina = 20;
    let leitura = 0;
    let enviando = false;
    let envioConfirmacao;
    const seletorFicha = elemento('select', '', {ariaLabel:'Personagem'});
    const atualizar = elemento('button', 'Atualizar evolução', {type:'button', className:'outline'});
    const saldo = elemento('p', '', {className:'pp-saldo'});
    const filtro = elemento('select', '');
    filtro.add(new Option('Todos os registros', ''));
    filtro.add(new Option('Aguardando revisão', 'pending'));
    const status = elemento('p', '', {role:'status'});
    const historico = elemento('ol', '', {className:'pp-historico'});
    const anterior = elemento('button', 'Registros mais recentes', {type:'button', className:'outline', hidden:true});
    const mais = elemento('button', 'Registros mais antigos', {type:'button', className:'outline', hidden:true});
    const paginacao = elemento('div', '', {className:'pp-topo'});
    paginacao.append(anterior, mais);
    const form = elemento('form', '', {className:'pp-form'});
    const tipo = elemento('select', '', {name:'tipo'});
    for (const chave of mestre ? ['grant','upgrade','training','use'] : ['upgrade','training','use']) {
      tipo.add(new Option(tipos[chave], chave));
    }
    const alvo = elemento('select', '', {name:'alvo', required:true});
    const pontos = elemento('input', '', {type:'number', min:'1', max:'100', step:'1', value:'1', required:true});
    const detalhe = elemento('textarea', '', {rows:3, maxLength:1000, required:true});
    const enviar = elemento('button', '', {type:'submit', className:'primary'});
    const rotulo = (texto, campo) => {
      const label = elemento('label', texto);
      label.append(campo);
      return label;
    };
    const alvoLabel = rotulo('Melhoria ou perícia', alvo);
    const pontosLabel = rotulo('Pontos de Progressão (PP)', pontos);
    const detalheLabel = rotulo('Justificativa ou relato', detalhe);
    form.append(rotulo('Registro', tipo), alvoLabel, pontosLabel, detalheLabel, enviar);

    const conteudo = elemento('div', '', {className:'pp-conteudo'});
    const painel = elemento('section', '', {className:'panel pp-painel'});
    const topo = elemento('div', '', {className:'pp-topo'});
    if (mestre) topo.append(rotulo('Personagem', seletorFicha));
    topo.append(atualizar);
    conteudo.append(saldo, form, elemento('h4', 'Histórico de evolução'));
    if (mestre) conteudo.append(rotulo('Filtrar histórico', filtro));
    conteudo.append(historico, paginacao);
    painel.append(elemento('h3', mestre ? 'Evolução dos personagens' : 'Evolução do personagem'),
      elemento('p', 'Treinamento entre sessões e uso de perícia rendem 1 PP após validação do mestre. As melhorias consomem PP quando aprovadas.'),
      topo, status, conteudo);
    area.append(painel);

    function contexto() {
      const atual = campanha();
      const ficha = mestre ? atual.fichas.find(f => f.id === seletorFicha.value)
        : atual.fichas.find(f => f.id === fichaAtual());
      return {codigo:atual.codigo, ficha, mestre:atual.papel === 'mestre'};
    }

    function atualizarCampos(ficha) {
      const anterior = alvo.value;
      const {atributos, pericias} = ficha ? catalogo(ficha) : {atributos:[],pericias:[]};
      alvo.replaceChildren();
      if (tipo.value === 'upgrade') {
        atributos.forEach(([id, nome]) => alvo.add(new Option(nome + ' +1 · 3 PP', 'atributo:' + id)));
        pericias.forEach(([nome]) => alvo.add(new Option(nome + ' +1 · 2 PP', 'pericia:' + nome)));
        Object.entries(recursos).forEach(([id, nome]) => alvo.add(new Option(nome + (id === 'habilidade' ? ' · 3 PP' : ' · 1 PP'), id)));
      } else if (tipo.value === 'use') {
        pericias.forEach(([nome]) => alvo.add(new Option(nome, nome)));
      }
      if ([...alvo.options].some(option => option.value === anterior)) alvo.value = anterior;
      alvoLabel.hidden = alvo.disabled = !['upgrade','use'].includes(tipo.value);
      pontosLabel.hidden = pontos.disabled = tipo.value !== 'grant';
      detalhe.placeholder = {
        grant:'Motivo da concessão', upgrade:'Justifique a melhoria. Para habilidades, informe o nome e a regra completa.',
        training:'Descreva o que treinou entre sessões, quando e como.', use:'Descreva a cena e o resultado do teste.'
      }[tipo.value];
      enviar.textContent = tipo.value === 'grant' ? 'Conceder PP' : 'Enviar para revisão';
    }

    const nomeAlvo = (entry, ficha) => {
      if (entry.target.startsWith('atributo:')) {
        return (catalogo(ficha).atributos.find(([id]) => id === entry.target.slice(9))?.[1] || entry.target.slice(9)) + ' +1';
      }
      if (entry.target.startsWith('pericia:')) return entry.target.slice(8) + ' +1';
      return recursos[entry.target] || entry.target;
    };

    function registro(entry, ctx) {
      const item = elemento('li', '');
      const titulo = [tipos[entry.kind], nomeAlvo(entry, ctx.ficha)].filter(Boolean).join(' · ');
      const momento = data => new Date(data).toLocaleString('pt-BR');
      item.append(elemento('strong', titulo),
        elemento('p', estados[entry.status] + ' · ' + (entry.points > 0 ? '+' : '') + entry.points + ' PP'),
        elemento('p', entry.description),
        elemento('small', 'Enviado em ' + momento(entry.created_at)));
      if (entry.reviewed_at && entry.kind !== 'grant') {
        item.append(elemento('p', 'Revisado em ' + momento(entry.reviewed_at)));
      }
      if (entry.review_note) item.append(elemento('p', 'Parecer do mestre · ' + entry.review_note));
      if (ctx.mestre && mestre && entry.status === 'pending') {
        const revisao = elemento('div', '', {className:'pp-revisao'});
        const parecer = elemento('input', '', {maxLength:1000});
        revisao.append(rotulo('Parecer do mestre (opcional)', parecer));
        for (const [acao, texto] of [['approve','Aprovar'], ['reject','Recusar']]) {
          const botao = elemento('button', texto, {className:'outline', type:'button'});
          botao.onclick = () => executar(ctx, {p_action:acao, p_entry:entry.id, p_description:parecer.value}, revisao);
          revisao.append(botao);
        }
        item.append(revisao);
      }
      return item;
    }

    async function carregar() {
      const vez = ++leitura;
      const ctx = contexto();
      conteudo.hidden = !ctx.codigo || !ctx.ficha || (mestre && !ctx.mestre);
      saldo.textContent = '';
      historico.replaceChildren();
      anterior.hidden = mais.hidden = true;
      if (conteudo.hidden) {
        status.textContent = ctx.codigo ? 'Selecione uma ficha compartilhada da campanha.' : 'Entre em uma campanha compartilhada para usar a evolução.';
        return;
      }
      atualizarCampos(ctx.ficha);
      status.textContent = 'Carregando evolução…';
      const filtros = {p_campaign:ctx.codigo,p_character:ctx.ficha.id,p_action:'balance'};
      let consulta = supabase.from('character_progression')
        .select('id,kind,target,description,status,points,created_at,reviewed_at,review_note')
        .eq('campaign_id',ctx.codigo).eq('character_id',ctx.ficha.id);
      if (mestre && filtro.value) consulta = consulta.eq('status', filtro.value);
      const [total, lista] = await Promise.all([
        supabase.rpc('manage_character_progression', filtros),
        consulta.order('created_at',{ascending:false}).order('id',{ascending:false})
          .range(pagina * porPagina, (pagina + 1) * porPagina)
      ]);
      if (vez !== leitura || contexto().codigo !== ctx.codigo || contexto().ficha?.id !== ctx.ficha.id) return;
      if (total.error || lista.error) {
        status.textContent = 'Não foi possível consultar a evolução. Use Atualizar evolução para tentar novamente.';
        return;
      }
      status.textContent = '';
      saldo.textContent = total.data.balance + ' PP disponíveis';
      historico.replaceChildren(...lista.data.slice(0,porPagina).map(entry => registro(entry,ctx)));
      if (!lista.data.length) historico.append(elemento('li','Nenhum registro de evolução.'));
      anterior.hidden = pagina === 0;
      mais.hidden = lista.data.length <= porPagina;
    }

    async function executar(ctx, args, controles) {
      if (enviando || !ctx.ficha || !ctx.codigo) return;
      enviando = true;
      const botoes = [...controles.querySelectorAll('button')];
      botoes.forEach(botao => {botao.disabled = true;});
      status.textContent = 'Salvando…';
      try {
        const {error} = await supabase.rpc('manage_character_progression',
          {p_campaign:ctx.codigo,p_character:ctx.ficha.id,...args});
        if (error) throw error;
        if (controles === form) {
          envioConfirmacao = undefined;
          if (contexto().codigo === ctx.codigo && contexto().ficha?.id === ctx.ficha.id) detalhe.value = '';
        }
        if (args.p_action === 'approve') await atualizarFicha(ctx.codigo, ctx.ficha.id);
        await carregar();
      } catch (erro) {
        status.textContent = erro.message || 'Não foi possível salvar. Tente novamente.';
      } finally {
        enviando = false;
        botoes.forEach(botao => {botao.disabled = false;});
      }
    }

    tipo.onchange = () => atualizarCampos(contexto().ficha);
    form.onsubmit = evento => {
      evento.preventDefault();
      const ctx = contexto();
      const args = {p_action:'submit',p_kind:tipo.value,p_target:alvo.disabled?'':alvo.value,
        p_description:detalhe.value,p_amount:pontos.disabled?0:Number(pontos.value)};
      const chave = JSON.stringify([ctx.codigo,ctx.ficha?.id,args]);
      if (envioConfirmacao?.chave !== chave) envioConfirmacao = {chave,id:crypto.randomUUID()};
      executar(ctx, {...args,p_entry:envioConfirmacao.id}, form);
    };
    filtro.onchange = () => {pagina = 0; carregar();};
    seletorFicha.onchange = () => {pagina = 0; detalhe.value = ''; carregar();};
    atualizar.onclick = () => carregar();
    anterior.onclick = () => {pagina -= 1; carregar();};
    mais.onclick = () => {pagina += 1; carregar();};
    let chaveAnterior;
    return () => {
      const atual = campanha();
      if (mestre) {
        const selecao = seletorFicha.value;
        seletorFicha.replaceChildren(...atual.fichas.map(f => new Option(f.titulo || f.id, f.id)));
        if (atual.fichas.some(f => f.id === selecao)) seletorFicha.value = selecao;
      }
      const ctx = contexto();
      const chave = JSON.stringify([ctx.codigo,ctx.ficha?.id]);
      if (chave !== chaveAnterior) {
        chaveAnterior = chave;
        detalhe.value = '';
        pagina = 0;
      }
      if (!mestre && ultimaRolagem && ultimaRolagem.codigo === ctx.codigo && ultimaRolagem.ficha === ctx.ficha?.id) {
        tipo.value = 'use';
        atualizarCampos(ctx.ficha);
        alvo.value = ultimaRolagem.pericia;
        detalhe.value = 'Resultado na ficha: ' + ultimaRolagem.total + '. Cena: ';
        ultimaRolagem = undefined;
      }
      carregar();
    };
  }

  return {
    ficha:montar(fichaArea,false),
    mestre:montar(mestreArea,true),
    prepararUso(ficha, pericia, total) {ultimaRolagem = {codigo:campanha().codigo,ficha,pericia,total};}
  };
}
