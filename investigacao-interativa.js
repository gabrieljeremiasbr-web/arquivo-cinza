import { criarTetrarca } from './tetrarca.js';

const prefixos = ['board-link-', 'board-card-', 'phone-device-', 'phone-secret-'];
export const registroInterativo = id => prefixos.some(prefixo => id.startsWith(prefixo));

export function iniciarInvestigacaoInterativa({ banco, contexto }) {
  const painel = document.getElementById('investigacao-interativa');
  const detalhesEnigmas = painel.querySelector('#investigation-riddles-details');
  const quadro = painel.querySelector('[data-quadro]');
  const categoria = painel.querySelector('#quadro-categoria');
  const conexoes = painel.querySelector('#quadro-conexoes');
  const ligacoes = painel.querySelector('[data-ligacoes]');
  const formCartao = painel.querySelector('#form-cartao-quadro');
  const adicionarCartao = painel.querySelector('#adicionar-cartao-quadro');
  const formLigacao = painel.querySelector('#form-ligacao');
  const formCelular = painel.querySelector('#form-celular');
  const tipoEnigma = formCelular.elements.namedItem('tipo');
  const tipoTetrarca = 'Cadeado do Tetrarca';
  const tipoCarro = 'Trava do carro';
  const comandosCarro = {1: ['🔒', 'Trancar'], 2: ['🔓', 'Destrancar'], 3: ['🚨', 'Alarme']};
  let sequenciaCarro = '1132';
  const editorCarro = formCelular.querySelector('[data-car-field]');
  const campoPin = formCelular.elements.namedItem('pin');
  const camposTelefone = [...formCelular.querySelectorAll('[data-phone-field]')];
  const editorContatos = formCelular.querySelector('[data-contact-editor]');
  const adicionarContato = formCelular.querySelector('[data-add-contact]');
  const celulares = painel.querySelector('[data-celulares]');
  const buscaEnigmas = painel.querySelector('#riddle-search');
  const contadorEnigmas = painel.querySelector('#riddle-visible-count');
  const status = painel.querySelector('[role="status"]');
  let registros = [];
  let codigoAtual = '';
  let linhas = [];
  let cartoes = new Map();

  function atualizarCamposTelefone() {
    const celular = tipoEnigma.value === 'Celular';
    const carro = tipoEnigma.value === tipoCarro;
    editorCarro.hidden = !carro;
    const tetrarca = tipoEnigma.value === tipoTetrarca;
    campoPin.pattern = tetrarca ? '[0-9]{4}' : '[0-9]{4,8}';
    campoPin.maxLength = tetrarca ? 4 : 8;
    campoPin.closest('label').firstChild.textContent = tetrarca ? 'Combinação de 4 dígitos' : 'PIN de 4 a 8 dígitos';
    campoPin.disabled = carro;
    campoPin.closest('[data-pin-field]').hidden = carro;
    formCelular.querySelectorAll('[data-standard-field]').forEach(campo => { campo.hidden = carro; });
    camposTelefone.forEach(campo => { campo.hidden = !celular; });
  }
  tipoEnigma.addEventListener('change', atualizarCamposTelefone);
  atualizarCamposTelefone();

  const elemento = (tag, texto) => {
    const no = document.createElement(tag);
    if (texto !== undefined) no.textContent = texto;
    return no;
  };

  function controleCarro(aoComando) {
    const botoes = elemento('div');
    botoes.className = 'carro-botoes';
    const espacos = elemento('div');
    espacos.className = 'carro-espacos';
    espacos.setAttribute('aria-hidden', 'true');
    const marcas = Array.from({length: 4}, () => elemento('span'));
    espacos.append(...marcas);
    for (const [codigo, [icone, nome]] of Object.entries(comandosCarro)) {
      const botao = elemento('button', icone + ' ' + nome);
      botao.type = 'button';
      botao.onclick = () => aoComando(codigo);
      botoes.append(botao);
    }
    return {
      botoes, espacos,
      desenhar(sequencia) {
        marcas.forEach((marca, i) => { marca.textContent = comandosCarro[sequencia[i]]?.[0] || ''; });
      },
      bloquear(bloqueado) {
        Array.from(botoes.children).forEach(botao => { botao.disabled = bloqueado; });
      }
    };
  }

  const editorControle = controleCarro(comando => {
    if (sequenciaCarro.length === 4) return;
    sequenciaCarro += comando;
    editorControle.desenhar(sequenciaCarro);
    editorControle.bloquear(sequenciaCarro.length === 4);
  });
  const limparCarro = elemento('button', 'Limpar sequência');
  limparCarro.type = 'button';
  limparCarro.onclick = () => {
    sequenciaCarro = '';
    editorControle.desenhar(sequenciaCarro);
    editorControle.bloquear(false);
  };
  editorCarro.querySelector('[data-car-controls]').append(editorControle.espacos, editorControle.botoes, limparCarro);
  function reiniciarCarro() {
    sequenciaCarro = '1132';
    editorControle.desenhar(sequenciaCarro);
    editorControle.bloquear(true);
  }
  reiniciarCarro();

  let audioCarro;
  function prepararAudioCarro() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audioCarro ||= new Audio();
      if (audioCarro.state === 'suspended') void audioCarro.resume().catch(() => {});
    } catch {
      // A trava continua funcionando quando o navegador não permite áudio.
    }
  }

  function tocarTravaCarro(abriu) {
    if (audioCarro?.state !== 'running') return;
    const notas = abriu ? [175, 105, 680] : [880, 650, 880, 650, 880, 650];
    const intervalo = abriu ? 0.055 : 0.145;
    const inicio = audioCarro.currentTime;
    notas.forEach((frequencia, indice) => {
      const tempo = inicio + intervalo * indice;
      const tom = audioCarro.createOscillator();
      const volume = audioCarro.createGain();
      tom.type = abriu ? 'triangle' : 'sawtooth';
      tom.frequency.value = frequencia;
      volume.gain.setValueAtTime(0.001, tempo);
      volume.gain.exponentialRampToValueAtTime(abriu ? 0.16 : 0.085, tempo + 0.01);
      volume.gain.exponentialRampToValueAtTime(0.001, tempo + intervalo - 0.006);
      tom.connect(volume).connect(audioCarro.destination);
      tom.start(tempo);
      tom.stop(tempo + intervalo);
    });
  }

  function exibirTravaCarro(item, codigo) {
    const tela = elemento('section');
    tela.className = 'carro-enigma';
    const titulo = elemento('h3', item.titulo);
    const foto = elemento('div');
    foto.className = 'carro-foto';
    const estado = elemento('strong', item.conteudo ? 'Carro destrancado' : 'Carro trancado');
    foto.append(estado);
    const colunas = elemento('div');
    colunas.className = 'carro-colunas';
    const controle = elemento('section');
    controle.append(elemento('h4', 'Controle do carro'));
    const recibo = elemento('section');
    const pista = elemento('p', item.dica || 'Nenhum recibo encontrado.');
    pista.className = 'carro-recibo';
    recibo.append(elemento('h4', 'Pista encontrada'), pista);
    colunas.append(controle, recibo);
    tela.append(titulo, foto, colunas);

    if (item.conteudo) {
      const descoberta = elemento('p', item.conteudo);
      descoberta.className = 'carro-descoberta';
      controle.replaceChildren(elemento('h4', 'Porta-luvas aberto'), descoberta);
      return tela;
    }

    let tentativa = '';
    const retorno = elemento('p', 'Aguardando o primeiro comando.');
    retorno.setAttribute('role', 'status');
    const controleJogador = controleCarro(async comando => {
      prepararAudioCarro();
      tentativa += comando;
      controleJogador.desenhar(tentativa);
      retorno.textContent = tentativa.length + ' de 4 comandos.';
      if (tentativa.length < 4) return;
      controleJogador.bloquear(true);
      try {
        const { data, error } = await banco.rpc('unlock_campaign_phone', {
          p_campaign: codigo, p_phone: item.id, p_pin: tentativa
        });
        if (error) throw error;
        if (contexto().codigo !== codigo) return;
        if (data) {
          tocarTravaCarro(true);
          const atual = registros.find(registro => registro.id === item.id);
          if (atual) atual.conteudo = data;
          window.dispatchEvent(new Event('puzzle-discovery-change'));
          renderizar();
          return;
        }
        if (!tela.isConnected) return;
        tocarTravaCarro(false);
        retorno.textContent = 'Os faróis piscaram. Tente outra sequência.';
        foto.classList.add('carro-pisca');
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch {
        retorno.textContent = 'Não foi possível verificar a sequência. Tente novamente.';
      }
      foto.classList.remove('carro-pisca');
      tentativa = '';
      controleJogador.desenhar(tentativa);
      controleJogador.bloquear(false);
    });
    controle.append(controleJogador.botoes, elemento('p', 'Sequência atual'), controleJogador.espacos, retorno);
    return tela;
  }

  function criarCampoMensagem(mensagem = {}) {
    const linha = elemento('div');
    linha.className = 'telefone-mensagem-editor';
    linha.dataset.contactMessage = '';
    const campoRemetente = elemento('label', 'Quem enviou');
    const remetente = elemento('select');
    remetente.dataset.messageDirection = '';
    remetente.add(new Option('Contato', 'recebida'));
    remetente.add(new Option('Você', 'enviada'));
    remetente.value = mensagem.direcao === 'enviada' ? 'enviada' : 'recebida';
    campoRemetente.append(remetente);
    const campoTexto = elemento('label', 'Mensagem');
    const texto = elemento('textarea');
    texto.maxLength = 1000;
    texto.rows = 2;
    texto.placeholder = 'Escreva o conteúdo da mensagem…';
    texto.value = mensagem.texto || '';
    texto.dataset.messageText = '';
    campoTexto.append(texto);
    const remover = elemento('button', 'Remover');
    remover.type = 'button';
    remover.className = 'telefone-mensagem-remover outline';
    remover.setAttribute('aria-label', 'Remover mensagem');
    remover.onclick = () => linha.remove();
    linha.append(campoRemetente, campoTexto, remover);
    return linha;
  }

  function criarCampoContato(nome = '', detalhe = '', mensagens = []) {
    const linha = elemento('div');
    linha.className = 'telefone-contato-linha';
    linha.dataset.contactRow = '';
    const campoNome = elemento('label', 'Nome');
    const inputNome = elemento('input');
    inputNome.type = 'text';
    inputNome.maxLength = 80;
    inputNome.placeholder = 'Nome do contato';
    inputNome.value = nome;
    inputNome.dataset.contactName = '';
    campoNome.append(inputNome);
    const campoDetalhe = elemento('label', 'Telefone ou observação');
    const inputDetalhe = elemento('input');
    inputDetalhe.type = 'text';
    inputDetalhe.maxLength = 120;
    inputDetalhe.placeholder = '(00) 00000-0000';
    inputDetalhe.value = detalhe;
    inputDetalhe.dataset.contactDetail = '';
    campoDetalhe.append(inputDetalhe);
    const conversa = elemento('div');
    conversa.className = 'telefone-conversa-editor';
    conversa.dataset.contactMessages = '';
    mensagens.forEach(mensagem => conversa.append(criarCampoMensagem(mensagem)));
    if (!conversa.children.length) conversa.append(criarCampoMensagem());
    const adicionarMensagem = elemento('button', '＋ Adicionar mensagem');
    adicionarMensagem.type = 'button';
    adicionarMensagem.className = 'telefone-adicionar-mensagem outline';
    adicionarMensagem.onclick = () => {
      const campo = criarCampoMensagem();
      conversa.append(campo);
      campo.querySelector('[data-message-text]').focus();
    };
    const remover = elemento('button', 'Remover contato');
    remover.type = 'button';
    remover.className = 'telefone-contato-remover outline';
    remover.setAttribute('aria-label', 'Remover contato');
    remover.onclick = () => {
      linha.remove();
      if (!editorContatos.querySelector('[data-contact-row]')) editorContatos.append(criarCampoContato());
    };
    const topo = elemento('div');
    topo.className = 'telefone-contato-dados';
    topo.append(campoNome, campoDetalhe, remover);
    const cabecalhoConversa = elemento('div');
    cabecalhoConversa.className = 'telefone-conversa-top';
    cabecalhoConversa.append(elemento('strong', 'Conversa'), adicionarMensagem);
    linha.append(topo, cabecalhoConversa, conversa);
    return linha;
  }

  function reiniciarContatos() {
    editorContatos.replaceChildren(criarCampoContato());
  }
  adicionarContato.onclick = () => {
    const linha = criarCampoContato();
    editorContatos.append(linha);
    linha.querySelector('[data-contact-name]').focus();
  };
  reiniciarContatos();

  function desenharLinhas() {
    const svg = quadro.querySelector('svg');
    if (!svg) return;
    svg.replaceChildren();
    const origem = quadro.getBoundingClientRect();
    for (const { de, para } of linhas) {
      const a = cartoes.get(de)?.getBoundingClientRect();
      const b = cartoes.get(para)?.getBoundingClientRect();
      if (!a?.width || !b?.width || !origem.width) continue;
      const linha = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      linha.setAttribute('x1', a.left + a.width / 2 - origem.left);
      linha.setAttribute('y1', a.top + a.height / 2 - origem.top);
      linha.setAttribute('x2', b.left + b.width / 2 - origem.left);
      linha.setAttribute('y2', b.top + b.height / 2 - origem.top);
      svg.append(linha);
    }
  }
  new ResizeObserver(desenharLinhas).observe(quadro);

  function renderizar() {
    const { codigo, papel, previa } = contexto();
    if (codigo !== codigoAtual) {
      codigoAtual = codigo;
      registros = [];
      status.textContent = '';
      categoria.value = '0';
      definirConexoes(false);
      formLigacao.reset();
      formCartao.reset();
      adicionarCartao.open = false;
      formCelular.reset();
      reiniciarCarro();
      atualizarCamposTelefone();
    }
    const destino = document.getElementById(previa ? 'interativa-jogador' : 'interativa-mestre');
    if (painel.parentElement !== destino) destino.append(painel);
    if (previa) {
      document.getElementById('interativa-enigmas').append(detalhesEnigmas);
      detalhesEnigmas.hidden = !codigo;
    } else {
      document.getElementById('interativa-enigmas-mestre').append(detalhesEnigmas);
      detalhesEnigmas.hidden = !codigo;
    }
    const mostrandoEnigmasMestre = !document.getElementById('master-panel-enigmas').hidden;
    if (previa || mostrandoEnigmasMestre) detalhesEnigmas.append(status);
    else painel.append(status);
    painel.hidden = !codigo;
    adicionarCartao.hidden = papel !== 'jogador';
    formCelular.hidden = papel !== 'mestre' || previa;
    quadro.dataset.categoria = categoria.value;
    const visiveis = previa ? registros.filter(item => item.liberado) : registros;
    if (previa) {
      const totalCartoes = visiveis.filter(item => item.id.startsWith('board-card-')).length;
      const totalEnigmas = visiveis.filter(item => item.id.startsWith('phone-device-')).length;
      const quadroTab = document.getElementById('player-tab-board-count');
      const enigmaTab = document.getElementById('player-tab-riddle-count');
      if (quadroTab) quadroTab.textContent = totalCartoes + (totalCartoes === 1 ? ' cartão' : ' cartões');
      if (enigmaTab) enigmaTab.textContent = totalEnigmas + (totalEnigmas === 1 ? ' enigma liberado' : ' enigmas liberados');
    }
    const tipos = ['Pistas', 'Suspeitos', 'Perguntas em aberto'];
    const grupos = tipos.map((nome, indice) => {
      const grupo = elemento('section');
      grupo.dataset.categoria = indice;
      grupo.append(elemento('h4', nome));
      return grupo;
    });
    const titulos = new Map();
    cartoes = new Map();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    quadro.replaceChildren(svg, ...grupos);
    for (const item of visiveis) {
      const criadoNoQuadro = item.id.startsWith('board-card-');
      if (!item.liberado || (registroInterativo(item.id) && !criadoNoQuadro) || item.id === 'resumo-ultima-sessao') continue;
      const tipo = String(item.tipo || '').toLowerCase();
      const indice = /suspeit|personagem|npc/.test(tipo) ? 1 : /pergunta|hipótese/.test(tipo) ? 2 : 0;
      const titulo = item.titulo || 'Sem título';
      const cartao = elemento('article');
      cartao.append(elemento('strong', titulo));
      if (criadoNoQuadro) {
        cartao.append(elemento('small', 'Cartão da mesa'));
        if (item.texto) cartao.append(elemento('small', item.texto));
      }
      if (item.caso) cartao.append(elemento('small', item.caso));
      grupos[indice].append(cartao);
      titulos.set(item.id, titulo);
      cartoes.set(item.id, cartao);
    }
    for (const grupo of grupos) {
      if (grupo.children.length === 1) grupo.append(elemento('small', 'Nenhum cartão'));
    }
    linhas = visiveis.filter(item => item.id.startsWith('board-link-') &&
      titulos.has(item.de) && titulos.has(item.para));
    ligacoes.replaceChildren(...linhas.map(item => elemento('li',
      titulos.get(item.de) + ' ↔ ' + titulos.get(item.para) + ' — ' + item.motivo)));
    ligacoes.hidden = !linhas.length;
    for (const seletor of formLigacao.querySelectorAll('select')) {
      const anterior = seletor.value;
      seletor.replaceChildren(new Option('Escolher cartão', ''));
      for (const [id, titulo] of titulos) seletor.add(new Option(titulo, id));
      if (titulos.has(anterior)) seletor.value = anterior;
    }
    formLigacao.hidden = papel !== 'jogador' || titulos.size < 2;
    desenharLinhas();

    const abertos = new Set([...celulares.querySelectorAll('details[open]')].map(no => no.dataset.id));
    celulares.replaceChildren();
    const todosEnigmas = visiveis.filter(item => item.id.startsWith('phone-device-'));
    const filtro = papel === 'mestre' && !previa ? document.getElementById('master-riddle-filter').value : 'todos';
    const termo = (buscaEnigmas?.value || '').trim().toLocaleLowerCase('pt-BR');
    const enigmasFiltrados = todosEnigmas.filter(item => {
      const combinaEstado = filtro === 'todos' ||
        (filtro === 'oculto' && !item.liberado) ||
        (filtro === 'disponivel' && item.liberado && !item.conteudo) ||
        (filtro === 'resolvido' && item.liberado && item.conteudo);
      const texto = [item.titulo, item.tipo, item.caso, item.dica].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
      return combinaEstado && (!termo || texto.includes(termo));
    });
    if (contadorEnigmas) contadorEnigmas.textContent = enigmasFiltrados.length + (enigmasFiltrados.length === 1 ? ' desafio exibido' : ' desafios exibidos') + ' de ' + todosEnigmas.length;
    if (papel === 'mestre' && !previa) {
      document.getElementById('master-riddle-count').textContent = todosEnigmas.filter(item => !item.liberado).length + ' ocultos · ' +
        todosEnigmas.filter(item => item.liberado && !item.conteudo).length + ' disponíveis · ' +
        todosEnigmas.filter(item => item.liberado && item.conteudo).length + ' resolvidos';
    }
    for (const item of enigmasFiltrados) {
      const caixa = elemento('details');
      caixa.dataset.id = item.id;
      caixa.open = abertos.has(item.id);
      const estado = !item.liberado ? 'Oculto' : item.conteudo ? 'Resolvido' : 'Disponível';
      caixa.append(elemento('summary', (item.tipo || 'Celular') + ' · ' + item.titulo + ' · ' + estado));
      if (Array.isArray(item.dicasLiberadas)) {
        const dicas = elemento('section');
        dicas.append(elemento('h4', 'Dicas liberadas'));
        item.dicasLiberadas.forEach((dica, indice) => dicas.append(elemento('p', (indice + 1) + '. ' + dica)));
        caixa.append(dicas);
      }
      if (item.caso) caixa.append(elemento('small', item.caso));
      if (item.dica && ![tipoCarro, tipoTetrarca].includes(item.tipo)) caixa.append(elemento('p', 'Dica: ' + item.dica));
      if (item.tipo === tipoCarro) {
        caixa.append(exibirTravaCarro(item, codigo));
      } else if (item.tipo === tipoTetrarca) {
        caixa.append(criarTetrarca(item, async tentativa => {
          const { data, error } = await banco.rpc('unlock_campaign_phone', {
            p_campaign: codigo, p_phone: item.id, p_pin: tentativa
          });
          if (error) throw error;
          if (contexto().codigo !== codigo) return null;
          if (data) {
            const registro = registros.find(linha => linha.id === item.id);
            if (registro) registro.conteudo = data;
            window.dispatchEvent(new Event('puzzle-discovery-change'));
          }
          return data;
        }));
      } else if (item.conteudo) {
        exibirConteudoDesbloqueado(caixa, item.conteudo);
      } else {
        caixa.append(criarTeclado(item, codigo));
      }
      if (papel === 'mestre' && !previa) {
        const segredo = registros.find(registro => registro.id === item.id.replace('phone-device-', 'phone-secret-'));
        const textoSegredo = item.tipo === tipoCarro
          ? 'Sequência secreta: ' + (segredo?.pin ? Array.from(segredo.pin, digito => comandosCarro[digito]?.[1] || '?').join(' → ') : 'indisponível')
          : (segredo?.pin ? 'PIN cadastrado: ' + segredo.pin : 'PIN reservado ao mestre.');
        const pinMestre = elemento('p', textoSegredo);
        pinMestre.className = 'telefone-pin-mestre';
        pinMestre.setAttribute('aria-label', 'Segredo do enigma visível somente ao mestre');
        caixa.append(pinMestre);
        const configurarDicas = elemento('button', 'Editar dicas graduais');
        configurarDicas.type = 'button';
        configurarDicas.onclick = () => editarDicas(item, codigo);
        caixa.append(configurarDicas);
        [1, 2].forEach(nivel => {
          const liberarDica = elemento('button', nivel === 1 ? 'Liberar dica leve' : 'Liberar dica direta');
          liberarDica.type = 'button';
          liberarDica.disabled = !item.liberado || !segredo?.dicas?.[nivel - 1] ||
            (nivel === 2 && !item.dicasLiberadas?.length) || (item.dicasLiberadas?.length || 0) >= nivel;
          liberarDica.onclick = () => publicarDica(item, codigo, nivel, liberarDica);
          caixa.append(liberarDica);
        });
        const remover = elemento('button', 'Remover enigma');
        remover.type = 'button';
        remover.className = 'outline';
        const confirmacao = elemento('div');
        confirmacao.hidden = true;
        const confirmar = elemento('button', 'Confirmar remoção');
        confirmar.type = 'button';
        const cancelar = elemento('button', 'Cancelar');
        cancelar.type = 'button';
        const retorno = elemento('p');
        retorno.setAttribute('role', 'status');
        confirmacao.append(elemento('p', 'Remover este enigma e seu conteúdo da campanha?'), confirmar, cancelar, retorno);
        remover.onclick = () => {
          confirmacao.hidden = false;
          remover.hidden = true;
          confirmar.focus();
        };
        cancelar.onclick = () => {
          confirmacao.hidden = true;
          remover.hidden = false;
          retorno.textContent = '';
          remover.focus();
        };
        confirmar.onclick = async () => {
          cancelar.disabled = true;
          await removerEnigma(item, codigo, confirmar, retorno);
          cancelar.disabled = false;
        };
        const visibilidade = elemento('button', item.liberado ? 'Ocultar dos jogadores' : 'Liberar aos jogadores');
        visibilidade.type = 'button';
        visibilidade.className = 'outline';
        visibilidade.onclick = () => alterarVisibilidadeEnigma(item, codigo, visibilidade);
        caixa.append(visibilidade);
        if ([tipoCarro, tipoTetrarca].includes(item.tipo)) {
          const acoes = elemento('div');
          acoes.className = 'carro-botoes';
          const reiniciar = elemento('button', 'Reiniciar enigma');
          reiniciar.type = 'button';
          reiniciar.disabled = !item.conteudo;
          reiniciar.onclick = () => reiniciarEnigma(item, codigo, reiniciar);
          acoes.append(reiniciar, remover);
          caixa.append(acoes);
        } else {
          caixa.append(remover);
        }
        caixa.append(confirmacao);
      }
      celulares.append(caixa);
    }
    if (!celulares.children.length) celulares.append(elemento('p', papel === 'mestre' && !previa ? 'Nenhum enigma neste filtro. Use Criar enigma para preparar um desafio.' : 'Nenhum enigma liberado nesta campanha.'));
  }

  function exibirConteudoDesbloqueado(caixa, valor) {
    let dados;
    try { dados = JSON.parse(valor); } catch { dados = null; }
    if (!dados || !['celular-v1', 'celular-v2'].includes(dados.formato)) {
      const conteudo = elemento('p', valor);
      conteudo.className = 'telefone-conteudo';
      caixa.append(conteudo);
      return;
    }

    const tela = elemento('section');
    tela.className = 'telefone-desbloqueado';
    tela.append(elemento('div', 'CELULAR DESBLOQUEADO', 'telefone-status-bar'));
    if (dados.nota) tela.append(elemento('p', dados.nota, 'telefone-nota'));
    const app = elemento('section');
    app.className = 'telefone-chat-app';
    const appCabecalho = elemento('header');
    appCabecalho.className = 'telefone-chat-app-heading';
    appCabecalho.append(elemento('span', '◉', 'telefone-chat-app-icon'), elemento('div', 'Mensagens', 'telefone-chat-app-title'), elemento('small', 'CONVERSAS', 'telefone-chat-app-label'));
    app.append(appCabecalho);
    const conversas = elemento('div');
    conversas.className = 'telefone-conversas';
    let contatos = dados.contatos || [];
    if (dados.formato === 'celular-v1') {
      const mensagensAntigas = dados.mensagens || [];
      const porNome = new Map(contatos.map(contato => [String(contato.nome || 'Contato').toLocaleLowerCase('pt-BR'), {...contato, mensagens:[...(contato.mensagens || [])]}]));
      for (const antiga of mensagensAntigas) {
        const nomeAntigo = antiga.remetente || 'Contato';
        const chave = nomeAntigo.toLocaleLowerCase('pt-BR');
        if (!porNome.has(chave)) porNome.set(chave, {nome:nomeAntigo, mensagens:[]});
        porNome.get(chave).mensagens.push({direcao:'recebida', texto:antiga.texto || ''});
      }
      contatos = [...porNome.values()];
    }
    for (const contato of contatos) {
      const conversa = elemento('article');
      conversa.className = 'telefone-chat-thread';
      const cabecalho = elemento('header');
      cabecalho.className = 'telefone-chat-contact';
      const nome = contato.nome || 'Contato';
      const avatar = elemento('span', nome.trim().slice(0,1).toLocaleUpperCase('pt-BR'), 'telefone-chat-avatar');
      const identidade = elemento('div');
      identidade.className = 'telefone-chat-identity';
      identidade.append(elemento('strong', nome), elemento('small', contato.detalhe || 'conversa'));
      cabecalho.append(avatar, identidade);
      conversa.append(cabecalho);
      const historico = elemento('div');
      historico.className = 'telefone-chat-history';
      for (const mensagem of contato.mensagens || []) {
        if (!mensagem.texto) continue;
        const balao = elemento('article');
        balao.className = `telefone-chat-bubble ${mensagem.direcao === 'enviada' ? 'is-sent' : 'is-received'}`;
        balao.append(elemento('small', mensagem.direcao === 'enviada' ? 'Você' : nome), elemento('p', mensagem.texto));
        historico.append(balao);
      }
      if (!historico.children.length) historico.append(elemento('p', 'Nenhuma mensagem nesta conversa.', 'telefone-chat-empty'));
      conversa.append(historico);
      conversas.append(conversa);
    }
    if (!conversas.children.length) conversas.append(elemento('p', 'Nenhum contato ou mensagem encontrado.', 'telefone-chat-empty'));
    app.append(conversas);
    tela.append(app);
    caixa.append(tela);
  }

  function lerContatosForm() {
    return [...editorContatos.querySelectorAll('[data-contact-row]')].map(linha => ({
      nome: linha.querySelector('[data-contact-name]').value.trim(),
      detalhe: linha.querySelector('[data-contact-detail]').value.trim(),
      mensagens: [...linha.querySelectorAll('[data-contact-message]')].map(mensagem => ({
        direcao: mensagem.querySelector('[data-message-direction]').value,
        texto: mensagem.querySelector('[data-message-text]').value.trim()
      })).filter(mensagem => mensagem.texto)
    })).filter(contato => contato.nome || contato.detalhe || contato.mensagens.length);
  }

  async function lerRegistroEnigma(id, codigo) {
    const { data, error } = await banco.from('campaign_records').select('data,liberado')
      .eq('campaign_id', codigo).eq('id', id).single();
    if (error) throw error;
    return data;
  }
  function editarDicas(item, codigo) {
    const sessao = contexto();
    if (sessao.papel !== 'mestre' || sessao.previa || sessao.codigo !== codigo) return;
    const segredoId = item.id.replace('phone-device-', 'phone-secret-');
    const segredo = registros.find(registro => registro.id === segredoId);
    const dialog = elemento('dialog');
    dialog.className = 'workspace-dialog';
    const form = elemento('form');
    form.append(elemento('h3', 'Dicas graduais'));
    const campos = ['Dica leve', 'Dica direta'].map((titulo, indice) => {
      const label = elemento('label', titulo);
      const campo = elemento('textarea');
      campo.rows = 3; campo.maxLength = 1000; campo.value = segredo?.dicas?.[indice] || '';
      label.append(campo); form.append(label);
      return campo;
    });
    const retorno = elemento('p'); retorno.setAttribute('role','status');
    const salvar = elemento('button','Salvar dicas'); salvar.type = 'submit';
    const cancelar = elemento('button','Cancelar'); cancelar.type = 'button'; cancelar.onclick = () => dialog.close();
    form.append(retorno,salvar,cancelar);
    form.onsubmit = async evento => {
      evento.preventDefault(); salvar.disabled = true;
      try {
        if (contexto().codigo !== codigo || contexto().uid !== sessao.uid) throw Error();
        const linha = await lerRegistroEnigma(segredoId,codigo);
        const data = { ...linha.data, dicas: campos.map(campo => campo.value.trim()) };
        const { error } = await banco.from('campaign_records').update({data})
          .eq('campaign_id',codigo).eq('id',segredoId).eq('data',JSON.stringify(linha.data)).select('id').single();
        if (error) throw error;
        if (contexto().codigo !== codigo || contexto().uid !== sessao.uid) return;
        registros = registros.map(registro => registro.id === segredoId ? {...data,id:segredoId,liberado:false} : registro);
        dialog.close(); renderizar();
      } catch { retorno.textContent = 'Não foi possível salvar. Confira a conexão e tente novamente.'; }
      finally { salvar.disabled = false; }
    };
    dialog.append(form); document.body.append(dialog);
    dialog.addEventListener('close',() => dialog.remove()); dialog.showModal();
  }
  async function publicarDica(item, codigo, nivel, botao) {
    const sessao = contexto();
    if (botao.disabled || sessao.papel !== 'mestre' || sessao.previa || sessao.codigo !== codigo) return;
    botao.disabled = true;
    try {
      const [publico, segredo] = await Promise.all([
        lerRegistroEnigma(item.id,codigo), lerRegistroEnigma(item.id.replace('phone-device-','phone-secret-'),codigo)
      ]);
      if (!publico.liberado || !segredo.data.dicas?.[nivel - 1] || (nivel === 2 && !publico.data.dicasLiberadas?.length)) throw Error();
      const data = { ...publico.data, dicasLiberadas: segredo.data.dicas.slice(0,nivel) };
      if (contexto().codigo !== codigo || contexto().uid !== sessao.uid) return;
      const { error } = await banco.from('campaign_records').update({data})
        .eq('campaign_id',codigo).eq('id',item.id).eq('data',JSON.stringify(publico.data)).select('id').single();
      if (error) throw error;
      if (contexto().codigo !== codigo || contexto().uid !== sessao.uid) return;
      registros = registros.map(registro => registro.id === item.id ? {...data,id:item.id,liberado:true} : registro);
      status.textContent = 'Dica liberada para a equipe.'; renderizar();
    } catch { status.textContent = 'Não foi possível liberar a dica. Atualize o enigma e tente novamente.'; }
    finally { if (botao.isConnected) botao.disabled = false; }
  }

  async function alterarVisibilidadeEnigma(item, codigo, botao) {
    const sessao = contexto();
    if (botao.disabled || sessao.codigo !== codigo || sessao.papel !== 'mestre' || sessao.previa) return;
    botao.disabled = true;
    const mesmaSessao = () => contexto().codigo === codigo && contexto().uid === sessao.uid;
    try {
      const { data, error } = await banco.from('campaign_records').update({ liberado: !item.liberado })
        .eq('campaign_id', codigo).eq('id', item.id).eq('liberado', item.liberado)
        .select('id,data,liberado').single();
      if (error) throw error;
      if (!mesmaSessao()) return;
      registros = registros.map(registro => registro.id === item.id
        ? { ...data.data, id: data.id, liberado: data.liberado }
        : registro);
      status.textContent = data.liberado ? 'Enigma liberado para a mesa.' : 'Enigma oculto dos jogadores.';
      renderizar();
      window.dispatchEvent(new Event('puzzle-discovery-change'));
    } catch {
      if (mesmaSessao()) status.textContent = 'Não foi possível mudar a visibilidade. Tente novamente.';
    } finally {
      if (botao.isConnected) botao.disabled = false;
    }
  }

  async function reiniciarEnigma(item, codigo, botao) {
    const { id, tipo } = item;
    const sessao = contexto();
    if (botao.disabled || sessao.codigo !== codigo || sessao.papel !== 'mestre' || sessao.previa) return;
    botao.disabled = true;
    const mesmaSessao = () => contexto().codigo === codigo && contexto().uid === sessao.uid;
    try {
      const registro = () => banco.from('campaign_records');
      const { data: linha, error: erroLeitura } = await registro().select('data')
        .eq('campaign_id', codigo).eq('id', id).eq('liberado', item.liberado).single();
      if (erroLeitura || linha?.data?.tipo !== tipo) throw erroLeitura || new Error('Enigma indisponível.');
      if (!mesmaSessao()) return;
      const dadosBloqueados = { ...linha.data };
      delete dadosBloqueados.conteudo;
      delete dadosBloqueados.dicasLiberadas;
      const { data: atualizado, error } = await registro().update({ data: dadosBloqueados })
        .eq('campaign_id', codigo).eq('id', id).eq('liberado', item.liberado)
        .eq('data', JSON.stringify(linha.data)).select('data').single();
      if (error) throw error;
      if (!mesmaSessao()) return;
      registros = registros.map(item => item.id === id
        ? { ...atualizado.data, id, liberado: item.liberado }
        : item);
      status.textContent = 'Enigma reiniciado.';
      renderizar();
      window.dispatchEvent(new Event('puzzle-discovery-change'));
    } catch {
      if (mesmaSessao()) status.textContent = 'Não foi possível reiniciar o enigma. Tente novamente.';
    } finally {
      if (botao.isConnected) botao.disabled = false;
    }
  }

  async function removerEnigma(item, codigo, botao, retorno) {
    const atual = contexto();
    if (botao.disabled || atual.codigo !== codigo || atual.papel !== 'mestre' || atual.previa) return;

    botao.disabled = true;
    retorno.textContent = 'Removendo enigma…';
    const segredo = item.id.replace('phone-device-', 'phone-secret-');
    try {
      const { data, error } = await banco.from('campaign_records').delete()
        .eq('campaign_id', codigo).in('id', [item.id, segredo]).select('id');
      if (error) throw error;
      if (contexto().codigo !== codigo || contexto().uid !== atual.uid) return;
      if (!data.some(linha => linha.id === item.id)) {
        retorno.textContent = 'A campanha não confirmou a remoção. Reabra a lista de enigmas e tente novamente.';
        return;
      }
      registros = registros.filter(registro => registro.id !== item.id && registro.id !== segredo);
      status.textContent = 'Enigma removido da campanha.';
      renderizar();
      window.dispatchEvent(new Event('puzzle-discovery-change'));
    } catch (erro) {
      console.error('Não foi possível remover o enigma.', erro);
      if (contexto().codigo === codigo && contexto().uid === atual.uid) {
        retorno.textContent = 'Não foi possível remover o enigma. Tente novamente.';
      }
    } finally {
      botao.disabled = false;
    }
  }

  function criarTeclado(item, codigo) {
    const form = elemento('form');
    const campo = elemento('input');
    campo.type = 'password';
    campo.inputMode = 'numeric';
    campo.pattern = '[0-9]{4,8}';
    campo.maxLength = 8;
    campo.required = true;
    campo.autocomplete = 'off';
    campo.setAttribute('aria-label', 'Código do enigma');
    const teclas = elemento('div');
    teclas.className = 'telefone-teclas';
    for (const digito of '1234567890') {
      const tecla = elemento('button', digito);
      tecla.type = 'button';
      tecla.onclick = () => { if (campo.value.length < 8) campo.value += digito; };
      teclas.append(tecla);
    }
    const apagar = elemento('button', 'Apagar');
    apagar.type = 'button';
    apagar.onclick = () => { campo.value = campo.value.slice(0, -1); };
    const enviar = elemento('button', 'Desbloquear');
    enviar.type = 'submit';
    const retorno = elemento('p');
    retorno.setAttribute('role', 'status');
    form.append(campo, teclas, apagar, enviar, retorno);
    form.onsubmit = async evento => {
      evento.preventDefault();
      if (enviar.disabled) return;
      enviar.disabled = true;
      try {
        const { data, error } = await banco.rpc('unlock_campaign_phone', {
          p_campaign: codigo, p_phone: item.id, p_pin: campo.value
        });
        campo.value = '';
        if (error) throw error;
        if (!data) retorno.textContent = 'Código incorreto ou enigma indisponível.';
        else if (contexto().codigo === codigo) {
          const atual = registros.find(registro => registro.id === item.id);
          if (atual) atual.conteudo = data;
          window.dispatchEvent(new Event('puzzle-discovery-change'));
          renderizar();
        }
      } catch {
        retorno.textContent = 'Não foi possível verificar o PIN. Tente novamente.';
      } finally {
        enviar.disabled = false;
      }
    };
    return form;
  }

  async function gravar(form, linhasBanco, mensagem, aoSalvar) {
    const { codigo } = contexto();
    const botao = form.querySelector('button[type=submit]');
    if (!codigo || botao.disabled) return;
    botao.disabled = true;
    try {
      const { error } = await banco.from('campaign_records').insert(linhasBanco);
      if (error) throw error;
      if (contexto().codigo !== codigo) return;
      for (const linha of linhasBanco.filter(item => item.liberado || contexto().papel === 'mestre')) {
        if (!registros.some(item => item.id === linha.id)) {
          registros.push({ ...linha.data, id: linha.id, liberado: linha.liberado === true });
        }
      }
      form.reset();
      if (form === formCelular) { reiniciarContatos(); reiniciarCarro(); }
      atualizarCamposTelefone();
      aoSalvar?.();
      status.textContent = mensagem;
      renderizar();
    } catch {
      if (contexto().codigo === codigo) status.textContent = 'Não foi possível salvar. Tente novamente.';
    } finally {
      botao.disabled = false;
    }
  }

  formCartao.onsubmit = evento => {
    evento.preventDefault();
    const { codigo, papel, uid } = contexto();
    if (papel !== 'jogador') return;
    const campos = new FormData(formCartao);
    const titulo = campos.get('titulo').trim();
    if (!titulo) {
      status.textContent = 'Escreva um título para o cartão.';
      return;
    }
    void gravar(formCartao, [{
      campaign_id: codigo, id: 'board-card-' + crypto.randomUUID(), liberado: true,
      data: { tipo: campos.get('tipo'), titulo, texto: campos.get('texto').trim(), autor: uid }
    }], 'Cartão adicionado ao quadro da mesa.', () => { adicionarCartao.open = false; });
  };

  formLigacao.onsubmit = evento => {
    evento.preventDefault();
    const { codigo, uid } = contexto();
    const campos = new FormData(formLigacao);
    const de = campos.get('de');
    const para = campos.get('para');
    const motivo = campos.get('motivo').trim();
    if (de === para || !motivo) {
      status.textContent = 'Escolha dois cartões diferentes e escreva a hipótese.';
      return;
    }
    void gravar(formLigacao, [{
      campaign_id: codigo, id: 'board-link-' + crypto.randomUUID(), liberado: true,
      data: { de, para, motivo, autor: uid }
    }], 'Hipótese compartilhada com a mesa.');
  };

  formCelular.onsubmit = evento => {
    evento.preventDefault();
    const { codigo, papel } = contexto();
    if (papel !== 'mestre') return;
    const campos = new FormData(formCelular);
    const titulo = campos.get('titulo').trim();
    const tipo = campos.get('tipo');
    const carro = tipo === tipoCarro;
    const conteudoBase = campos.get(carro ? 'carroConteudo' : 'conteudo').trim();
    const dica = campos.get(carro ? 'carroDica' : 'dica').trim();
    if (carro && (sequenciaCarro.length !== 4 || !dica)) {
      status.textContent = 'Escolha quatro comandos e escreva a pista do recibo.';
      return;
    }
    const contatos = lerContatosForm();
    const conteudo = tipo === 'Celular' ? JSON.stringify({
      formato: 'celular-v2',
      nota: conteudoBase,
      contatos
    }) : conteudoBase;
    const temMensagens = contatos.some(contato => contato.mensagens.length);
    if (!titulo || (tipo === 'Celular' ? !conteudoBase && !temMensagens && !contatos.length : !conteudoBase)) {
      status.textContent = tipo === 'Celular'
        ? 'Preencha o nome e pelo menos uma informação, mensagem ou contato do celular.'
        : 'Preencha o nome e o conteúdo do enigma.';
      return;
    }
    const id = crypto.randomUUID();
    const liberarAgora = campos.has('liberarEnigma');
    void gravar(formCelular, [{
      campaign_id: codigo, id: 'phone-device-' + id, liberado: liberarAgora,
      data: { titulo, tipo, caso: campos.get('caso').trim(), dica }
    }, {
      campaign_id: codigo, id: 'phone-secret-' + id, liberado: false,
      data: { pin: carro ? sequenciaCarro : campos.get('pin'), conteudo, dicas: [campos.get('dicaLeve').trim(),campos.get('dicaDireta').trim()] }
    }], liberarAgora ? 'Enigma liberado para a mesa.' : 'Enigma salvo como oculto.', () => formCelular.closest('details').open = false);
  };

  function definirConexoes(mostrar) {
    painel.classList.toggle('quadro-mostra-conexoes', mostrar);
    conexoes.setAttribute('aria-pressed', String(mostrar));
    conexoes.textContent = mostrar ? 'Voltar às categorias' : 'Ver conexões';
    categoria.disabled = mostrar;
    requestAnimationFrame(desenharLinhas);
  }
  buscaEnigmas?.addEventListener('input', () => renderizar());
  categoria.onchange = () => {
    quadro.dataset.categoria = categoria.value;
    requestAnimationFrame(desenharLinhas);
  };
  conexoes.onclick = () => definirConexoes(conexoes.getAttribute('aria-pressed') !== 'true');
  return {
    renderizar,
    descobertas() {
      if (codigoAtual !== contexto().codigo) return [];
      return registros.filter(item => item.id.startsWith('phone-device-') && item.liberado && item.conteudo)
        .map(item => {
          let texto = item.conteudo;
          try {
            const telefone = JSON.parse(texto);
            if (telefone?.formato === 'celular-v1' || telefone?.formato === 'celular-v2') {
              texto = telefone.nota || 'Consulte as mensagens e os contatos no enigma resolvido.';
            }
          } catch { /* Descobertas em texto simples. */ }
          return { id: item.id, titulo: item.titulo, texto };
        });
    },
    atualizar(linhasBanco) {
      if (codigoAtual !== contexto().codigo) renderizar();
      registros = linhasBanco;
      renderizar();
    }
  };
}
