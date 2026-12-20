const nomesComodos = {
  enfermaria: 'Enfermaria',
  laboratorio: 'Laboratório forense',
  arquivo: 'Arquivo de casos',
  oficina: 'Oficina de equipamentos',
  seguranca: 'Segurança',
  limpeza: 'Limpeza e manutenção',
  interrogatorio: 'Sala de interrogatório'
};
const formatarMoeda = centavos => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL'
}).format(Number(centavos) / 100);

export function iniciarBaseDaEquipe({ banco, contexto }) {
  const root = document.createElement('section');
  root.className = 'team-base';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  let chave = '';
  let dados = null;
  let pendente = false;
  let carregando = false;
  let geracao = 0;
  let ultimaConsulta = 0;
  let limiteHistorico = 50;
  let assinatura = '';
  let ultimaPrevia;
  function elemento(tag, texto) {
    const node = document.createElement(tag);
    if (texto !== undefined) node.textContent = texto;
    return node;
  }
  function mesmaSessao(sessao) {
    const atual = contexto();
    return atual.codigo === sessao.codigo && atual.uid === sessao.uid;
  }
  function mestre() {
    const sessao = contexto();
    return sessao.papel === 'mestre' && !sessao.previa;
  }
  function botao(texto, acao, desabilitado = false) {
    const node = elemento('button', texto);
    node.type = 'button';
    node.className = 'outline';
    node.disabled = pendente || desabilitado;
    node.onclick = acao;
    return node;
  }
  function painel(titulo) {
    const section = elemento('section');
    section.className = 'team-base-panel';
    section.append(elemento('h4', titulo));
    return section;
  }
  function mensagemErro(erro) {
    return erro?.message || 'Não foi possível concluir. Confira a conexão e tente novamente.';
  }
  async function executar(acao, payload = {}, operacao = crypto.randomUUID()) {
    if (pendente) return false;
    const sessao = contexto();
    if (!sessao.uid || !sessao.codigo || sessao.previa) return false;
    pendente = true;
    status.textContent = 'Salvando…';
    renderizar();
    try {
      const { error } = await banco.rpc('manage_campaign_base', {
        p_campaign: sessao.codigo, p_action: acao, p_payload: payload, p_operation: operacao
      });
      if (error) throw error;
      if (!mesmaSessao(sessao)) return false;
      status.textContent = 'Alteração registrada na base.';
      geracao += 1;
      ultimaConsulta = 0;
      await carregar(true);
      return true;
    } catch (erro) {
      if (mesmaSessao(sessao)) status.textContent = mensagemErro(erro);
      return false;
    } finally {
      if (mesmaSessao(sessao)) {
        pendente = false;
        renderizar();
      }
    }
  }
  function abrirFormulario(titulo, criarCampos, enviar) {
    const sessao = contexto();
    const dialog = elemento('dialog');
    dialog.className = 'workspace-dialog team-base-dialog';
    const form = elemento('form');
    form.append(elemento('h3', titulo));
    function campo(label, tipo, valor = '') {
      const wrapper = elemento('label', label);
      const input = elemento(tipo === 'textarea' || tipo === 'select' ? tipo : 'input');
      if (input.tagName === 'INPUT') input.type = tipo;
      input.value = valor;
      wrapper.append(input); form.append(wrapper);
      return input;
    }
    const ler = criarCampos(campo, form);
    const retorno = elemento('p');
    retorno.setAttribute('role','status');
    const salvar = elemento('button','Confirmar');
    salvar.type = 'submit'; salvar.className = 'primary';
    const cancelar = botao('Cancelar', () => dialog.close());
    form.append(retorno, salvar, cancelar);
    form.onsubmit = async evento => {
      evento.preventDefault();
      if (!mesmaSessao(sessao)) {
        retorno.textContent = 'A campanha mudou. Feche esta janela e abra novamente.';
        return;
      }
      salvar.disabled = true; cancelar.disabled = true;
      try {
        const payload = ler();
        if (await enviar(payload)) dialog.close();
        else retorno.textContent = status.textContent;
      } catch (erro) { retorno.textContent = mensagemErro(erro); }
      finally { salvar.disabled = false; cancelar.disabled = false; }
    };
    dialog.append(form); document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  }
  function centavos(input) {
    const numero = Number(input.value);
    const valor = Math.round(numero * 100);
    if (!Number.isFinite(numero) || numero < 0 || valor > 100000000000 ||
      Math.abs(numero * 100 - valor) > 0.00001) throw Error('Informe um valor válido com até duas casas decimais.');
    return valor;
  }
  function dinheiro(tipo) {
    const operacao = crypto.randomUUID();
    abrirFormulario(tipo === 'entrada' ? 'Registrar pagamento ou recompensa' : 'Registrar despesa', (campo) => {
      const valor = campo('Valor em reais', 'number');
      valor.min = '0.01'; valor.step = '0.01'; valor.required = true;
      const motivo = campo('Motivo da movimentação', 'text');
      motivo.required = true; motivo.maxLength = 500;
      motivo.placeholder = tipo === 'entrada' ? 'Ex.: pagamento pelo caso Gabriel' : 'Ex.: transporte para a investigação';
      return () => ({ amount: centavos(valor) * (tipo === 'entrada' ? 1 : -1), reason: motivo.value.trim() });
    }, payload => executar('funds', payload, operacao));
  }
  function editarOferta(oferta) {
    abrirFormulario(nomesComodos[oferta.room_key] + ' · nível ' + oferta.level, (campo, form) => {
      form.append(elemento('p','A alteração vale para novos pedidos. Pedidos existentes mantêm o preço e benefício registrados.'));
      const preco = campo('Preço em reais', 'number', String(Number(oferta.price) / 100));
      preco.min = '0'; preco.step = '0.01'; preco.required = true;
      const beneficio = campo('Benefício da melhoria', 'textarea', oferta.benefit);
      beneficio.rows = 4; beneficio.maxLength = 2000; beneficio.required = true;
      return () => ({ room_key: oferta.room_key, level: oferta.level, price: centavos(preco), benefit: beneficio.value.trim() });
    }, payload => executar('catalog', payload));
  }
  function alternarLiberacao(oferta) {
    const liberado = !oferta.released_to_players;
    executar('catalog', {
      room_key: oferta.room_key,
      level: oferta.level,
      price: oferta.price,
      benefit: oferta.benefit,
      released_to_players: liberado
    });
  }
  function renderizar() {
    const sessao = contexto();
    const ehMestre = mestre();
    const target = document.getElementById(sessao.papel === 'jogador' || sessao.previa ? 'player-team-base' : 'master-team-base');
    if (!target) return;
    target.append(root);
    const detalhesAbertos = new Set([...root.querySelectorAll('details[open]')].map(node => node.dataset.baseDetail));
    root.replaceChildren();
    const header = elemento('header');
    header.className = 'team-base-header';
    header.append(elemento('small','CAMPANHA · RECURSOS COMPARTILHADOS'),
      elemento('h3',ehMestre ? 'Base da equipe · Administração' : 'Evolução da base'));
    if (sessao.codigo && sessao.uid) header.append(botao('Atualizar base', () => { void carregar(true); }));
    root.append(header, status);
    if (!sessao.uid || !sessao.codigo) {
      root.append(elemento('p','Abra uma campanha para acessar a base da equipe.'));
      return;
    }
    if (!dados) {
      root.append(elemento('p','Carregando a base…'));
      return;
    }
    if (!dados.base) {
      root.append(elemento('p','A equipe começa com uma sala simples. Prepare a base para disponibilizar as melhorias.'));
      if (ehMestre) root.append(botao('Preparar base', () => executar('initialize')));
      else root.append(elemento('p','O mestre precisa preparar a base desta campanha.'));
      return;
    }

    if (ehMestre) {
      const caixa = painel('Caixa da equipe');
      caixa.classList.add('team-base-balance');
      caixa.append(elemento('strong',formatarMoeda(dados.base.balance)),
        elemento('p','Dinheiro disponível para despesas e melhorias da base.'));
      caixa.append(botao('Registrar pagamento', () => dinheiro('entrada')),
        botao('Registrar despesa', () => dinheiro('saida')));
      root.append(caixa);
    } else {
      const intro = painel('A base de vocês');
      intro.append(elemento('p','Acompanhem os espaços já construídos e escolham as melhorias que o mestre liberar. Quando uma melhoria estiver disponível, vocês poderão solicitar pelo próprio site.'));
      root.append(intro);
    }

    const comodos = elemento('div');
    comodos.className = 'team-base-rooms';
    for (const [key,nome] of Object.entries(nomesComodos)) {
      const comprado = dados.rooms.find(item => item.room_key === key);
      const nivel = comprado?.level || 0;
      const proximo = dados.catalog.find(item => item.room_key === key && item.level === nivel + 1);
      const pedido = dados.requests.find(item => item.room_key === key && item.status === 'pending');
      const card = painel(nome);
      card.append(elemento('small','NÍVEL ' + nivel + ' DE 3'));
      card.append(elemento('p',comprado?.benefit || 'Ainda não construído.'));
      if (ehMestre) {
        if (proximo) {
          card.append(elemento('h5','Próxima melhoria · ' + formatarMoeda(proximo.price)),
            elemento('p',proximo.benefit),
            elemento('small',proximo.released_to_players ? 'VISÍVEL PARA OS JOGADORES' : 'AINDA NÃO LIBERADA'));
        } else {
          card.append(elemento('p','Cômodo totalmente equipado.'));
        }
        const catalogo = elemento('details');
        catalogo.dataset.baseDetail = key;
        catalogo.open = detalhesAbertos.has(key);
        catalogo.append(elemento('summary','Gerenciar níveis e liberação'));
        for (const oferta of dados.catalog.filter(item => item.room_key === key).sort((a,b) => a.level - b.level)) {
          const linha = elemento('div');
          linha.className = 'team-base-tier';
          linha.append(elemento('strong','Nível ' + oferta.level + ' · ' + formatarMoeda(oferta.price)),
            elemento('p',oferta.benefit),
            elemento('small',oferta.released_to_players ? 'Liberada para os jogadores' : 'Oculta dos jogadores'),
            botao(oferta.released_to_players ? 'Ocultar dos jogadores' : 'Liberar para os jogadores',
              () => alternarLiberacao(oferta)));
          linha.append(botao('Editar preço e benefício', () => editarOferta(oferta)));
          catalogo.append(linha);
        }
        card.append(catalogo);
      } else {
        if (proximo?.released_to_players) {
          card.append(elemento('h5','Melhoria liberada · nível ' + proximo.level),
            elemento('strong',formatarMoeda(proximo.price)),
            elemento('p',proximo.benefit));
          if (pedido) {
            card.append(elemento('p','Já existe um pedido aguardando a aprovação do mestre.'));
          } else if (!sessao.previa) {
            const operacao = crypto.randomUUID();
            card.append(botao('Solicitar esta evolução', () => executar('request', {
              room_key:key, expected_level:proximo.level, expected_price:proximo.price,
              expected_benefit:proximo.benefit
            }, operacao)));
          }
        } else if (nivel < 3) {
          card.append(elemento('p','Nenhuma evolução liberada para este espaço no momento.'));
        } else {
          card.append(elemento('p','Cômodo totalmente equipado.'));
        }
      }
      comodos.append(card);
    }
    root.append(comodos);

    const pedidos = painel(ehMestre ? 'Pedidos de evolução para aprovar' : 'Pedidos de evolução da equipe');
    const pendentes = dados.requests.filter(item => item.status === 'pending');
    if (!pendentes.length) pedidos.append(elemento('p','Nenhum pedido aguardando aprovação.'));
    for (const pedido of pendentes) {
      const item = elemento('article');
      item.className = 'team-base-request';
      item.append(elemento('h5',nomesComodos[pedido.room_key] + ' · nível ' + pedido.level),
        elemento('strong',formatarMoeda(pedido.price)),elemento('p',pedido.benefit),
        elemento('small',pedido.author_uid === sessao.uid ? 'Solicitado por você' : 'Solicitado por outro integrante'));
      if (ehMestre) {
        const insuficiente = Number(dados.base.balance) < Number(pedido.price);
        if (insuficiente) item.append(elemento('p','Saldo insuficiente. Registre recursos antes de aprovar.'));
        item.append(botao('Aprovar e descontar', () => executar('approve',{request_id:pedido.id}), insuficiente),
          botao('Recusar pedido', () => executar('reject',{request_id:pedido.id})));
      }
      pedidos.append(item);
    }
    const decididos = dados.requests.filter(item => item.status !== 'pending');
    if (decididos.length) {
      const historico = elemento('details');
      historico.dataset.baseDetail = 'pedidos';
      historico.open = detalhesAbertos.has('pedidos');
      historico.append(elemento('summary','Histórico de evoluções solicitadas'));
      for (const pedido of decididos) {
        historico.append(elemento('p',nomesComodos[pedido.room_key] + ' · nível ' + pedido.level + ' · ' +
          (pedido.status === 'approved' ? 'Aprovado' : 'Recusado') + ' · ' + formatarMoeda(pedido.price)));
      }
      pedidos.append(historico);
    }
    root.append(pedidos);

    if (ehMestre) {
      const historico = elemento('details');
      historico.className = 'team-base-panel';
      historico.dataset.baseDetail = 'caixa';
      historico.open = detalhesAbertos.has('caixa');
      historico.append(elemento('summary','Histórico do caixa'));
      historico.append(elemento('p','Cada entrada, despesa e compra fica registrada aqui. Valores em reais.'));
      if (!dados.ledger.length) historico.append(elemento('p','Nenhuma movimentação registrada.'));
      for (const linha of dados.ledger) {
        const item = elemento('article');
        item.className = 'team-base-ledger-entry';
        const sinal = Number(linha.amount) > 0 ? '+' : '';
        item.append(elemento('strong',sinal + formatarMoeda(linha.amount)),elemento('p',linha.reason),
          elemento('small',new Date(linha.created_at).toLocaleString('pt-BR') + ' · Saldo após a movimentação ' + formatarMoeda(linha.balance_after)));
        historico.append(item);
      }
      if (dados.ledger.length === limiteHistorico) historico.append(botao('Ver mais movimentações', () => { limiteHistorico += 50; void carregar(true); }));
      root.append(historico);
    }
  }
  async function carregar(forcar = false) {
    const sessao = contexto();
    if (!sessao.uid || !sessao.codigo || carregando || (!forcar && Date.now() - ultimaConsulta < 10000)) return;
    const numero = geracao;
    carregando = true;
    try {
      const respostas = await Promise.all([
        banco.from('campaign_base').select('balance').eq('campaign_id',sessao.codigo).maybeSingle(),
        banco.from('campaign_base_catalog').select('room_key,level,price,benefit,released_to_players').eq('campaign_id',sessao.codigo),
        banco.from('campaign_base_rooms').select('room_key,level,benefit').eq('campaign_id',sessao.codigo),
        banco.from('campaign_base_requests').select('id,author_uid,room_key,level,price,benefit,status,created_at').eq('campaign_id',sessao.codigo).order('created_at',{ascending:false}),
        banco.from('campaign_base_ledger').select('id,amount,reason,balance_after,created_at').eq('campaign_id',sessao.codigo).order('created_at',{ascending:false}).limit(limiteHistorico)
      ]);
      if (!mesmaSessao(sessao) || numero !== geracao) return;
      for (const resposta of respostas) if (resposta.error) throw resposta.error;
      const next = { base:respostas[0].data, catalog:respostas[1].data || [], rooms:respostas[2].data || [],
        requests:respostas[3].data || [], ledger:respostas[4].data || [] };
      ultimaConsulta = Date.now();
      const json = JSON.stringify(next);
      if (json !== assinatura) { dados = next; assinatura = json; renderizar(); }
    } catch (erro) {
      if (mesmaSessao(sessao) && numero === geracao) {
        status.textContent = 'Não foi possível atualizar a base. ' + mensagemErro(erro);
      }
    } finally {
      carregando = false;
      if (numero !== geracao) void carregar(true);
    }
  }
  function sync() {
    const sessao = contexto();
    const key = [sessao.uid,sessao.codigo].join(':');
    if (key !== chave) {
      chave = key; geracao += 1; dados = null; ultimaConsulta = 0; assinatura = ''; limiteHistorico = 50;
      pendente = false; status.textContent = '';
      renderizar();
    }
    const target = document.getElementById(sessao.papel === 'jogador' || sessao.previa ? 'player-team-base' : 'master-team-base');
    if (root.parentElement !== target || ultimaPrevia !== sessao.previa) {
      ultimaPrevia = sessao.previa; renderizar();
    }
    if (!root.closest('[hidden]')) void carregar();
  }
  setInterval(() => { if (!document.hidden && !root.closest('[hidden]')) void carregar(); }, 12000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !root.closest('[hidden]')) void carregar(true); });
  return { sync };
}
