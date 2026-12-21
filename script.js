import { iniciarProgressao, valoresComPP } from './progressao.js?v=1';
import { iniciarFerramentasCombate, calcularAcerto, calcularDano } from './player-combat-tools.js?v=7';
let ferramentasCombate;

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm';

const supabase = createClient(
  'https://edlupeziirkyrmttmdyz.supabase.co',
  'sb_publishable_FpZCuYnRwzSZRqhxJNpq0g_IqQg2Lk_',
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    realtime: { params: { eventsPerSecond: 10 } }
  }
);
const auth = { currentUser: null };

function normalizarUsuarioSupabase(usuario) {
  if (!usuario) return null;
  return {
    ...usuario,
    uid: usuario.id,
    displayName: usuario.user_metadata?.display_name || usuario.user_metadata?.full_name || ''
  };
}

let sequenciaEventosAuth = 0;
function onAuthStateChanged(_auth, callback) {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((evento, sessao) => {
    const usuario = normalizarUsuarioSupabase(sessao?.user);
    auth.currentUser = usuario;

    // Atualizações silenciosas de token não são uma nova entrada/saída.
    if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'PASSWORD_RECOVERY'].includes(evento)) {
      return;
    }

    // Aguarda a biblioteca terminar o evento antes de consultar a campanha.
    // Descarta callbacks antigos para uma sessão anterior não sobrescrever
    // uma entrada que acabou de ser concluída.
    const sequencia = ++sequenciaEventosAuth;
    window.setTimeout(() => {
      if (sequencia === sequenciaEventosAuth) callback(usuario, evento);
    }, 0);
  });
  return () => subscription.unsubscribe();
}

const $ = id => document.getElementById(id);
const chaveConvitePendente = 'arquivo-cinza-convite-pendente';
const conviteDaUrl = new URLSearchParams(window.location.search).get('convite');
if (conviteDaUrl && /^[a-f0-9]{16}$/i.test(conviteDaUrl)) {
  localStorage.setItem(chaveConvitePendente, conviteDaUrl.toLowerCase());
}
let personagemAberto = null;
let personagemEditandoId = null;
let resultadosIniciativa = null;
let campanhaCompartilhada = {
  codigo: '',
  papel: '',
  fichas: [],
  pararEscuta: null
};

// O legado preserva fichas antigas de investigação, sem converter CAR/PEC para PRE/VIG automaticamente.
const periciasRPGLegado = [
  ['Acrobacia', 'AGL'],
  ['Adestramento', 'CAR'],
  ['Artes', 'CAR'],
  ['Atletismo', 'FOR'],
  ['Atualidades', 'INT'],
  ['Ciências', 'INT'],
  ['Crime', 'AGL'],
  ['Diplomacia', 'CAR'],
  ['Enganação', 'CAR'],
  ['Fortitude', 'FOR'],
  ['Furtividade', 'AGL'],
  ['Iniciativa', 'AGL'],
  ['Intimidação', 'CAR'],
  ['Intuição', 'PEC'],
  ['Investigação', 'PEC'],
  ['Luta', 'FOR'],
  ['Medicina', 'INT'],
  ['Ocultismo', 'INT'],
  ['Percepção', 'PEC'],
  ['Pilotagem', 'AGL'],
  ['Pontaria', 'AGL'],
  ['Persuasão', 'CAR'],
  ['Profissão', 'INT'],
  ['Reflexos', 'AGL'],
  ['Religião', 'INT'],
  ['Sobrevivência', 'PEC'],
  ['Tática', 'INT'],
  ['Tecnologia', 'INT'],
  ['Vontade', 'CAR']
];
const atributosInfoLegado = [
  ['agl', 'AGILIDADE', 'AGL'],
  ['for', 'FORÇA', 'FOR'],
  ['int', 'INTELIGÊNCIA', 'INT'],
  ['car', 'CARISMA', 'CAR'],
  ['pec', 'PERCEPÇÃO', 'PEC']
];

const periciasRPG = [
  ['Acrobacia', 'AGL'], ['Adestramento', 'PRE'], ['Artes', 'PRE'],
  ['Atletismo', 'FOR'], ['Atualidades', 'INT'], ['Ciências', 'INT'],
  ['Crime', 'AGL'], ['Diplomacia', 'PRE'], ['Enganação', 'PRE'],
  ['Fortitude', 'VIG'], ['Furtividade', 'AGL'], ['Iniciativa', 'AGL'],
  ['Intimidação', 'PRE'], ['Intuição', 'PRE'], ['Investigação', 'INT'],
  ['Luta', 'FOR'], ['Medicina', 'INT'], ['Ocultismo', 'INT'],
  ['Percepção', 'PRE'], ['Pilotagem', 'AGL'], ['Pontaria', 'AGL'],
  ['Profissão', 'INT'], ['Reflexos', 'AGL'], ['Religião', 'PRE'],
  ['Sobrevivência', 'INT'], ['Tática', 'INT'], ['Tecnologia', 'INT'], ['Vontade', 'PRE']
];
const progressao = iniciarProgressao({
  supabase,
  campanha: () => campanhaCompartilhada,
  fichaAtual: () => personagemAberto,
  catalogo: ficha => fichaUsaRegrasAntigas(ficha)
    ? {atributos:atributosInfoLegado, pericias:periciasRPGLegado}
    : {atributos:atributosInfo, pericias:periciasRPG},
  atualizarFicha: async (codigo, fichaId) => {
    const { data: linha, error } = await supabase.from('campaign_characters')
      .select('id,data,tipo,owner_uid').eq('campaign_id', codigo).eq('id', fichaId).single();
    if (error) throw error;
    if (campanhaCompartilhada.codigo !== codigo) return;
    campanhaCompartilhada.fichas = campanhaCompartilhada.fichas.map(ficha => ficha.id === fichaId
      ? {...linha.data, id:linha.id, tipo:linha.tipo, ...(linha.owner_uid ? {ownerUid:linha.owner_uid} : {})}
      : ficha);
    guardarCacheFichas(codigo, campanhaCompartilhada.fichas);
    mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);
    if (personagemAberto === fichaId && !$('tela-ficha').hidden) abrirFicha(fichaId);
  }
});

// Vigor mantém a chave vig e os valores já salvos; interações sociais usam Presença.
const atributosInfo = [
  ['agl', 'AGILIDADE', 'AGL'],
  ['for', 'FORÇA', 'FOR'],
  ['int', 'INTELECTO', 'INT'],
  ['pre', 'PRESENÇA', 'PRE'],
  ['vig', 'VIGOR', 'VIG']
];

const REGRAS_CLASSE = {
  combatente: { pv:20, pe:2, san:12, pvNivel:4, peNivel:2, sanNivel:3, periciasInt:1, periciasBase:3 },
  especialista: { pv:16, pe:3, san:16, pvNivel:3, peNivel:3, sanNivel:4, periciasInt:1, periciasBase:7 },
  ocultista: { pv:12, pe:4, san:20, pvNivel:2, peNivel:4, sanNivel:5, periciasInt:1, periciasBase:5 }
};

function fichaUsaRegrasAntigas(ficha) {
  return !!ficha && (ficha.regras === 'legado' || (!ficha.regras && !('pre' in (ficha.atributos || {}))));
}
function nexFormulario() {
  return $('personagem-classe-base').value === 'sobrevivente'
    ? 0
    : Number($('personagem-nex').value || 5);
}
function aumentosAtributosDisponiveis() {
  const classe = $('personagem-classe-base').value;
  if (classe === 'sobrevivente') return Number($('personagem-estagio').value || 1) >= 3 ? 1 : 0;
  const nex = nexFormulario();
  return [20, 50, 80, 95].filter(marco => nex >= marco).length;
}
function maximoAtributoPersonagem() {
  return $('personagem-classe-base').value === 'sobrevivente'
    ? 3 : Math.min(5, 3 + aumentosAtributosDisponiveis());
}

function nexFicha(ficha) {
  return fichaUsaRegrasAntigas(ficha) ? nexAtualDaMesa() : Number(ficha?.nex ?? 5);
}
function calcularValoresLivro(classe, atributos, nex, estagio) {
  const agl = Number(atributos.agl) || 0;
  const pre = Number(atributos.pre) || 0;
  const vig = Number(atributos.vig) || 0;
  if (classe === 'sobrevivente') {
    const evolucoes = Math.max(0, Math.min(4, Number(estagio || 1) - 1));
    return { pv:8+vig+2*evolucoes, pe:2+pre+evolucoes, san:8+2*evolucoes, defesa:10+agl };
  }
  const base = REGRAS_CLASSE[classe] || REGRAS_CLASSE.especialista;
  const passos = Number(nex) === 99 ? 19 : Math.max(0, Math.floor((Number(nex || 5)-5)/5));
  return {
    pv:base.pv+vig+passos*(base.pvNivel+vig),
    pe:base.pe+pre+passos*(base.peNivel+pre),
    san:base.san+passos*base.sanNivel,
    defesa:10+agl
  };
}
function limitePericiasClasse(classe, int) {
  if (classe === 'sobrevivente') return 1 + Math.max(0, Number(int) || 0);
  const base = REGRAS_CLASSE[classe] || REGRAS_CLASSE.especialista;
  return base.periciasBase + Math.max(0, Number(int) || 0);
}
function limitePericiasDisponiveis(classe, int, origem) {
  // Uma origem do livro fornece duas perícias treinadas; os nomes exatos
  // devem ser conferidos com a origem escolhida pelo mestre.
  return limitePericiasClasse(classe, int) + (String(origem || '').trim() ? 2 : 0);
}
function limitesGrausTreinamento(nex, int, classeBase = 'combatente') {
  if (classeBase === 'sobrevivente') return { veteranas:0, experts:0 };
  const porMarco = (classeBase === 'especialista' ? 5 : classeBase === 'ocultista' ? 3 : 2) + Math.max(0, Number(int) || 0);
  return {
    veteranas: Number(nex) >= 70 ? 2 * porMarco : Number(nex) >= 35 ? porMarco : 0,
    experts: Number(nex) >= 70 ? porMarco : 0
  };
}


/* ==========================================
   NAVEGAÇÃO
========================================== */

function mostrarTela(nome) {
  ['home-screen', 'login-screen', 'app'].forEach(id => {
    $(id).hidden = true;
  });

  const telas = {
    inicio: 'home-screen',
    login: 'login-screen',
    app: 'app'
  };

  $(telas[nome]).hidden = false;
  window.scrollTo(0, 0);
}

function mostrarFormulario(nome) {
  ['login-form', 'register-form', 'recovery-form', 'update-password-form'].forEach(id => {
    $(id).hidden = true;
  });

  const formularios = {
    login: 'login-form',
    cadastro: 'register-form',
    recuperar: 'recovery-form',
    novaSenha: 'update-password-form'
  };

  const titulos = {
    login: 'ACESSO RESTRITO',
    cadastro: 'CRIAR CONTA',
    recuperar: 'RECUPERAR SENHA',
    novaSenha: 'DEFINIR NOVA SENHA'
  };

  $(formularios[nome]).hidden = false;
  $('auth-title').textContent = titulos[nome];
  $('auth-message').textContent = '';
}

function erroAuth(e) {
  const erros = {
    email_exists: 'Este e-mail já tem uma conta no Supabase.',
    user_already_exists: 'Este e-mail já tem uma conta no Supabase.',
    invalid_email: 'E-mail inválido.',
    email_address_invalid: 'E-mail inválido.',
    weak_password: 'A senha precisa ter pelo menos 6 caracteres.',
    invalid_credentials: 'E-mail ou senha incorretos.',
    email_not_confirmed: 'Confirme o e-mail antes de entrar.',
    over_email_send_rate_limit: 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    fetch_error: 'Verifique sua conexão com a internet.'
  };

  return erros[e.code] || e.message || 'Não foi possível concluir a operação.';
}

$('enter-button').onclick = () => {
  mostrarFormulario('login');
  mostrarTela('login');
};

$('show-register').onclick = () => mostrarFormulario('cadastro');
$('show-recovery').onclick = () => mostrarFormulario('recuperar');

document.querySelectorAll('.back-login').forEach(botao => {
  botao.onclick = () => mostrarFormulario('login');
});

document.querySelector('.mostrar-senha').onclick = () => {
  const campo = $('login-password');
  campo.type = campo.type === 'password' ? 'text' : 'password';
};

/* ==========================================
   AUTENTICAÇÃO
========================================== */

$('register-form').onsubmit = async e => {
  e.preventDefault();

  try {
    const { data, error } = await supabase.auth.signUp({
      email: $('register-email').value.trim(),
      password: $('register-password').value,
      options: {
        data: { display_name: $('register-name').value.trim() },
        emailRedirectTo: window.location.origin
      }
    });
    if (error) throw error;
    if (!data.session) {
      $('auth-message').textContent = 'Conta criada. Confirme o e-mail enviado para entrar no Código Sombrio.';
      return;
    }
    $('welcome-message').textContent =
      `Bem-vindo, ${data.user?.user_metadata?.display_name || 'Investigador'}.`;
  } catch (erro) {
    $('auth-message').textContent = erroAuth(erro);
  }
};

$('login-form').onsubmit = async e => {
  e.preventDefault();
  $('auth-message').textContent = 'Verificando acesso...';

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: $('login-email').value.trim(),
      password: $('login-password').value
    });
    if (error) throw error;

    // Não depende exclusivamente do evento assíncrono do listener:
    // uma autenticação confirmada já abre a área interna.
    if (data?.session?.user) {
      const usuario = normalizarUsuarioSupabase(data.session.user);
      auth.currentUser = usuario;
      mostrarTela('app');
      $('welcome-message').textContent =
        `Bem-vindo, ${usuario.displayName || 'Investigador'}. Carregando seus dados da investigação...`;
      $('auth-message').textContent = '';
    } else {
      $('auth-message').textContent =
        'A sessão não foi criada. Confira se o e-mail foi confirmado e tente novamente.';
    }
  } catch (erro) {
    $('auth-message').textContent = erroAuth(erro);
  }
};

$('recovery-form').onsubmit = async e => {
  e.preventDefault();

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(
      $('recovery-email').value.trim(),
      { redirectTo: window.location.origin }
    );
    if (error) throw error;

    $('auth-message').textContent =
      'Se o e-mail estiver cadastrado, você receberá instruções.';
  } catch (erro) {
    $('auth-message').textContent = erroAuth(erro);
  }
};

let aguardandoNovaSenha = false;
$('update-password-form').onsubmit = async e => {
  e.preventDefault();
  try {
    const { error } = await supabase.auth.updateUser({
      password: $('update-password-value').value
    });
    if (error) throw error;
    aguardandoNovaSenha = false;
    $('update-password-form').reset();
    mostrarTela('app');
    alert('Senha atualizada. Você já está conectado ao Código Sombrio.');
  } catch (erro) {
    $('auth-message').textContent = erroAuth(erro);
  }
};

/* ==========================================
   TELAS INTERNAS
========================================== */

function abrirTela(id) {
  $('painel-principal').hidden = true;

  document.querySelectorAll('.app-pagina').forEach(tela => {
    tela.hidden = true;
  });

  $(id).hidden = false;
  if (id === 'tela-personagens') {
    mostrarAreaPersonagens('criar');
    atualizarLimitesTreinamento();
  }
  if (id === 'tela-mestre') {
    atualizarPainelMestre();
  }
  window.scrollTo(0, 0);
}

function abrirMesaSessao(sessaoId) {
  const sessoes = carregar('sessoes');
  const sessao = sessoes.find(item => item.id === (sessaoId || $('sessao-atual-seletor').value));
  abrirTela('tela-sessao');
  renderizarSeletorSessao();
  $('sessao-atual-seletor').value = sessao?.id || '';
  $('titulo-mesa-sessao').textContent = sessao?.titulo || 'MESA DE INVESTIGAÇÃO';
  $('detalhes-mesa-sessao').textContent = sessao
    ? [sessao.codigo, sessao.casoTitulo, sessao.data].filter(Boolean).join(' · ')
    : 'Mesa livre · fichas, NPCs, pistas, anotações e dados em um só lugar.';
}


$('voltar-area-mestre').onclick = () => abrirTela('tela-mestre');

function voltarPainel() {
  renderizarPersonagemCentral();
  void listarCampanhasDaConta();
  $('painel-principal').hidden = false;

  document.querySelectorAll('.app-pagina').forEach(tela => {
    tela.hidden = true;
  });

  window.scrollTo(0, 0);
}

function mostrarAreaPersonagens(area) {
  const criando = area === 'criar';
  $('painel-criacao-personagem').hidden = !criando;
  $('painel-fichas-personagem').hidden = criando;
  $('aba-criar-personagem').classList.toggle('active', criando);
  $('aba-fichas-personagem').classList.toggle('active', !criando);
  $('aba-criar-personagem').setAttribute('aria-selected', String(criando));
  $('aba-fichas-personagem').setAttribute('aria-selected', String(!criando));
}

$('aba-criar-personagem').onclick = () => mostrarAreaPersonagens('criar');
$('aba-fichas-personagem').onclick = () => {
  mostrarRegistros('personagens', 'lista-personagens');
  mostrarAreaPersonagens('fichas');
};

document.querySelectorAll('[data-tela]').forEach(botao => {
  botao.onclick = () => {
    abrirTela(botao.dataset.tela);
    if (botao.dataset.tela === 'tela-personagens') {
      mostrarAreaPersonagens('criar');
    }
    document.querySelectorAll('#tela-mestre .master-nav-link').forEach(link => {
      link.classList.toggle('active', link === botao);
    });
  };
});

document.querySelectorAll('[data-master-action]').forEach(botao => {
  botao.onclick = () => {
    const acao = botao.dataset.masterAction;
    const destinos = {
      cases: 'tela-casos',
      notes: 'tela-anotacoes',
      dice: 'tela-dados',
      pj: 'tela-personagens',
      npc: 'tela-personagens'
    };

    abrirTela(destinos[acao]);
    if (acao === 'pj' || acao === 'npc') {
      mostrarAreaPersonagens('criar');
      $('personagem-tipo').value = acao === 'npc' ? 'npc' : 'pj';
      $('form-personagem').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (acao === 'cases') {
      $('case-editor').open = true;
      $('caso-titulo').focus({ preventScroll: true });
    } else if (acao === 'notes') {
      $('anotacao-texto').focus({ preventScroll: true });
    }
  };
});

document.querySelectorAll('[data-master-section]').forEach(botao => {
  botao.onclick = () => {
    const secao = $(botao.dataset.masterSection);
    if (secao) { secao.open = true; secao.scrollIntoView({behavior:'smooth',block:'start'}); }
  };
});
$('concluir-sessao-atual').onclick = () => {
  const selecionada = $('sessao-atual-seletor').value;
  const sessoes = carregar('sessoes');
  const sessao = sessoes.find(item => item.id === selecionada);
  if (!sessao) { $('sessao-atual-status').textContent = 'Selecione uma sessão.'; return; }
  if (!confirm('Concluir esta sessão?')) return;
  sessao.status = 'concluida';
  if (salvar('sessoes', sessoes)) {
    atualizarPainelMestre();
    $('sessao-atual-seletor').value = selecionada;
    $('sessao-atual-status').textContent = 'Sessão concluída.';
  }
};

function atualizarNex(valor) {
  const nex = Math.max(0, Math.min(100, Math.round(valor / 5) * 5));
  $('nex-valor').value = `${nex}%`;
  $('nex-ajuste').value = String(nex);
  atualizarLimitesTreinamento();

  try {
    localStorage.setItem(chave('nex'), String(nex));
    $('sessao-atual-status').textContent = '';
  } catch (erro) {
    console.error('Não foi possível salvar o NEX da mesa.', erro);
    $('sessao-atual-status').textContent =
      'Não foi possível salvar o NEX neste navegador.';
  }
}

$('nex-ajuste').oninput = () => {
  atualizarNex(Number($('nex-ajuste').value));
};

$('nex-diminuir').onclick = () => {
  atualizarNex(Number.parseInt($('nex-valor').value, 10) - 5);
};

$('nex-aumentar').onclick = () => {
  atualizarNex(Number.parseInt($('nex-valor').value, 10) + 5);
};

$('sessao-atual-seletor').onchange = () => {
  $('sessao-atual-status').textContent = '';
  renderizarSeletorSessao();
};

$('rolar-iniciativa').onclick = () => {
  const personagens = fichasDaMesa();
  if (!personagens.length) return;

  somDadosRPG(personagens.length);
  resultadosIniciativa = personagens.map(personagem => {
    const agilidade = Math.max(0, Math.floor(Number(personagem.atributos?.agl) || 0));
    const quantidade = agilidade === 0 ? 2 : Math.min(agilidade, 10);
    const dados = Array.from({length:quantidade}, () => rolarDado(20));
    const escolhido = agilidade === 0 ? Math.min(...dados) : Math.max(...dados);
    const bonusBruto = Number(personagem.pericias?.Iniciativa ?? 0);
    const bonus = Number.isFinite(bonusBruto) ? bonusBruto : 0;
    return {
      id: personagem.id,
      nome: personagem.titulo || 'Personagem sem nome',
      dado: escolhido,
      dados,
      atributo: agilidade,
      bonus,
      total: escolhido + bonus
    };
  }).sort((a, b) =>
    b.total - a.total ||
    b.dado - a.dado ||
    a.nome.localeCompare(b.nome, 'pt-BR')
  );

  renderizarOrdemIniciativa();
};

$('iniciar-sessao-atual').onclick = () => {
  const sessaoId = $('sessao-atual-seletor').value;
  const sessoes = carregar('sessoes');
  const sessao = sessoes.find(item => item.id === sessaoId);

  if (!sessao) {
    $('sessao-atual-status').textContent =
      'Mesa livre iniciada. Boa investigação!';
    abrirMesaSessao();
    return;
  }

  sessao.status = 'andamento';
  if (salvar('sessoes', sessoes)) {
    atualizarPainelMestre();
    $('sessao-atual-seletor').value = sessaoId;
    $('sessao-atual-status').textContent = `Sessão iniciada: ${sessao.titulo}.`;
    abrirMesaSessao(sessaoId);
  }
};

$('form-anotacao-mestre').onsubmit = e => {
  e.preventDefault();
  const texto = $('anotacao-mestre-texto').value.trim();
  if (!texto) return;

  const anotacoes = carregar('anotacoes');
  anotacoes.push({
    id: id(),
    titulo: 'Anotação · ' + new Date().toLocaleString('pt-BR'),
    descricao: texto
  });

  if (salvar('anotacoes', anotacoes)) {
    $('form-anotacao-mestre').reset();
    mostrarRegistros('anotacoes', 'lista-anotacoes');
    atualizarPainelMestre();
  }
};

document.querySelectorAll('.voltar-painel').forEach(botao => {
  botao.onclick = voltarPainel;
});

$('voltar-personagens').onclick = () => {
  const destino = $(telaAnteriorFicha) ? telaAnteriorFicha : 'tela-personagens';
  abrirTela(destino);
  if (destino === 'tela-personagens') {
    mostrarRegistros('personagens', 'lista-personagens');
    mostrarAreaPersonagens('fichas');
  }
};

/* ==========================================
   ARMAZENAMENTO
========================================== */

function chave(tipo) {
  if (!auth.currentUser) {
    throw Error('Entre na conta.');
  }

  return `arquivo-cinza-${auth.currentUser.uid}-${tipo}`;
}

function migrarDadosLocaisFirebase(usuario) {
  if (!usuario?.email) return;
  const novoPrefixo = `arquivo-cinza-${usuario.uid}-`;
  const marcador = novoPrefixo + 'migracao-local-firebase-concluida';
  if (localStorage.getItem(marcador)) return;

  let usuarioLegado = null;
  for (const chaveAuth of Object.keys(localStorage).filter(chave => chave.startsWith('firebase:authUser:'))) {
    try {
      const salvo = JSON.parse(localStorage.getItem(chaveAuth) || 'null');
      if (salvo?.uid && String(salvo.email || '').toLowerCase() === usuario.email.toLowerCase()) {
        usuarioLegado = salvo;
        break;
      }
    } catch {}
  }
  if (!usuarioLegado) return;

  const prefixoLegado = `arquivo-cinza-${usuarioLegado.uid}-`;
  for (const chaveAntiga of Object.keys(localStorage).filter(chave => chave.startsWith(prefixoLegado))) {
    const nome = chaveAntiga.slice(prefixoLegado.length);
    if (nome === 'campanha-compartilhada' || nome.startsWith('fichas-campanha-')) continue;
    const chaveNova = novoPrefixo + nome;
    if (localStorage.getItem(chaveNova) === null) {
      localStorage.setItem(chaveNova, localStorage.getItem(chaveAntiga));
    }
  }
  localStorage.setItem(marcador, 'true');
}

function lerListaSalva(chaveDados) {
  const texto = localStorage.getItem(chaveDados);
  if (texto === null) return null;
  const dados = JSON.parse(texto);
  if (!Array.isArray(dados)) throw Error('Formato de armazenamento inválido');
  return dados;
}

function carregar(tipo) {
  try {
    const principal = lerListaSalva(chave(tipo));
    if (principal !== null) return principal;
    return tipo === 'personagens' ? (lerListaSalva(chave(tipo) + '-backup') || []) : [];
  } catch (erro) {
    console.warn('Falha ao ler registros; tentando cópia de segurança.', erro);
    if (tipo === 'personagens') {
      try { return lerListaSalva(chave(tipo) + '-backup') || []; } catch {}
    }
    return [];
  }
}

function salvar(tipo, dados) {
  try {
    const destino = chave(tipo);
    const texto = JSON.stringify(dados);
    // Preserva a última versão válida antes de substituir as fichas.
    if (tipo === 'personagens') {
      let anterior = null;
      try { anterior = lerListaSalva(destino); } catch {}
      if (anterior !== null) localStorage.setItem(destino + '-backup', JSON.stringify(anterior));
    }
    localStorage.setItem(destino, texto);
    queueMicrotask(() => window.dispatchEvent(new Event('command-data-change')));
    if (tipo === 'personagens' && localStorage.getItem(destino + '-backup') === null) {
      try { localStorage.setItem(destino + '-backup', texto); } catch {}
    }
    return true;
  } catch {
    alert('Não foi possível salvar no navegador. A ficha não foi confirmada. Exporte uma cópia de segurança e verifique o espaço disponível.');
    return false;
  }
}

function imagemFichaPermitida(src) {
  return /^https?:\/\//i.test(src || '') || /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(src || '');
}

function renderizarPreviaImagemPersonagem() {
  $('personagem-imagem-salvar').hidden = !personagemEditandoId;
  const src=$('personagem-imagem').value.trim(),preview=$('personagem-imagem-preview'),img=$('personagem-imagem-preview-img');
  if(!imagemFichaPermitida(src)){preview.hidden=true;img.removeAttribute('src');return;}
  img.src=src;preview.hidden=false;
  $('personagem-imagem-preview-title').textContent=src.startsWith('data:image/')?'Imagem pronta para a ficha':'Prévia do link';
  $('personagem-imagem-status').textContent=src.startsWith('data:image/')?'A imagem será salva junto com a ficha.':'Imagem externa; confira se o link está acessível.';
}

async function prepararImagemPersonagem(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Escolha uma imagem JPG, PNG ou WebP.');
  if(file.size>15*1024*1024)throw Error('A imagem precisa ter menos de 15 MB.');
  const bitmap=await createImageBitmap(file),max=560,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.68));
  if(!blob)throw Error('Não foi possível preparar a imagem.');
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Não foi possível ler a imagem.'));reader.readAsDataURL(blob);});
  if(typeof dataUrl!=='string'||dataUrl.length>120000)throw Error('A imagem ainda ficou grande demais. Escolha uma versão menor.');
  return dataUrl;
}

function chaveCacheFichas(codigo) { return chave('fichas-campanha-' + codigo); }
function guardarCacheFichas(codigo, fichas) {
  try { localStorage.setItem(chaveCacheFichas(codigo), JSON.stringify(campanhaCompartilhada.papel === 'jogador' ? fichas.filter(f => f.tipo === 'pj' && f.ownerUid === auth.currentUser?.uid) : fichas)); }
  catch (erro) { console.warn('Não foi possível guardar a cópia local da campanha.', erro); }
}

function id() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()) + '-' + String(Math.random());
}

function gerarCodigoSessao(sessoes) {
  const codigosExistentes = new Set(
    sessoes.map(sessao => sessao.codigo).filter(Boolean)
  );
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codigo;

  do {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    codigo = 'AC-' + Array.from(bytes, byte =>
      alfabeto[byte % alfabeto.length]
    ).join('');
  } while (codigosExistentes.has(codigo));

  return codigo;
}

function garantirCodigosSessoes() {
  const sessoes = carregar('sessoes');
  let alterou = false;

  sessoes.forEach(sessao => {
    if (sessao.codigo) return;
    sessao.codigo = gerarCodigoSessao(
      sessoes.filter(item => item !== sessao)
    );
    alterou = true;
  });

  return !alterou || salvar('sessoes', sessoes);
}

function botao(texto, funcao, classe = 'outline') {
  const elemento = document.createElement('button');

  elemento.type = 'button';
  elemento.className = classe;
  elemento.textContent = texto;
  elemento.onclick = funcao;

  return elemento;
}

/* ==========================================
   REGISTROS
========================================== */

function renderizarGaleriaFichas() {
  const area = $('lista-personagens');
  if (!area) return;
  area.replaceChildren();
  const busca = $('jogadores-busca').value.trim().toLocaleLowerCase('pt-BR');
  const filtro = $('jogadores-filtro').value;
  const fichas = fichasDaMesa().filter(ficha => {
    if (filtro !== 'todos' && (ficha.tipo === 'npc' ? 'npc' : 'pj') !== filtro) return false;
    return [ficha.titulo, ficha.classe, ficha.classeBase, ficha.origem]
      .filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(busca);
  }).sort((a,b)=>String(a.titulo || '').localeCompare(String(b.titulo || ''),'pt-BR'));
  $('jogadores-contador').textContent = fichas.length + (fichas.length === 1 ? ' ficha encontrada' : ' fichas encontradas');
  if (!fichas.length) {
    const vazio=document.createElement('p');
    vazio.className='player-archive-empty';
    vazio.textContent = busca ? 'Nenhuma ficha corresponde à pesquisa.' :
      'Ainda não há personagens nesta lista. Crie uma ficha ou acesse uma campanha compartilhada.';
    area.append(vazio);
    return;
  }
  const criar=(tag,cls,txt)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(txt!==undefined)el.textContent=String(txt);
    return el;
  };
  fichas.forEach(ficha=>{
    const compartilhada=campanhaCompartilhada.fichas.some(f=>f.id===ficha.id);
    const local=carregar('personagens').some(f=>f.id===ficha.id);
    const podeEditar=compartilhada
      ? campanhaCompartilhada.papel==='mestre' ||
        (campanhaCompartilhada.papel==='jogador' && ficha.tipo==='pj' && ficha.ownerUid===auth.currentUser?.uid)
      : local;
    const card=criar('article','player-archive-card');
    const cab=criar('div','player-archive-card-header');
    cab.append(criarRetratoMestre(ficha,'player-archive-portrait'));
    const info=criar('div','player-archive-card-info');
    info.append(
      criar('span','player-archive-source',compartilhada?'Compartilhada com a campanha':'Só neste navegador'),
      criar('h4','',ficha.titulo || 'Investigador'),
      criar('p','',ficha.classe || 'Investigador')
    );
    cab.append(info);
    card.append(cab);
    const subtitulo=criar('p','player-archive-subtitle',
      fichaUsaRegrasAntigas(ficha) ? 'Regras originais do Código Sombrio' :
      (ficha.classeBase || 'Especialista') + ' · ' +
      (ficha.classeBase==='sobrevivente'?'Estágio '+(ficha.estagio||1):'NEX '+nexFicha(ficha)+'%')
    );
    card.append(subtitulo);
    const stats=criar('div','player-archive-stats');
    for(const [rotulo,atual,max] of [
      ['♥ VIDA',ficha.pvAtual ?? ficha.pv,ficha.pv],
      ['◈ SAN',ficha.sanAtual ?? ficha.san,ficha.san],
      ['✦ PE',ficha.peAtual ?? ficha.pe,ficha.pe],
      ['⬡ DEF',ficha.defesa,ficha.defesa]
    ]){
      const item=criar('div','player-archive-stat');
      item.append(criar('small','',rotulo),
        criar('strong','',rotulo==='⬡ DEF' ? (max??'—') : (atual??'—')+'/'+(max??'—')));
      stats.append(item);
    }
    card.append(stats);
    const acoes=criar('div','player-archive-actions');
    acoes.append(botao('Abrir ficha',()=>abrirFicha(ficha.id),'primary'));
    if(podeEditar){
      acoes.append(botao('EDITAR',()=>editarFichaCompartilhada(ficha),'outline'));
    }
    if(!compartilhada && local && campanhaCompartilhada.papel === 'jogador' && ficha.tipo !== 'npc'){
      acoes.append(botao('ENVIAR À CAMPANHA', async ()=>{
        if(!campanhaCompartilhada.codigo){
          alert('Abra o link de convite do mestre antes de compartilhar sua ficha com a mesa.');
          return;
        }
        const destino = campanhaCompartilhada.titulo || 'Campanha';
        const final = campanhaCompartilhada.codigo.slice(-4);
        if (!confirm(`Enviar a ficha “${ficha.titulo || 'Investigador'}” para “${destino}” (código final ${final})?`)) return;
        try{
          await salvarFichaCompartilhada({...ficha, tipo:'pj', ownerUid:auth.currentUser.uid});
          renderizarGaleriaFichas();
          alert('Ficha recebida pela campanha. Ela já aparece para o mestre.');
        }catch(erro){
          console.error('Não foi possível enviar a ficha à campanha.', erro);
          const motivo = erro?.message ? ' Detalhe: ' + erro.message : ' Verifique sua conexão e tente novamente.';
          alert('Não foi possível enviar a ficha.' + motivo);
        }
      },'outline'));
    }
    if(local && !compartilhada){
      acoes.append(botao('EXCLUIR',()=>{
        if(!confirm('Excluir a ficha local de '+(ficha.titulo||'este personagem')+'?'))return;
        const novas=carregar('personagens').filter(item=>item.id!==ficha.id);
        if(salvar('personagens',novas)) {
          renderizarGaleriaFichas();
          atualizarPainelMestre();
        }
      },'outline player-archive-delete'));
    }
    card.append(acoes);
    area.append(card);
  });
}
$('jogadores-busca').addEventListener('input',renderizarGaleriaFichas);
$('jogadores-filtro').addEventListener('change',renderizarGaleriaFichas);
$('jogadores-atualizar').addEventListener('click',renderizarGaleriaFichas);

function mostrarRegistros(tipo, container) {
  if (tipo === 'casos' && container === 'lista-casos') { renderizarCasos(); return; }
  if(tipo==='personagens' && container==='lista-personagens') {
    renderizarGaleriaFichas();
    return;
  }
  const alvo = $(container);
  alvo.replaceChildren();

  const registros = carregar(tipo);

  if (!registros.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Nenhum registro encontrado.';
    alvo.append(p);
    return;
  }

  registros.forEach(registro => {
    const artigo = document.createElement('article');
    artigo.className = 'registro';

    const titulo = document.createElement('h3');
    titulo.textContent = registro.titulo || 'Sem título';
    artigo.append(titulo);

    if (tipo !== 'personagens') {
      const descricao = document.createElement('p');
      descricao.textContent = registro.descricao || '';
      artigo.append(descricao);

      if (tipo === 'sessoes') {
        const codigo = document.createElement('small');
        codigo.className = 'session-record-code';
        codigo.textContent = `Código da sessão: ${registro.codigo || 'indisponível'}`;
        const detalhes = document.createElement('small');
        const participantes = Array.isArray(registro.participantes)
          ? registro.participantes.map(item => item.nome).join(', ')
          : '';
        const informacoes = [
          registro.data
            ? new Date(`${registro.data}T12:00:00`).toLocaleDateString('pt-BR')
            : '',
          registro.duracao,
          registro.status === 'andamento'
            ? 'Em andamento'
            : registro.status === 'concluida'
              ? 'Concluída'
              : 'Planejada',
          registro.casoTitulo ? `Caso: ${registro.casoTitulo}` : '',
          participantes ? `Participantes: ${participantes}` : ''
        ].filter(Boolean);

        detalhes.textContent = informacoes.join(' · ');
        artigo.append(codigo, detalhes);
      }
    } else {
      const classe = document.createElement('p');
      classe.textContent = registro.classe || 'Investigador';

      artigo.append(
        classe,
        botao('◈ VER FICHA RPG', () => abrirFicha(registro.id), 'character-sheet-button')
      );
    }

    artigo.append(
      botao('EXCLUIR', () => {
        if (!confirm('Excluir este registro?')) return;

        const novos = carregar(tipo).filter(
          item => item.id !== registro.id
        );

        if (salvar(tipo, novos)) {
          mostrarRegistros(tipo, container);
          if (tipo === 'personagens' || tipo === 'sessoes' || tipo === 'anotacoes') {
            atualizarPainelMestre();
          }
        }
      })
    );

    alvo.append(artigo);
  });
}

/* ==========================================
   CRIAÇÃO DAS PERÍCIAS
========================================== */

periciasRPG.forEach(([nome, atributo], indice) => {
  const campo = document.createElement('label');
  campo.className = 'skill-field';

  const titulo = document.createElement('strong');
  titulo.textContent = nome;

  const descricao = document.createElement('small');
  descricao.textContent = `Atributo: ${atributo}`;

  const seletor = document.createElement('select');
  seletor.id = `pericia-${indice}`;

  [
    [0, 'Destreinado (+0)'],
    [5, 'Treinado (+5)'],
    [10, 'Veterano (+10 · NEX 35%)'],
    [15, 'Expert (+15 · NEX 70%)']
  ].forEach(([valor, texto]) => {
    const opcao = document.createElement('option');
    opcao.value = valor;
    opcao.textContent = texto;
    seletor.append(opcao);
  });

  campo.append(titulo, descricao, seletor);
  $('lista-pericias').append(campo);
  seletor.addEventListener('change', atualizarResumoPericias);
});
atualizarLimitesTreinamento();

/* ==========================================
   ATRIBUTOS DO PERSONAGEM
========================================== */

function atributosForm() {
  return Object.fromEntries(
    atributosInfo.map(([chave]) => [
      chave,
      Number($('atributo-' + chave).value)
    ])
  );
}


// Recursos automáticos do Código Sombrio; os campos continuam editáveis.
function calcularRecursosPersonagem() {
  const atributos = atributosForm();
  const classe = $('personagem-classe-base').value || 'especialista';
  const valores = calcularValoresLivro(classe, atributos, nexFormulario(), $('personagem-estagio').value);
  $('personagem-pv').value = String(valores.pv);
  $('personagem-pe').value = String(valores.pe);
  $('personagem-san').value = String(valores.san);
  $('personagem-defesa').value = String(valores.defesa);
}

function pontosExtrasDisponiveis(valores = atributosForm()) {
  const foiReduzido = Object.values(valores).some(valor => valor === 0);
  return ($('personagem-classe-base').value === 'sobrevivente' ? 3 : 4) +
    aumentosAtributosDisponiveis() + (foiReduzido ? 1 : 0);
}

function atualizarTotal(chaveAlterada) {
  const valores = atributosForm();
  if (chaveAlterada) {
    const campo = $('atributo-' + chaveAlterada);
    const bruto = Number(campo.value);
    if (!Number.isInteger(bruto)) campo.value = '1';
    else campo.value = String(Math.max(0, Math.min(maximoAtributoPersonagem(), bruto)));
    valores[chaveAlterada] = Number(campo.value);
    if (Object.values(valores).filter(valor => valor === 0).length > 1) {
      campo.value = '1';
      valores[chaveAlterada] = 1;
    }
    const gastos = Object.values(valores).reduce((a,b)=>a+b,0) - 5;
    const limite = pontosExtrasDisponiveis(valores);
    if (gastos > limite) {
      campo.value = String(Math.max(0, valores[chaveAlterada] - (gastos - limite)));
      valores[chaveAlterada] = Number(campo.value);
    }
  }
  const gastos = Object.values(valores).reduce((a,b)=>a+b,0) - 5;
  const limite = pontosExtrasDisponiveis(valores);
  atributosInfo.forEach(([chave]) => {
    $('atributo-' + chave).max = String(maximoAtributoPersonagem());
  });
  $('total-atributos').textContent =
    'Pontos distribuídos: ' + Math.max(0,gastos) + ' / ' + limite +
    (Object.values(valores).some(valor => valor === 0) ? ' (um atributo reduzido a 0)' : '');
  $('total-atributos').classList.toggle('is-over-limit', gastos > limite);
  atualizarResumoPericias();
  if (chaveAlterada || !personagemEditandoId) calcularRecursosPersonagem();
}

atributosInfo.forEach(([chave]) => {
  $('atributo-' + chave).addEventListener('input', () => atualizarTotal(chave));
});

function atualizarResumoPericias() {
  const classe = $('personagem-classe-base').value;
  const inteligencia = Number($('atributo-int').value) || 0;
  const maximo = limitePericiasDisponiveis(classe, inteligencia, $('personagem-origem').value);
  const selecionadas = [...document.querySelectorAll('#lista-pericias select')]
    .filter(select => Number(select.value) >= 5).length;
  const local = $('pericias-limite-info');
  if (local) local.textContent = 'Perícias treinadas: ' + selecionadas + ' / ' + maximo +
    ' (' + limitePericiasClasse(classe, inteligencia) + ' da classe' +
    ($('personagem-origem').value.trim() ? ' + 2 da origem' : '') +
    '). Confira as perícias obrigatórias e as duas da origem no livro.';
}

function prepararCamposProgressao() {
  const sobrevivente = $('personagem-classe-base').value === 'sobrevivente';
  $('personagem-nex-wrap').hidden = sobrevivente;
  $('personagem-estagio-wrap').hidden = !sobrevivente;
  atualizarTotal();
  atualizarLimitesTreinamento();
  calcularRecursosPersonagem();
}

$('personagem-classe-base').addEventListener('change', prepararCamposProgressao);
$('personagem-nex').addEventListener('change', () => {
  atualizarTotal();
  atualizarLimitesTreinamento();
  calcularRecursosPersonagem();
});
$('personagem-estagio').addEventListener('change', () => {
  atualizarTotal();
  calcularRecursosPersonagem();
});
$('personagem-origem').addEventListener('input', atualizarResumoPericias);

atualizarTotal();

function nexAtualDaMesa() {
  const valor = Number.parseInt($('nex-valor')?.value || '0', 10);
  return Number.isInteger(valor) ? Math.max(0, Math.min(100, valor)) : 0;
}

function bonusMaximoTreinamento(nex = nexFormulario()) {
  if (nex >= 70) return 15;
  if (nex >= 35) return 10;
  return 5;
}

const HABILIDADES_ESPECIALIDADES = {
  'Interrogador': [
    'Pressão psicológica — Interrogatório. Uma vez por cena, antes de rolar, formule uma pergunta e descreva como usa sua presença e argumentação para pressionar um suspeito a responder. Receba +3 em um único teste de Presença, contra a dificuldade ou o teste oposto definido pelo mestre antes da rolagem. Em sucesso, o suspeito oferece uma resposta relevante que permita avançar a entrevista, dentro do que sabe e da situação; o mestre deve fornecer algo útil à cena, como uma informação verificável, uma nova versão ou uma evasiva que possa ser confrontada. A resposta pode ser incompleta ou falsa e deve ser conferida com evidências. Em falha, ele resiste e não há informação confiável. Não obriga confissões, não controla decisões e não garante a verdade. O bônus não acumula com bônus de outras habilidades no mesmo teste: use apenas o maior; o uso é gasto ao rolar, mesmo em falha. Não há custo em PE.',
    'Contradição — Interrogatório. Uma vez por cena, escolha uma afirmação de um depoimento e apresente ao mestre uma informação, evidência ou versão já obtida para compará-la. Sem teste: se houver uma inconsistência verificável, o mestre confirma a contradição e esclarece quais fatos não combinam; se não houver, informa que os dados disponíveis não demonstram inconsistência. Não cria provas, não revela fatos desconhecidos e não comprova culpa ou mentira intencional. O uso é gasto após a resposta do mestre. Exige acesso ao depoimento e às informações usadas na comparação, sem custo em PE.'
  ],
  'Investigador Disfarçado': [
    'Identidade falsa — Infiltração. Uma vez por missão, prepare uma identidade plausível de alguém que pertença ao ambiente investigado e declare ao mestre quem pretende representar. Com aparência, informações e recursos compatíveis, receba +3 no teste inicial de Enganação para sustentar a identidade, usando o atributo definido pelas regras da mesa, contra a dificuldade ou o teste oposto de quem fiscaliza o acesso. Esse bônus vale apenas para o primeiro contato desta tentativa, não para verificações posteriores. Em sucesso, sua identidade é aceita naquele contato; novas suspeitas ou provas podem exigir verificações normais. Em falha, o disfarce desperta suspeita e o uso é gasto. Não cria documentos, não garante acesso irrestrito nem permite imitar alguém sem informações suficientes. O mestre define os limites da missão; sair e voltar ao local não renova o uso. Não há custo em PE.',
    'Leitura de suspeitos — Infiltração. Uma vez por cena, antes de rolar, escolha um depoimento que esteja ouvindo ou examinando e indique a contradição que pretende investigar. Receba +3 em um único teste de Percepção ou Intelecto, conforme a abordagem aceita pelo mestre: Percepção para notar sinais e divergências observáveis; Intelecto para comparar fatos, horários e versões. O mestre define a dificuldade antes da rolagem. Em sucesso, aponta uma contradição ou sinal relevante, se houver; em falha, não há conclusão segura. Não lê pensamentos, não comprova culpa e nervosismo não significa mentira. O bônus não acumula com bônus de outras habilidades no mesmo teste: use apenas o maior e o uso é gasto ao rolar, mesmo em falha. Não há custo em PE.'
  ],
  'Policial Tático': [
    'Cobertura — Combate. Uma vez por combate, ao perceber um ataque contra um aliado próximo que você consiga proteger, declare a habilidade antes da rolagem do atacante. Como reação, conceda +2 na Defesa desse aliado contra esse ataque e os demais ataques até o início do seu próximo turno. A proteção termina antes se o aliado deixar de estar próximo ou se a posição impedir que você o proteja. O mestre confirma se a distância e a posição permitem a proteção. O uso é gasto ao declarar, mesmo que o ataque erre. Protege apenas o aliado escolhido, não concede o bônus a você e não acumula com outra Cobertura; use apenas o maior bônus de habilidade à Defesa. Não exige teste nem custa PE. O bônus é temporário: não altera a Defesa permanente da ficha.',
    'Treinamento policial — Combate. Uma vez por combate, antes de rolar, receba +2 em um único teste de combate ou em uma tentativa de desarmar um suspeito. Declare o objetivo e use o atributo, a perícia, a ação e a dificuldade ou o teste oposto exigidos pelas regras da mesa. O bônus modifica apenas o teste escolhido, não o dano nem a Defesa; desarmar não é automático e exige condições adequadas. Não acumula com bônus de outras habilidades no mesmo teste: use apenas o maior. O uso é gasto ao rolar, mesmo em falha, e não custa PE. Fora de combate, o mestre pode permitir uma tentativa de desarme por cena nas mesmas condições.'
  ],
  'Médico Legista': [
    'Causa da morte — Medicina. Após examinar um cadáver e os vestígios disponíveis, identifica possíveis causas e estima o momento da morte quando existem evidências suficientes. O mestre informa as conclusões sustentadas pelos indícios e a margem de incerteza; não é uma resposta exata ou garantida. Exige tempo e instrumentos adequados ao exame, definidos pelo mestre. Se faltarem evidências, o resultado é inconclusivo; novos exames exigem novos indícios ou melhores condições. Não pode ser usada durante combate e não há custo em PE.',
    'Atendimento emergencial — Medicina. Uma vez por cena, escolha um aliado ferido ao seu alcance. Com material médico adequado e pelo menos um minuto sem interrupções para atendê-lo, role 1d6 e recupere essa quantidade de PV do aliado, até o máximo de PV da ficha. Não exige teste. O uso é gasto ao concluir o atendimento; registre a cura na ficha do aliado. Não pode ser usada durante combate, não revive personagens mortos nem remove condições, doenças ou ferimentos permanentes. Não há custo em PE. Trocar de paciente não renova o uso nesta cena. Cada aliado só pode receber um Atendimento emergencial por cena, mesmo que haja vários médicos no grupo; outros meios de cura seguem suas próprias regras.'
  ],
  'Analista Forense': [
    'Olhar Forense — Investigação. Uma vez por cena, examine uma evidência física já encontrada e faça um teste de Intelecto contra DT 15. Se o resultado for 15 ou mais, o mestre revela um detalhe técnico importante e sua possível interpretação, como a direção de um impacto, a natureza de um resíduo ou a compatibilidade entre dois vestígios. Seu foco é interpretar o vestígio, não encontrar uma nova pista no local. Em falha, a análise é inconclusiva e o uso é gasto. Exige cerca de um minuto de exame sem interrupção e ferramentas adequadas; não pode ser usada durante combate nem substituir exame laboratorial indisponível. Não cria evidências, não identifica automaticamente o culpado e não há custo em PE.',
    'Análise de Vestígios — Perícia técnica (passiva). Receba +3 em testes de Intelecto para examinar sangue, impressões digitais, fibras, resíduos ou outros vestígios físicos. Declare o procedimento antes da rolagem; o mestre define a dificuldade e os instrumentos ou o tempo necessários. O bônus vale somente para o exame dos vestígios, não para qualquer teste de Intelecto, e não acumula consigo mesmo. Não concede treinamento em perícias nem substitui equipamento ou laboratório necessário. Não há custo em PE. Repetir um exame inconclusivo exige novas evidências ou mudança nas condições, a critério do mestre.'
  ],
  'Perito Criminal': [
    'Olho clínico — Investigação. Uma vez por cena, após examinar uma área acessível da cena do crime, declare ao mestre o que está procurando. Sem teste: o mestre revela uma pista adicional relevante que poderia passar despercebida, caso exista; se não houver, informa que não há outro vestígio ali. Não cria evidências, não revela locais inacessíveis nem identifica automaticamente o culpado. Exige cerca de um minuto de observação sem interrupção; não pode ser usada durante combate. O uso é gasto após a resposta do mestre.',
    'Análise forense — Investigação. Uma vez por cena, antes de rolar, escolha uma evidência disponível e explique como pretende examiná-la. Receba +3 em um único teste de Intelecto para localizar, registrar ou coletar evidências na cena do crime, com dificuldade definida pelo mestre antes da rolagem. Seu foco é preservar o contexto da cena e obter material utilizável, deixando a interpretação técnica aprofundada dos vestígios para o Analista Forense. Em sucesso, obtenha um registro ou uma coleta compatível com a evidência; em falha, o exame é inconclusivo. Exige tempo e ferramentas adequados ao procedimento, definidos pelo mestre; não substitui exames laboratoriais indisponíveis. Não acumula com bônus de outras habilidades no mesmo teste: use apenas o maior e o uso é gasto ao rolar, mesmo em falha. Não há custo em PE.'
  ],
  'Analista Criminal': [
    'Conexão de pistas — Dedução. Uma vez por cena, após examinar duas evidências já encontradas, indique ambas ao mestre e pergunte como podem estar relacionadas. Sem teste: o mestre fornece uma ligação verdadeira e útil, ou informa que não há relação aparente. A habilidade não revela pistas ainda não descobertas nem resolve o caso inteiro. Fora de combate; durante combate, exige uma ação padrão. O uso é gasto após a resposta.',
    'Perfil criminal — Dedução. Uma vez por cena, após analisar uma evidência ou um comportamento observado, declare qual padrão ou motivação pretende deduzir. Receba +3 em um único teste de Intelecto, com dificuldade definida pelo mestre antes da rolagem. Em sucesso, obtenha uma hipótese fundamentada nas evidências; em falha, os dados são insuficientes. Não revela pensamentos nem garante a identidade do culpado. Não acumula com bônus de outras habilidades no mesmo teste: use apenas o maior e o uso é gasto ao rolar, mesmo em falha. Fora de combate; durante combate, exige uma ação padrão.'
  ]
};
function habilidadesDaEspecialidade(classe) {
  const normalizar = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  const nome = Object.keys(HABILIDADES_ESPECIALIDADES).find(nome => normalizar(nome) === normalizar(classe));
  return nome ? [...HABILIDADES_ESPECIALIDADES[nome]] : null;
}
function habilidadesDaFicha(ficha) {
  // Também contempla fichas criadas antes do preenchimento automático.
  const automaticas = habilidadesDaEspecialidade(ficha.classe);
  const base = automaticas || (Array.isArray(ficha.habilidades) ? ficha.habilidades
    : typeof ficha.habilidades === 'string' ? ficha.habilidades.split(/\r?\n/).filter(Boolean) : []);
  const aprovadas = Array.isArray(ficha.progression?.abilities) ? ficha.progression.abilities : [];
  return [...new Set([...base, ...aprovadas])];
}
function atualizarHabilidadesEspecialidade() {
  const habilidades = habilidadesDaEspecialidade(classeSelecionada());
  const campo = $('personagem-habilidades');
  if (habilidades) {
    if (!campo.readOnly) campo.dataset.habilidadesManuais = campo.value;
    campo.value = habilidades.join('\n');
    campo.readOnly = true;
  } else if (campo.readOnly) {
    campo.readOnly = false;
    campo.value = campo.dataset.habilidadesManuais || '';
    delete campo.dataset.habilidadesManuais;
  }
  $('habilidades-especialidade-regra').textContent = habilidades
    ? classeSelecionada() + ': recebe somente estas duas habilidades, sem conceder ou alterar perícias. Consulte o limite de uso na descrição de cada habilidade. Cena é uma situação contínua definida pelo mestre; trocar de sala não renova os usos. Não há custo em PE. Use apenas com evidências obtidas em jogo.'
    : 'Habilidades personalizadas: uma por linha. Esta especialidade ainda não tem um par de habilidades automáticas cadastrado.';
}

function atualizarCampoClassePersonalizada() {
  const personalizada = $('personagem-classe').value === '__outra__';
  const campo = $('personagem-classe-personalizada');
  $('personagem-classe-personalizada-wrap').hidden = !personalizada;
  campo.required = personalizada;
  if (!personalizada) campo.value = '';
}

$('personagem-classe').addEventListener('change', () => {
  atualizarCampoClassePersonalizada();
  atualizarHabilidadesEspecialidade();
  calcularRecursosPersonagem();
  if ($('personagem-classe').value === '__outra__') {
    $('personagem-classe-personalizada').focus();
  }
});

function classeSelecionada() {
  return $('personagem-classe').value === '__outra__'
    ? $('personagem-classe-personalizada').value.trim()
    : $('personagem-classe').value.trim();
}

function nomeTreinamento(valor) {
  if (valor >= 15) return 'Expert';
  if (valor >= 10) return 'Veterano';
  if (valor >= 5) return 'Treinado';
  return 'Destreinado';
}

function atualizarLimitesTreinamento(nex = nexFormulario()) {
  const bonusMaximo = bonusMaximoTreinamento(nex);
  document.querySelectorAll('#lista-pericias select').forEach(seletor => {
    [...seletor.options].forEach(opcao => {
      opcao.disabled = Number(opcao.value) > bonusMaximo;
    });
    seletor.title = 'Treinamento liberado conforme NEX individual da ficha.';
  });

  document.querySelectorAll('.skill-point-button[data-training-bonus]').forEach(botao => {
    botao.disabled =
      botao.dataset.readOnly === 'true' ||
      Number(botao.dataset.trainingBonus) >= bonusMaximo;
  });
}

/* ==========================================
   SALVAR PERSONAGEM
========================================== */

$('form-personagem').onsubmit = async e => {
  e.preventDefault();

  const atributos = atributosForm();

  const somaAtributos = Object.values(atributos).reduce((soma, valor) => soma + valor, 0);
  const zeros = Object.values(atributos).filter(valor => valor === 0).length;
  const limiteAtributos = pontosExtrasDisponiveis(atributos);
  if (Object.values(atributos).some(valor => !Number.isInteger(valor) || valor < 0 || valor > maximoAtributoPersonagem()) ||
      zeros > 1 || somaAtributos - 5 > limiteAtributos) {
    alert('Atributos fora do limite do livro. Verifique os pontos iniciais, aumentos por evolução e o máximo permitido de cada atributo.');
    return;
  }
  const classeBase = $('personagem-classe-base').value;
  const nex = nexFormulario();
  const estagio = Number($('personagem-estagio').value || 1);
  if (classeBase !== 'sobrevivente' && ![...Array.from({length:19}, (_,i)=>5+i*5), 99].includes(nex)) {
    alert('Escolha um NEX válido (5% a 95% de 5 em 5, ou 99%).');
    return;
  }

  const fichaExistente = campanhaCompartilhada.fichas.find(
    item => item.id === personagemEditandoId
  ) || carregar('personagens').find(
    item => item.id === personagemEditandoId
  );
  const fichaBase = fichaExistente && valoresComPP(fichaExistente, -1);
  const bonusMaximo = bonusMaximoTreinamento(nex);
  const pericias = Object.fromEntries(
    periciasRPG.map(([nome], indice) => [
      nome,
      Number($('pericia-' + indice).value)
    ])
  );

  const aumentouAcimaDoNex = periciasRPG.some(([nome]) =>
    pericias[nome] > bonusMaximo &&
    pericias[nome] > Number(fichaBase?.pericias?.[nome] || 0)
  );
  if (aumentouAcimaDoNex) {
    alert('Seu NEX individual (' + nex + '%) permite, no máximo, treinamento +' + bonusMaximo + '.');
    return;
  }

  const treinadas = Object.values(pericias).filter(valor => valor >= 5).length;
  const maximoTreinadas = limitePericiasDisponiveis(classeBase, atributos.int, $('personagem-origem').value);
  if (treinadas > maximoTreinadas) {
    alert('Você selecionou ' + treinadas + ' perícias treinadas. A classe-base permite ' + maximoTreinadas +
      ' (incluindo 2 da origem, se informada; confira as perícias específicas no livro).');
    return;
  }
  if (classeBase === 'combatente' &&
      (!(pericias.Luta >= 5 || pericias.Pontaria >= 5) ||
       !(pericias.Fortitude >= 5 || pericias.Reflexos >= 5))) {
    alert('Combatente precisa treinar Luta ou Pontaria, e Fortitude ou Reflexos.');
    return;
  }
  if (classeBase === 'ocultista' &&
      (!(pericias.Ocultismo >= 5) || !(pericias.Vontade >= 5))) {
    alert('Ocultista precisa treinar Ocultismo e Vontade.');
    return;
  }

  const graus = limitesGrausTreinamento(nex, atributos.int, classeBase);
  const veteranas = Object.values(pericias).filter(valor => Number(valor) >= 10).length;
  const experts = Object.values(pericias).filter(valor => Number(valor) >= 15).length;
  if (veteranas > graus.veteranas || experts > graus.experts) {
    alert('Graus de treinamento excedem as escolhas liberadas em NEX 35% e 70%. Confira a evolução de perícias da classe no livro.');
    return;
  }

  const pv = Number($('personagem-pv').value);
  const pe = Number($('personagem-pe').value);
  const san = Number($('personagem-san').value);
  const defesa = Number($('personagem-defesa').value);

  if (
    !Number.isInteger(pv) ||
    pv < 1 ||
    ![pe, san, defesa].every(valor => Number.isInteger(valor) && valor >= 0)
  ) {
    alert('Verifique os pontos de vida, esforço e sanidade.');
    return;
  }

  const nome = $('personagem-nome').value.trim();
  const classe = classeSelecionada();
  const historia = $('personagem-historia').value.trim();
  const habilidades = habilidadesDaEspecialidade(classe)
    || $('personagem-habilidades').value.split(/\r?\n/).map(h => h.trim()).filter(Boolean);
  const imagem = $('personagem-imagem').value.trim();
  const tipo = $('personagem-tipo').value;

  if (!nome || !classe) return;

  const personagem = {
    id: personagemEditandoId || id(),
    titulo: nome,
    classe,
    classeBase,
    origem: $('personagem-origem').value.trim(),
    nex,
    estagio: classeBase === 'sobrevivente' ? estagio : null,
    regras: 'ordem-v1.3-adaptado',
    historia,
    habilidades,
    imagem,
    atributos,
    pericias,
    pv,
    pe,
    san,
    defesa,
    pvAtual: Math.min(Number(fichaExistente?.pvAtual ?? pv), pv + (fichaExistente?.progression?.bonuses?.pv || 0)),
    peAtual: Math.min(Number(fichaExistente?.peAtual ?? pe), pe + (fichaExistente?.progression?.bonuses?.pe || 0)),
    sanAtual: Math.min(Number(fichaExistente?.sanAtual ?? san), san + (fichaExistente?.progression?.bonuses?.san || 0)),
    relacao: Math.max(0, Number(fichaExistente?.relacao) || 0),
    ataques: fichaExistente?.ataques || [],
    inventario: fichaExistente?.inventario || [],
    combateHabilidadesUsadas: fichaExistente?.combateHabilidadesUsadas || [],
    ...((tipo === "pj" || campanhaCompartilhada.papel === "jogador" || fichaExistente?.regraCarga === "unidades-forca") ? { regraCarga: "unidades-forca" } : {}),
    tipo: campanhaCompartilhada.papel === 'jogador' ? 'pj' : tipo,
    ...(campanhaCompartilhada.papel === 'jogador'
      ? { ownerUid: auth.currentUser.uid }
      : fichaExistente?.ownerUid ? { ownerUid: fichaExistente.ownerUid } : {})
  };

  if (campanhaCompartilhada.codigo && ['mestre', 'jogador'].includes(campanhaCompartilhada.papel)) {
    try {
      await salvarFichaCompartilhada(valoresComPP(personagem, 1, fichaExistente?.progression));
    } catch (erro) {
      console.error('Não foi possível salvar a ficha compartilhada.', erro);
      alert('Não foi possível salvar a ficha. Verifique a conexão com o Supabase.');
      return;
    }
  } else {
    const registros = carregar('personagens');
    const indiceExistente = registros.findIndex(item => item.id === personagem.id);
    if (indiceExistente >= 0) registros[indiceExistente] = personagem;
    else registros.push(personagem);

    if (!salvar('personagens', registros)) return;
    garantirCodigosSessoes();
    mostrarRegistros('personagens', 'lista-personagens');
  }

  atualizarPainelMestre();
  $('form-personagem').reset();
  atualizarCampoClassePersonalizada();
  personagemEditandoId = null;
  $('personagem-imagem-salvar').hidden = true;
  $('form-personagem').querySelector('[type="submit"]').textContent =
    '+  CRIAR PERSONAGEM';
  $('cancelar-edicao-personagem').hidden = true;
  atualizarTotal();
  prepararCamposProgressao();
  abrirFicha(personagem.id);
};

$('cancelar-edicao-personagem').onclick = () => {
  $('form-personagem').reset();
  atualizarCampoClassePersonalizada();
  personagemEditandoId = null;
  $('personagem-imagem-salvar').hidden = true;
  $('form-personagem').querySelector('[type="submit"]').textContent =
    '+  CRIAR PERSONAGEM';
  $('cancelar-edicao-personagem').hidden = true;
  atualizarTotal();
  prepararCamposProgressao();
};

/* ==========================================
   DADOS 3D DOS ATRIBUTOS
========================================== */

let rolagemFichaAtiva = false;

function atributoFichaPorSigla(sigla, personagem) {
  return {
    AGL: 'agl',
    FOR: 'for',
    INT: 'int',
    CAR: fichaUsaRegrasAntigas(personagem) ? 'car' : 'vig',
    PEC: 'pec',
    PRE: 'pre',
    VIG: 'vig'
  }[sigla];
}

function criarIconePequenoDado() {
  const namespace = 'http://www.w3.org/2000/svg';
  const icone = document.createElementNS(namespace, 'svg');
  icone.setAttribute('viewBox', '0 0 32 32');
  icone.setAttribute('aria-hidden', 'true');
  icone.classList.add('skill-die-icon');

  const forma = document.createElementNS(namespace, 'path');
  forma.setAttribute('d', 'M9 2.8h14l7 12.2-7 12.2H9L2 15z');
  forma.setAttribute('class', 'skill-die-face');
  icone.appendChild(forma);

  [[16, 9], [11, 15], [21, 15], [16, 21]].forEach(([x, y]) => {
    const ponto = document.createElementNS(namespace, 'circle');
    ponto.setAttribute('cx', x);
    ponto.setAttribute('cy', y);
    ponto.setAttribute('r', '1.7');
    ponto.setAttribute('class', 'skill-die-dot');
    icone.appendChild(ponto);
  });

  return icone;
}

async function rolarTesteFicha(atributo, bonusTreinamento = 0, pericia = '') {
  if (rolagemFichaAtiva) return;

  const valorAtributo = Math.max(0, Math.min(10, Math.floor(
    Number(atributo.valor) || 0
  )));
  const quantidadeDados = valorAtributo || 2;
  const resultados = Array.from({ length: quantidadeDados }, () => rolarDado(20));
  const indiceEscolhido = resultados.reduce((melhorIndice, valor, indice) => {
    if (valorAtributo === 0) {
      return valor < resultados[melhorIndice] ? indice : melhorIndice;
    }
    return valor > resultados[melhorIndice] ? indice : melhorIndice;
  }, 0);
  const dadoEscolhido = resultados[indiceEscolhido];
  const total = dadoEscolhido + bonusTreinamento;
  $('ficha-resultado-painel').open = true;
  const saida = $('ficha-resultado-dados');
  const botoes = document.querySelectorAll(
    '#ficha-atributos .attribute-die, #ficha-pericias .skill-row'
  );
  const descricao = pericia || atributo.nome;
  const fichaRolagem = personagemAberto;
  const codigoRolagem = campanhaCompartilhada.codigo;

  rolagemFichaAtiva = true;
  botoes.forEach(botao => { botao.disabled = true; });
  saida.classList.remove('has-result');
  saida.replaceChildren();

  const titulo = document.createElement('strong');
  titulo.className = 'sheet-dice-result-title';
  titulo.textContent = `Teste de ${descricao}`;

  const detalhe = document.createElement('span');
  detalhe.className = 'sheet-dice-result-detail';
  detalhe.textContent = 'Calculando resultado...';

  const totalResultado = document.createElement('strong');
  totalResultado.className = 'sheet-dice-result-total';
  totalResultado.textContent = '...';
  totalResultado.setAttribute('aria-label', 'Total');
  saida.append(titulo, detalhe, totalResultado);

  somDadosRPG(quantidadeDados);
  await new Promise(resolve =>
    window.setTimeout(resolve, MOVIMENTO_REDUZIDO ? 120 : DURACAO_ROLAGEM_DADOS + 150)
  );

  detalhe.textContent =
    `${atributo.sigla} ${valorAtributo} · D20 [${resultados.join(', ')}]` +
    ` · ${valorAtributo === 0 ? 'menor' : 'maior'} ${dadoEscolhido}` +
    (pericia ? ` + treino ${bonusTreinamento}` : '');
  totalResultado.textContent = String(total);
  saida.classList.add('has-result');
  if (pericia && codigoRolagem && campanhaCompartilhada.codigo === codigoRolagem &&
      campanhaCompartilhada.fichas.some(ficha => ficha.id === fichaRolagem)) {
    const registrar = document.createElement('button');
    registrar.type = 'button';
    registrar.className = 'outline';
    registrar.textContent = 'Registrar uso para evolução';
    registrar.onclick = () => {
      if (campanhaCompartilhada.codigo !== codigoRolagem || personagemAberto !== fichaRolagem) return;
      progressao.prepararUso(fichaRolagem, pericia, total);
      selecionarAba('progressao');
      $('aba-tab-progressao').focus();
    };
    saida.append(registrar);
  }
  botoes.forEach(botao => { botao.disabled = false; });
  rolagemFichaAtiva = false;
}

function desenharAtributos3D(atributos = {}, fichaLegada = false) {
  $('ficha-resultado-painel').open = !matchMedia('(max-width: 650px)').matches;
  const area = document.getElementById('ficha-atributos');

  if (!area) return;

  area.replaceChildren();

  const lista = (fichaLegada ? atributosInfoLegado : atributosInfo).map(([chave, nome, sigla]) => ({
    nome, sigla, chave
  }));

  lista.forEach(atributo => {
    const dado = document.createElement('button');
    dado.type = 'button';
    dado.className = `attribute-die die-${atributo.chave}`;
    dado.setAttribute('aria-label', `Rolar teste de ${atributo.nome}`);

    const faceta = document.createElement('span');
    faceta.className = 'facet';
    faceta.setAttribute('aria-hidden', 'true');

    const numero = document.createElement('span');
    numero.className = 'value';
    numero.textContent = atributos[atributo.chave] ?? 0;
    const valor = Number(atributos[atributo.chave]) || 0;

    const nome = document.createElement('span');
    nome.className = 'name';
    nome.textContent = atributo.nome;

    const sigla = document.createElement('span');
    sigla.className = 'abbr';
    sigla.textContent = atributo.sigla;

    dado.append(faceta, numero, nome, sigla);
    dado.addEventListener('click', () => rolarTesteFicha({
      nome: atributo.nome,
      sigla: atributo.sigla,
      valor
    }));
    area.appendChild(dado);
  });
}

/* ==========================================
   ABRIR FICHA RPG
========================================== */

let telaAnteriorFicha = 'tela-personagens';

function preencherResumoFicha(ficha, somenteLeitura) {
  $('ficha-progressao').textContent = fichaUsaRegrasAntigas(ficha)
    ? 'REGRAS ANTIGAS'
    : ficha.classeBase === 'sobrevivente'
      ? 'ESTÁGIO ' + (ficha.estagio || 1)
      : 'NEX ' + nexFicha(ficha) + '%';
  $('ficha-origem').textContent = ficha.origem ? 'ORIGEM · ' + ficha.origem : 'ORIGEM NÃO REGISTRADA';
  $('ficha-edicao').textContent = somenteLeitura ? 'SOMENTE LEITURA' : 'EDIÇÃO PERMITIDA';
  $('ficha-edicao').classList.toggle('is-readonly', somenteLeitura);
}
document.querySelectorAll('[data-ficha-atalho]').forEach(botao => {
  botao.addEventListener('click',()=>{
    selecionarAba(botao.dataset.fichaAtalho);
    document.querySelector('#tela-ficha .sheet-tabs')?.scrollIntoView({behavior:'smooth',block:'start'});
  });
});
document.querySelectorAll('[data-ficha-ancora]').forEach(botao => {
  botao.addEventListener('click',()=>{
    selecionarAba('resumo');
    const destino = $(botao.dataset.fichaAncora);
    destino?.scrollIntoView({behavior:'smooth',block:'start'});
  });
});


function renderizarMenuLateralFicha(idSelecionado = personagemAberto) {
  const lista = $('ficha-lista-personagens');
  if (!lista) return;
  lista.replaceChildren();
  const busca = $('ficha-lista-busca').value.trim().toLocaleLowerCase('pt-BR');
  const fichas = fichasDaMesa()
    .filter(ficha => [ficha.titulo,ficha.classe,ficha.classeBase]
      .filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(busca))
    .sort((a,b) => String(a.titulo || '').localeCompare(String(b.titulo || ''),'pt-BR'));
  $('ficha-lista-contador').textContent =
    fichas.length + (fichas.length === 1 ? ' personagem disponível' : ' personagens disponíveis');
  if (!fichas.length) {
    const vazio = document.createElement('p');
    vazio.className = 'cs-fullsheet-empty';
    vazio.textContent = busca ? 'Nenhum personagem encontrado.' : 'Não há fichas disponíveis.';
    lista.append(vazio);
  }
  fichas.forEach(ficha => {
    const bot = document.createElement('button');
    bot.type = 'button';
    bot.className = 'cs-fullsheet-player' + (ficha.id === idSelecionado ? ' is-selected' : '');
    bot.setAttribute('aria-pressed', String(ficha.id === idSelecionado));
    bot.append(criarRetratoMestre(ficha, 'cs-fullsheet-player-photo'));
    const info=document.createElement('span');
    info.className='cs-fullsheet-player-info';
    const nome=document.createElement('strong');
    nome.textContent=ficha.titulo || 'Investigador';
    const classe=document.createElement('small');
    classe.textContent=ficha.classe || 'Personagem';
    const pv=document.createElement('small');
    pv.className='cs-fullsheet-player-life';
    pv.textContent='♥ '+(ficha.pvAtual ?? ficha.pv ?? '—')+'/'+(ficha.pv ?? '—')+' PV';
    info.append(nome,classe,pv);
    const seta=document.createElement('span');
    seta.className='cs-fullsheet-player-arrow';
    seta.textContent='›';
    bot.append(info,seta);
    bot.addEventListener('click',()=>{if(ficha.id !== personagemAberto)abrirFicha(ficha.id)});
    lista.append(bot);
  });
}

function atualizarBotoesDeRecursosFicha() {
  document.querySelectorAll('#tela-ficha [data-ficha-recurso]').forEach(bot => {
    const chave = bot.dataset.fichaRecurso;
    const passo = Number(bot.dataset.fichaPasso);
    const campo = $(chave + '-atual');
    const max = Number(campo.max) || 0;
    const valor = Number(campo.value) || 0;
    bot.disabled = campo.disabled || (passo < 0 ? valor <= 0 : valor >= max);
  });
}

$('ficha-lista-busca').addEventListener('input', () => renderizarMenuLateralFicha(personagemAberto));
document.querySelectorAll('#tela-ficha [data-ficha-recurso]').forEach(bot => {
  bot.addEventListener('click', () => {
    const chave = bot.dataset.fichaRecurso;
    const passo = Number(bot.dataset.fichaPasso);
    const input = $(chave + '-atual');
    if (input.disabled) return;
    const limite = Number(input.max) || 0;
    const atual = Number(input.value) || 0;
    input.value = String(Math.max(0, Math.min(limite, atual + passo)));
    input.dispatchEvent(new Event('change', {bubbles:true}));
  });
});

function abrirFicha(idFicha) {
  $('sheet-roster').classList.remove('mobile-roster-open');
  $('sheet-mobile-roster-toggle').setAttribute('aria-expanded', 'false');
  const abaAnterior = !$('tela-ficha').hidden && personagemAberto === idFicha
    ? document.querySelector('#tela-ficha .sheet-tab.active')?.dataset.aba || 'resumo'
    : 'resumo';
  const abaDeRetorno = ['resumo','combate','inventario','perfil','progressao'].includes(abaAnterior)
    ? abaAnterior : 'resumo';
  const telaAnterior = document.querySelector('.app-pagina:not([hidden])');
  if (telaAnterior && telaAnterior.id !== 'tela-ficha') telaAnteriorFicha = telaAnterior.id;
  $('voltar-personagens').textContent = telaAnteriorFicha === 'tela-mestre'
    ? '← VOLTAR AO DOSSIÊ DOS JOGADORES'
    : telaAnteriorFicha === 'tela-sessao'
      ? '← VOLTAR À MESA'
      : '← VOLTAR AOS PERSONAGENS';
  personagemAberto = idFicha;

  const personagem = campanhaCompartilhada.fichas.find(item => item.id === idFicha) ||
    carregar('personagens').find(item => item.id === idFicha);

  if (!personagem) return;
  const fichaCompartilhada = campanhaCompartilhada.fichas.find(item => item.id === idFicha);
  const somenteLeitura = Boolean(fichaCompartilhada) &&
    campanhaCompartilhada.papel !== 'mestre' &&
    !(campanhaCompartilhada.papel === 'jogador' && fichaCompartilhada.tipo === 'pj' && fichaCompartilhada.ownerUid === auth.currentUser?.uid);
  if ($('ficha-nex-atual')) {
    $('ficha-nex-atual').textContent = personagem.classeBase === 'sobrevivente'
      ? `0% · estágio ${personagem.estagio || 1}`
      : `${nexFicha(personagem)}%`;
  }

  $('form-ataque').hidden = somenteLeitura;
  $('form-inventario').hidden = somenteLeitura;
  ['pv-atual', 'pe-atual', 'san-atual'].forEach(id => {
    $(id).disabled = somenteLeitura;
  });
  $('relacao-diminuir').disabled =
    somenteLeitura || Number(personagem.relacao) <= 0;
  $('relacao-aumentar').disabled = somenteLeitura;
  $('relacao-atual').textContent = String(
    Math.max(0, Number(personagem.relacao) || 0)
  );

  $('ficha-nome').textContent = personagem.titulo;
  $('ficha-defesa').textContent = String(personagem.defesa ?? 15);
  $('ficha-classe').textContent = fichaUsaRegrasAntigas(personagem)
    ? (personagem.classe || 'Investigador') + ' · regras antigas'
    : (personagem.classe || 'Investigador') + ' · ' +
      ({ combatente:'Combatente', especialista:'Especialista', ocultista:'Ocultista', sobrevivente:'Sobrevivente' }[personagem.classeBase] || 'Especialista') +
      (personagem.origem ? ' · origem: ' + personagem.origem : '');

  const retrato = $('ficha-retrato');
  retrato.replaceChildren();

  if (
    personagem.imagem &&
    imagemFichaPermitida(personagem.imagem)
  ) {
    const imagem = document.createElement('img');

    imagem.src = personagem.imagem;
    imagem.alt = 'Retrato do investigador';
    imagem.onerror = () => {
      retrato.textContent = '◈';
    };

    retrato.append(imagem);
  } else {
    retrato.textContent = '◈';
  }

  [
    ['pv', 'pvAtual'],
    ['pe', 'peAtual'],
    ['san', 'sanAtual']
  ].forEach(([chave, atualChave]) => {
    const maximo = Number(
      personagem[chave] ?? (chave === 'pv' ? 20 : 3)
    );

    const atual = Number(
      personagem[atualChave] ?? maximo
    );

    const valor = Math.max(0, Math.min(maximo, atual));

    $(chave + '-max').textContent = maximo;
    $(chave + '-atual').max = maximo;
    $(chave + '-atual').value = valor;

    $(chave + '-bar').style.width =
      (maximo ? Math.max(0, Math.min(100, atual / maximo * 100)) : 0) + '%';
  });

  // AQUI OS DADOS 3D SÃO CRIADOS
  desenharAtributos3D(personagem.atributos || {}, fichaUsaRegrasAntigas(personagem));

  const areaPericias = $('ficha-pericias');
  areaPericias.replaceChildren();

  (fichaUsaRegrasAntigas(personagem) ? periciasRPGLegado : periciasRPG).forEach(([nome, atributo]) => {
    const linha = document.createElement('div');
    linha.className = 'skill-row';

    const rolarPericia = document.createElement('button');
    rolarPericia.type = 'button';
    rolarPericia.className = 'skill-roll-button';
    rolarPericia.setAttribute('aria-label', `Rolar teste de ${nome}`);

    const grupo = document.createElement('span');
    grupo.className = 'skill-row-label';
    const topo = document.createElement('span');
    topo.className = 'skill-row-title';

    const titulo = document.createElement('strong');
    titulo.textContent = nome;
    topo.append(titulo, criarIconePequenoDado());

    const subtitulo = document.createElement('small');
    subtitulo.textContent = atributo;

    grupo.append(topo, subtitulo);
    rolarPericia.append(grupo);

    const bonusPP = personagem.progression?.bonuses?.['pericia:' + nome] || 0;
    let valorTreinamento = Number(personagem.pericias?.[nome]) || 0;
    const bonus = document.createElement('span');
    bonus.className = 'skill-bonus';
    bonus.textContent = '+' + valorTreinamento;

    const nivel = document.createElement('small');
    nivel.className = 'skill-training-grade';
    nivel.textContent = nomeTreinamento(valorTreinamento);

    const valorExibido = document.createElement('span');
    valorExibido.className = 'skill-bonus-value';
    valorExibido.append(bonus, nivel);

    const controles = document.createElement('span');
    controles.className = 'skill-point-controls';

    const diminuir = document.createElement('button');
    diminuir.type = 'button';
    diminuir.className = 'skill-point-button';
    diminuir.textContent = '−';
    diminuir.setAttribute('aria-label', `Remover 5 pontos de ${nome}`);
    diminuir.disabled = somenteLeitura || valorTreinamento <= bonusPP;

    const aumentar = document.createElement('button');
    aumentar.type = 'button';
    aumentar.className = 'skill-point-button';
    aumentar.textContent = '+';
    aumentar.setAttribute('aria-label', `Adicionar 5 pontos a ${nome}`);
    aumentar.dataset.trainingBonus = String(valorTreinamento - bonusPP);
    aumentar.dataset.readOnly = String(somenteLeitura);

    const ajustarTreinamento = variacao => {
      const novoValor = bonusPP + Math.max(
        0,
        Math.min(bonusMaximoTreinamento(nexFicha(personagem)), valorTreinamento - bonusPP + variacao)
      );
      if (somenteLeitura || novoValor === valorTreinamento) return;
      if (!fichaUsaRegrasAntigas(personagem) && valorTreinamento === bonusPP && novoValor > bonusPP) {
        const basePersonagem = valoresComPP(personagem, -1);
        const total = Object.values(basePersonagem.pericias || {}).filter(valor => Number(valor) >= 5).length;
        const limite = limitePericiasDisponiveis(personagem.classeBase, basePersonagem.atributos?.int, personagem.origem);
        if (total >= limite) {
          alert('Limite de perícias treinadas da classe atingido. Verifique as perícias adicionais recebidas pela origem com o mestre.');
          return;
        }
      }

      atualizarPersonagem(registro => {
        registro.pericias = {
          ...registro.pericias,
          [nome]: novoValor
        };
      });

      valorTreinamento = novoValor;
      bonus.textContent = '+' + valorTreinamento;
      nivel.textContent = nomeTreinamento(valorTreinamento);
      aumentar.dataset.trainingBonus = String(valorTreinamento - bonusPP);
      diminuir.disabled = valorTreinamento <= bonusPP;
      atualizarLimitesTreinamento(nexFicha(personagem));
    };

    diminuir.addEventListener('click', () => ajustarTreinamento(-5));
    aumentar.addEventListener('click', () => ajustarTreinamento(5));

    controles.append(diminuir, valorExibido, aumentar);
    linha.append(rolarPericia, controles);
    rolarPericia.addEventListener('click', () => rolarTesteFicha({
      nome: atributo,
      sigla: atributo,
      valor: personagem.atributos?.[atributoFichaPorSigla(atributo, personagem)]
    }, valorTreinamento, nome));
    areaPericias.append(linha);
  });
  atualizarLimitesTreinamento(nexFicha(personagem));

  atualizarCatalogoArmasInventario(personagem);
  mostrarInventario(personagem);

  $('ficha-historia').textContent =
    personagem.historia || 'História ainda não registrada.';
  const editorHistoria=$('ficha-historia-editor');
  editorHistoria.hidden=somenteLeitura;
  if(editorHistoria.dataset.ficha!==personagem.id||!editorHistoria.open){
    editorHistoria.open=false;
    editorHistoria.dataset.ficha=personagem.id;
    $('ficha-historia-texto').value=personagem.historia||'';
    $('ficha-historia-status').textContent='';
  }

  $('habilidades-aba-especialidade').textContent = personagem.classe || 'Habilidades';
  renderizarHabilidades(habilidadesDaFicha(personagem));

  mostrarAtaques(personagem);
  preencherResumoFicha(personagem,somenteLeitura);
  selecionarAba(abaDeRetorno);
  $('ficha-caminho-nome').textContent = personagem.titulo || 'INVESTIGADOR';
  $('ficha-acesso-label').textContent = somenteLeitura ? '◈ ACESSO DE LEITURA' : '◈ FICHA EDITÁVEL';
  renderizarMenuLateralFicha(personagem.id);
  atualizarBotoesDeRecursosFicha();
  abrirTela('tela-ficha');
}

function renderizarHabilidades(habilidades) {
  const area = $('ficha-habilidades');
  area.replaceChildren();

  const lista = Array.isArray(habilidades)
    ? habilidades
    : typeof habilidades === 'string'
      ? habilidades.split(/\r?\n/)
      : [];
  const habilidadesValidas = lista
    .map(habilidade => String(habilidade).trim())
    .filter(Boolean);

  if (!habilidadesValidas.length) {
    const vazio = document.createElement('p');
    vazio.className = 'special-abilities-empty';
    vazio.textContent = 'Nenhuma habilidade especial cadastrada.';
    area.append(vazio);
    return;
  }

  habilidadesValidas.forEach((habilidade, indice) => {
    const cartao = document.createElement('article');
    cartao.className = 'special-ability-card';

    const numero = document.createElement('span');
    numero.className = 'special-ability-number';
    numero.textContent = String(indice + 1).padStart(2, '0');

    const descricao = document.createElement('p');
    const separador = habilidade.indexOf(' — ');
    if (separador > 0) {
      const conteudo = document.createElement('div');
      const titulo = document.createElement('h4');
      titulo.textContent = habilidade.slice(0, separador);
      descricao.textContent = habilidade.slice(separador + 3);
      conteudo.append(titulo, descricao);
      cartao.append(numero, conteudo);
    } else {
      descricao.textContent = habilidade;
      cartao.append(numero, descricao);
    }
    area.append(cartao);
  });
}

/* ==========================================
   ATUALIZAR PV, PE E SAN
========================================== */

function atualizarPersonagem(funcao) {
  const registros = carregar('personagens');

  const personagem = campanhaCompartilhada.fichas.find(item => item.id === personagemAberto) ||
    registros.find(item => item.id === personagemAberto);

  if (!personagem) return;
  const fichaCompartilhada = campanhaCompartilhada.fichas.find(item => item.id === personagem.id);
  if (fichaCompartilhada && campanhaCompartilhada.papel !== 'mestre' &&
      !(campanhaCompartilhada.papel === 'jogador' && fichaCompartilhada.tipo === 'pj' && fichaCompartilhada.ownerUid === auth.currentUser?.uid)) return;

  funcao(personagem);

    if (campanhaCompartilhada.fichas.some(item => item.id === personagem.id)) {
    salvarFichaCompartilhada(personagem).catch(erro => {
      console.error('Não foi possível atualizar a ficha compartilhada.', erro);
      alert('A ficha não foi atualizada na campanha. Verifique a conexão.');
    });
  } else {
    if (salvar('personagens', registros)) {
      atualizarPainelMestre();
    }
  }
}

[
  ['pv', 'pvAtual'],
  ['pe', 'peAtual'],
  ['san', 'sanAtual']
].forEach(([chave, atualChave]) => {
  $(chave + '-atual').addEventListener('change', () => {
    const input = $(chave + '-atual');
    const maximo = Number($(chave + '-max').textContent);

    const numero = Math.max(
      0,
      Math.min(maximo, Number(input.value) || 0)
    );

    input.value = numero;

    atualizarBotoesDeRecursosFicha();
    renderizarMenuLateralFicha(personagemAberto);

    $(chave + '-bar').style.width =
      (maximo ? numero / maximo * 100 : 0) + '%';

    atualizarPersonagem(personagem => {
      personagem[atualChave] = numero;
    });
  });
});

$('relacao-diminuir').addEventListener('click', () => {
  atualizarPersonagem(personagem => {
    personagem.relacao = Math.max(0, (Number(personagem.relacao) || 0) - 1);
    $('relacao-atual').textContent = String(personagem.relacao);
    $('relacao-diminuir').disabled = personagem.relacao === 0;
  });
});

$('relacao-aumentar').addEventListener('click', () => {
  atualizarPersonagem(personagem => {
    personagem.relacao = Math.max(0, Number(personagem.relacao) || 0) + 1;
    $('relacao-atual').textContent = String(personagem.relacao);
    $('relacao-diminuir').disabled = false;
  });
});

/* ==========================================
   ABAS DA FICHA
========================================== */

$('sheet-mobile-roster-toggle').onclick = evento => {
  const botao = evento.currentTarget;
  const abrir = botao.getAttribute('aria-expanded') !== 'true';
  botao.setAttribute('aria-expanded', String(abrir));
  $('sheet-roster').classList.toggle('mobile-roster-open', abrir);
};
function selecionarAba(aba) {
  if (aba === 'progressao') progressao.ficha();
  document.querySelectorAll('.sheet-tab').forEach(botao => {
    const selecionada = botao.dataset.aba === aba;
    botao.classList.toggle('active', selecionada);
    botao.setAttribute('aria-selected', String(selecionada));
    botao.tabIndex = selecionada ? 0 : -1;
  });

  document.querySelectorAll('.sheet-page').forEach(pagina => {
    pagina.hidden = pagina.id !== `aba-${aba}`;
  });
}

document.querySelectorAll('.sheet-tab').forEach(botao => {
  botao.onclick = () => selecionarAba(botao.dataset.aba);
  botao.addEventListener('keydown', evento => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return;
    evento.preventDefault();
    const abas = [...document.querySelectorAll('.sheet-tab')].filter(item => item.getClientRects().length);
    if (!abas.length) return;
    const indice = abas.indexOf(botao);
    const destino = evento.key === 'Home'
      ? abas[0]
      : evento.key === 'End'
        ? abas[abas.length - 1]
        : abas[(indice + (evento.key === 'ArrowRight' ? 1 : -1) + abas.length) % abas.length];
    selecionarAba(destino.dataset.aba);
    destino.focus();
  });
});

/* ==========================================
   ATAQUES
========================================== */

function mostrarAtaques(personagem) {
  const area = $('lista-ataques');
  area.replaceChildren();

  const ataques = Array.isArray(personagem.ataques)
    ? personagem.ataques
    : [];

  if (!ataques.length) {
    const mensagem = document.createElement('p');
    mensagem.className = 'muted';
    mensagem.textContent = 'Nenhum ataque registrado.';
    area.append(mensagem);
  }

  ataques.forEach((ataque, indice) => {
    const cartao = document.createElement('div');
    cartao.className = 'attack-card';

    const nome = document.createElement('strong');
    nome.textContent = ataque.nome;

    const detalhes = document.createElement('small');
    detalhes.textContent =
      `Dano: ${ataque.dano} · Crítico: ${ataque.critico}`;

    cartao.append(nome, detalhes);
    if (ataque.habilidade) {
      const habilidade = document.createElement('p');
      habilidade.className = 'cs-attack-ability';
      habilidade.textContent = '✦ Habilidade especial (regra da casa): ' + ataque.habilidade;
      cartao.append(habilidade);
    }
    const custoPE = Number.isInteger(Number(ataque.custoPE)) && Number(ataque.custoPE) >= 0
      ? Number(ataque.custoPE)
      : (/\b1\s*PE\b/i.test(ataque.habilidade || '') ? 1 : 0);
    const podeEditarAtaque = !campanhaCompartilhada.fichas.some(item => item.id === personagemAberto)
      || campanhaCompartilhada.papel === 'mestre';
    if (ataque.habilidade && custoPE > 0) {
      const recurso = document.createElement('div');
      recurso.className = 'cs-attack-pe-actions';
      const peAtual = Math.max(0, Number(personagem.peAtual ?? personagem.pe ?? 0) || 0);
      const indicador = document.createElement('span');
      indicador.textContent = 'PE: ' + peAtual + ' · Custo: ' + custoPE;
      recurso.append(indicador);
      if (podeEditarAtaque) {
        const usar = botao('✦ USAR HABILIDADE (−' + custoPE + ' PE)', () => {
          let descontou = false;
          atualizarPersonagem(ficha => {
            const disponivel = Math.max(0, Number(ficha.peAtual ?? ficha.pe ?? 0) || 0);
            if (disponivel < custoPE) return;
            ficha.peAtual = disponivel - custoPE;
            descontou = true;
          });
          if (!descontou) {
            alert('PE insuficiente para usar esta habilidade.');
            return;
          }
          abrirFicha(personagemAberto);
          selecionarAba('combate');
        });
        usar.classList.add('cs-attack-pe-button');
        usar.disabled = peAtual < custoPE;
        usar.title = usar.disabled ? 'PE insuficiente' : 'Descontar PE da ficha';
        recurso.append(usar);
      }
      cartao.append(recurso);
    }
    if (
      !campanhaCompartilhada.fichas.some(item => item.id === personagemAberto) ||
      campanhaCompartilhada.papel === 'mestre'
    ) {
      cartao.append(botao('Remover', () => {
        atualizarPersonagem(personagem => {
          personagem.ataques.splice(indice, 1);
        });

        abrirFicha(personagemAberto);
      }));
    }

    area.append(cartao);
  });
}

const armasSolicitadas = {
  bengala: {
    nome: 'Bengala-florete',
    dano: '1d6',
    critico: '18',
    nota: 'Adaptação do florete do livro: arma ágil, corte, categoria I, 1 espaço. O disfarce de bengala é narrativo.',
    habilidade: 'Estocada Precisa (regra da casa): uma vez por cena, antes de atacar com esta arma, gaste 1 PE para receber +2 no teste de ataque.',
    custoPE: 1
  },
  garras: {
    nome: 'Luva com Garras',
    dano: '1d6',
    critico: '20',
    nota: 'Regra da casa sugerida: corpo a corpo, corte, 1 espaço. Não é uma arma da tabela oficial; mestre pode alterar.',
    habilidade: 'Garras Afiadas (regra da casa): uma vez por cena, após acertar um ataque com esta arma, gaste 1 PE para causar +2 pontos de dano.',
    custoPE: 1
  },
  bisturi: {
    nome: 'Bisturi',
    dano: '1d4',
    critico: '20',
    nota: 'Regra da casa: arma leve de corpo a corpo, dano de corte, 1 espaço. Os valores não são uma ficha oficial de bisturi do livro e podem ser alterados pelo mestre.',
    habilidade: 'Corte Preciso (regra da casa): uma vez por cena, antes de atacar com o bisturi, gaste 1 PE para receber +2 no teste de ataque. Não acumula com outros bônus da mesma habilidade.',
    custoPE: 1
  }
};
$('arma-modelo').addEventListener('change', () => {
  const arma = armasSolicitadas[$('arma-modelo').value];
  if (!arma) {
    $('arma-modelo-regra').textContent = 'Selecione uma arma para preencher o ataque ou cadastre um ataque personalizado.';
    return;
  }
  $('ataque-nome').value = arma.nome;
  $('ataque-dano').value = arma.dano;
  $('ataque-critico').value = arma.critico;
  $('ataque-habilidade').value = arma.habilidade;
  $('ataque-custo-pe').value = arma.custoPE;
  $('arma-modelo-regra').textContent = arma.nota;
});

$('form-ataque').onsubmit = e => {
  e.preventDefault();

  const nome = $('ataque-nome').value.trim();
  const dano = $('ataque-dano').value.trim();
  const critico = $('ataque-critico').value.trim();
  const habilidade = $('ataque-habilidade').value.trim();
  const custoPE = Math.max(0, Math.min(99, Math.trunc(Number($('ataque-custo-pe').value) || 0)));

  if (!nome || !dano || !critico) return;

  atualizarPersonagem(personagem => {
    if (!Array.isArray(personagem.ataques)) {
      personagem.ataques = [];
    }

    personagem.ataques.push({
      nome,
      dano,
      critico,
      habilidade,
      custoPE
    });
  });

  $('form-ataque').reset();
  $('ataque-custo-pe').value = 0;
  $('arma-modelo').value = '';
  $('arma-modelo-regra').textContent = 'Selecione uma arma para preencher o ataque ou cadastre um ataque personalizado.';
  abrirFicha(personagemAberto);
};

/* ==========================================
   INVENTÁRIO
========================================== */

function capacidadeInventario(personagem) {
  if (!personagem) return null;
  const jogador = (personagem.tipo || 'pj') === 'pj';
  if (!jogador && personagem.regraCarga !== 'unidades-forca') return null;
  return Math.max(1, Number(personagem.atributos?.for) || 1) * 5;
}

function unidadesInventario(personagem) {
  return (Array.isArray(personagem?.inventario) ? personagem.inventario : [])
    .reduce((total, item) => total + Math.max(1, Number(item?.quantidade) || 1), 0);
}

function atualizarCatalogoArmasInventario(personagem) {
  const catalogo = $('inventario-catalogo');
  if (!catalogo) return;
  catalogo.querySelector('optgroup[data-armas-personagem]')?.remove();

  const ataques = Array.isArray(personagem?.ataques) ? personagem.ataques : [];
  if (!ataques.length) return;

  const grupo = document.createElement('optgroup');
  grupo.label = 'Armas e ataques deste investigador';
  grupo.dataset.armasPersonagem = 'true';

  ataques.forEach(ataque => {
    const nome = String(ataque?.nome || '').trim();
    if (!nome) return;
    const opcao = document.createElement('option');
    opcao.value = nome;
    opcao.textContent = nome + (ataque.dano ? ' · ' + ataque.dano : '');
    grupo.append(opcao);
  });

  if (grupo.children.length) catalogo.append(grupo);
}

function mostrarInventario(personagem) {
  const area = $('lista-inventario');
  area.replaceChildren();

  const itens = Array.isArray(personagem.inventario) ? personagem.inventario : [];
  const total = unidadesInventario(personagem);
  const limite = capacidadeInventario(personagem);
  $('inventario-contador').textContent = itens.length === 1
    ? '1 tipo de item · ' + total + ' unidade' + (total === 1 ? '' : 's')
    : itens.length + ' tipos de itens · ' + total + ' unidades';
  if (limite !== null) {
    $('inventario-contador').textContent += ' · Carga: ' + total + '/' + limite
      + (total > limite ? ' · Acima do limite: remova itens.' : ' · Livres: ' + (limite - total))
      + ' · 5 por ponto de Força (mínimo 5); cada unidade ocupa 1.';
  }
  $('inventario-contador').title = limite === null ? ''
    : 'Carga simplificada: 5 unidades por ponto de Força (mínimo 5). Cada unidade de item ocupa 1; inclui armas e itens equipados.';


  if (!itens.length) {
    const vazio = document.createElement('div');
    vazio.className = 'cs-inventory-empty';
    const simbolo = document.createElement('span');
    simbolo.className = 'cs-inventory-empty-icon';
    simbolo.textContent = '▤';
    const titulo = document.createElement('strong');
    titulo.textContent = 'Inventário vazio';
    const descricao = document.createElement('p');
    descricao.textContent = 'Os equipamentos deste investigador aparecerão aqui quando forem adicionados.';
    vazio.append(simbolo, titulo, descricao);
    area.append(vazio);
    return;
  }

  const podeEditar = !campanhaCompartilhada.fichas.some(f => f.id === personagemAberto)
    || campanhaCompartilhada.papel === 'mestre';

  itens.forEach((item, indice) => {
    const cartao = document.createElement('article');
    cartao.className = 'inventory-item';
    const icone = document.createElement('span');
    icone.className = 'cs-inventory-item-icon';
    icone.textContent = '▤';

    const detalhes = document.createElement('div');
    detalhes.className = 'cs-inventory-item-info';
    const nome = document.createElement('strong');
    nome.textContent = item.nome || 'Item sem nome';
    const quantidade = document.createElement('span');
    quantidade.className = 'inventory-quantity';
    quantidade.textContent = 'QUANTIDADE · ' + (item.quantidade ?? 1)
      + (limite === null ? '' : ' · CARGA · ' + Math.max(1, Number(item.quantidade) || 1));
    detalhes.append(nome, quantidade);
    if (item.observacoes) {
      const observacoes = document.createElement('p');
      observacoes.textContent = item.observacoes;
      detalhes.append(observacoes);
    }
    cartao.append(icone, detalhes);

    if (podeEditar) {
      const remover = botao('REMOVER', () => {
        atualizarPersonagem(personagemAtual => {
          if (!Array.isArray(personagemAtual.inventario)) personagemAtual.inventario = [];
          personagemAtual.inventario.splice(indice, 1);
        });
        abrirFicha(personagemAberto);
        selecionarAba('inventario');
      });
      remover.classList.add('cs-inventory-remove');
      remover.setAttribute('aria-label', 'Remover ' + (item.nome || 'item') + ' do inventário');
      cartao.append(remover);
    }
    area.append(cartao);
  });
}

$('inventario-catalogo').addEventListener('change', () => {
  const selecionado = $('inventario-catalogo').value;
  if (selecionado) {
    $('item-nome').value = selecionado;
    $('item-quantidade').value = 1;
    if (selecionado === 'Kit de investigação completo') {
      $('item-observacoes').value = "Kit de investigação completo — conteúdo: lanterna; lanterna UV; lupa; câmera fotográfica; gravador de áudio; bloco de anotações; canetas; luvas descartáveis; sacos para coleta de evidências; etiquetas de identificação; pinça; fita métrica; kit de coleta de vestígios; máscara de proteção.";
    }
  }
});

$('form-inventario').onsubmit = e => {
  e.preventDefault();

  const nome = $('item-nome').value.trim();
  const quantidade = Number($('item-quantidade').value);
  const observacoes = $('item-observacoes').value.trim();

  if (!nome || !Number.isInteger(quantidade) || quantidade < 1) {
    alert('Informe o nome do item e uma quantidade inteira maior que zero.');
    return;
  }

  const ficha = campanhaCompartilhada.fichas.find(item => item.id === personagemAberto)
    || carregar('personagens').find(item => item.id === personagemAberto);
  if (!ficha) return;
  const limite = capacidadeInventario(ficha);
  if (limite !== null && unidadesInventario(ficha) + quantidade > limite) {
    alert('Limite de carga: ' + limite + ' unidades. Espaço disponível: '
      + Math.max(0, limite - unidadesInventario(ficha)) + '. Remova itens ou reduza a quantidade.');
    return;
  }

  atualizarPersonagem(personagem => {
    if (!Array.isArray(personagem.inventario)) {
      personagem.inventario = [];
    }

    personagem.inventario.push({ nome, quantidade, observacoes });
  });

  $('form-inventario').reset();
  $('inventario-catalogo').value = '';
  $('item-quantidade').value = 1;
  abrirFicha(personagemAberto);
  selecionarAba('inventario');
};

/* ==========================================
   CASOS
========================================== */

const caseImagesDbName = 'codigo-sombrio-case-images';
let caseImagesDbPromise;
let caseExistingImages = [];
let casePendingImages = [];
const caseRemovedImages = new Set();
const caseImageUrls = new Set();
const casePreviewUrls = new Set();

function abrirBancoImagensCaso() {
  if (!('indexedDB' in window)) return Promise.reject(Error('Este navegador não permite salvar imagens localmente.'));
  if (!caseImagesDbPromise) caseImagesDbPromise = new Promise((resolve,reject) => {
    const request=indexedDB.open(caseImagesDbName,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('dossiers'))request.result.createObjectStore('dossiers',{keyPath:'caseId'});};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||Error('Não foi possível abrir o espaço para imagens.'));
  });
  return caseImagesDbPromise;
}
async function obterImagensCaso(caseId) {
  if(!caseId)return [];
  const db=await abrirBancoImagensCaso();
  return new Promise((resolve,reject)=>{const request=db.transaction('dossiers').objectStore('dossiers').get(caseId);request.onsuccess=()=>resolve(request.result?.images||[]);request.onerror=()=>reject(request.error||Error('Não foi possível carregar as imagens.'));});
}
async function salvarImagensCaso(caseId,images) {
  const db=await abrirBancoImagensCaso();
  return new Promise((resolve,reject)=>{const tx=db.transaction('dossiers','readwrite'),store=tx.objectStore('dossiers');if(images.length)store.put({caseId,images});else store.delete(caseId);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Não foi possível salvar as imagens.'));tx.onabort=()=>reject(tx.error||Error('O salvamento das imagens foi cancelado.'));});
}
function limparUrlsImagensCaso(){caseImageUrls.forEach(url=>URL.revokeObjectURL(url));caseImageUrls.clear();}
function urlImagemCaso(blob){const url=URL.createObjectURL(blob);caseImageUrls.add(url);return url;}
async function comprimirImagemCaso(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Escolha uma imagem JPG, PNG ou WebP.');
  if(file.size>15*1024*1024)throw Error('Cada imagem precisa ter menos de 15 MB.');
  const bitmap=await createImageBitmap(file),max=1600,scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
  if(!blob)throw Error('Não foi possível preparar esta imagem.');
  return {id:id(),name:file.name,type:blob.type,blob};
}
function renderizarPreviaImagensCaso() {
  const root=$('case-images-preview');if(!root)return;casePreviewUrls.forEach(url=>URL.revokeObjectURL(url));casePreviewUrls.clear();root.replaceChildren();
  const kept=caseExistingImages.filter(image=>!caseRemovedImages.has(image.id));
  const all=[...kept.map(image=>({...image,existing:true})),...casePendingImages.map(image=>({...image,existing:false}))];
  if(!all.length){root.hidden=true;return;}root.hidden=false;
  const heading=document.createElement('p');heading.className='case-image-count';heading.textContent=all.length+' de 5 imagens selecionadas';root.append(heading);
  const grid=document.createElement('div');grid.className='case-image-grid';
  all.forEach(image=>{const item=document.createElement('div');item.className='case-image-item';const img=document.createElement('img');img.src=URL.createObjectURL(image.blob);casePreviewUrls.add(img.src);img.alt=image.name;const remove=document.createElement('button');remove.type='button';remove.className='case-image-remove';remove.textContent='Remover';remove.setAttribute('aria-label','Remover '+image.name);remove.onclick=()=>{if(image.existing)caseRemovedImages.add(image.id);else casePendingImages=casePendingImages.filter(current=>current.id!==image.id);renderizarPreviaImagensCaso();};const name=document.createElement('span');name.textContent=image.name;item.append(img,remove,name);grid.append(item);});root.append(grid);
}
async function adicionarImagensCaso(files) {
  const chosen=Array.from(files||[]);if(!chosen.length)return;
  for(const file of chosen){const current=caseExistingImages.filter(image=>!caseRemovedImages.has(image.id)).length+casePendingImages.length;if(current>=5){$('case-feedback').textContent='O dossiê aceita até 5 imagens.';break;}try{casePendingImages.push(await comprimirImagemCaso(file));$('case-feedback').textContent='Imagem preparada para o dossiê.';}catch(error){$('case-feedback').textContent=error.message||'Não foi possível adicionar esta imagem.';}}
  $('case-images-input').value='';renderizarPreviaImagensCaso();
}
function abrirImagemCaso(image,name){const dialog=$('case-image-viewer'),img=$('case-image-full');img.src=urlImagemCaso(image);img.alt=name||'Imagem do dossiê';$('case-image-caption').textContent=name||'';if(!dialog.open)dialog.showModal();}

async function abrirEditorCaso(caso = {}) {
  $('form-caso').reset();
  $('case-edit-id').value = caso.id || '';
  $('caso-titulo').value = caso.titulo || '';
  $('case-status').value = caso.status || 'andamento';
  $('caso-descricao').value = caso.descricao || '';
  $('case-feedback').textContent = '';
  caseExistingImages=[];casePendingImages=[];caseRemovedImages.clear();renderizarPreviaImagensCaso();
  $('case-editor').open = true;
  if(caso.id){try{caseExistingImages=await obterImagensCaso(caso.id);}catch(error){$('case-feedback').textContent=error.message||'Não foi possível carregar as imagens salvas.';}renderizarPreviaImagensCaso();}
  $('caso-titulo').focus();
}
function renderizarCasos() {
  const root = $('lista-casos'); limparUrlsImagensCaso();root.replaceChildren();
  const term = $('case-search').value.trim().toLocaleLowerCase('pt-BR');
  const filtroEstado = $('case-status-filter').value;
  const ordem = $('case-sort').value;
  const todos = carregar('casos');
  const rotulosEstado = { andamento:'Em andamento', resolvido:'Resolvido', arquivado:'Arquivado' };
  const casos = todos.map((caso,index)=>({caso,index})).filter(({caso})=>{
    const busca=[caso.titulo,caso.descricao].join(' ').toLocaleLowerCase('pt-BR').includes(term);
    const estado=caso.status||'andamento';
    return busca&&(filtroEstado==='todos'||estado===filtroEstado);
  });
  casos.sort((a,b)=>ordem==='antigos'?a.index-b.index:ordem==='alfabetica'?(a.caso.titulo||'').localeCompare(b.caso.titulo||'','pt-BR',{sensitivity:'base'}):b.index-a.index);
  $('case-counter').textContent = `${casos.length} ${casos.length===1?'dossiê':'dossiês'} · ${todos.length} no total`;
  const make = (tag,text,cls) => {const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
  if (!casos.length) {
    const empty = make('div','', 'cases-empty');
    empty.append(make('span','◇'),make('h3',term?'Nenhum dossiê encontrado':'A próxima investigação começa aqui'),make('p',term?'Tente buscar outra palavra do caso ou das pistas.':'Crie um caso para reunir os acontecimentos e registrar cada evidência.'));
    root.append(empty);return;
  }
  casos.forEach(({caso,index}) => {
    const card=make('article','', 'case-dossier-card');
    const top=make('div','', 'case-dossier-top');const estado=caso.status||'andamento';top.append(make('span','DOSSIÊ '+String(index+1).padStart(3,'0')),make('span',rotulosEstado[estado]||rotulosEstado.andamento,'case-status-chip case-status-'+estado),make('small','PRIVADO'));
    card.append(top,make('h3',caso.titulo||'Caso sem título'));
    const body=make('details','', 'case-evidence');body.append(make('summary','Descrição e pistas'),make('p',caso.descricao||'Sem detalhes registrados.'));body.open=casos.length===1;card.append(body);
    obterImagensCaso(caso.id).then(images=>{if(!images.length||!card.isConnected)return;const gallery=make('details','','case-image-gallery');gallery.append(make('summary','Ver imagens do dossiê ('+images.length+')'));const grid=make('div','','case-image-gallery-grid');images.forEach(image=>{const button=make('button','','case-photo-button');button.type='button';button.setAttribute('aria-label','Ampliar '+image.name);const img=document.createElement('img');img.src=urlImagemCaso(image.blob);img.alt=image.name;button.append(img);button.onclick=()=>abrirImagemCaso(image.blob,image.name);grid.append(button);});gallery.append(grid);card.insertBefore(gallery,card.lastChild);}).catch(()=>{});
    const actions=make('div','', 'case-dossier-actions');const edit=make('button','Editar dossiê');edit.type='button';edit.onclick=()=>abrirEditorCaso(caso);
    const remove=make('button','Excluir','case-delete');remove.type='button';remove.onclick=()=>{
      if(!confirm('Excluir o caso “'+(caso.titulo||'Sem título')+'”?'))return;
      salvarImagensCaso(caso.id,[]).catch(()=>{});
      if(salvar('casos',carregar('casos').filter(c=>c.id!==caso.id))){renderizarCasos();atualizarPainelMestre();}
    };actions.append(edit,remove);card.append(actions);root.append(card);
  });
}
$('case-search').addEventListener('input',renderizarCasos);
$('case-status-filter').addEventListener('change',renderizarCasos);
$('case-sort').addEventListener('change',renderizarCasos);
$('case-new').onclick=()=>abrirEditorCaso();
$('case-cancel').onclick=()=>{ $('form-caso').reset();$('case-edit-id').value='';$('case-editor').open=false;caseExistingImages=[];casePendingImages=[];caseRemovedImages.clear();renderizarPreviaImagensCaso(); };
$('case-images-choose').onclick=()=> $('case-images-input').click();
$('case-images-input').onchange=e=>adicionarImagensCaso(e.target.files);
const caseImageDrop=$('case-image-drop');
caseImageDrop.addEventListener('dragover',e=>{e.preventDefault();caseImageDrop.classList.add('is-dragging');});
caseImageDrop.addEventListener('dragleave',()=>caseImageDrop.classList.remove('is-dragging'));
caseImageDrop.addEventListener('drop',e=>{e.preventDefault();caseImageDrop.classList.remove('is-dragging');adicionarImagensCaso(e.dataTransfer.files);});
$('case-image-close').onclick=()=>$('case-image-viewer').close();
$('form-caso').onsubmit = async e => {
  e.preventDefault();
  const titulo=$('caso-titulo').value.trim(),descricao=$('caso-descricao').value.trim();
  if(!titulo||!descricao)return;
  const registros=carregar('casos');const editId=$('case-edit-id').value,caseId=editId||id();
  const anterior=registros.find(c=>c.id===editId);
  const caso={...anterior,id:caseId,titulo,descricao,status:$('case-status').value||'andamento'};
  const imagens=[...caseExistingImages.filter(image=>!caseRemovedImages.has(image.id)),...casePendingImages];
  $('case-feedback').textContent='Salvando dossiê e imagens…';
  try{if(imagens.length||caseExistingImages.length)await salvarImagensCaso(caseId,imagens);}catch(error){$('case-feedback').textContent=error.message||'Não foi possível salvar as imagens. Tente novamente.';return;}
  const indice=registros.findIndex(c=>c.id===caso.id);
  if(indice>=0)registros[indice]=caso;else registros.push(caso);
  if(salvar('casos',registros)){
    $('form-caso').reset();$('case-edit-id').value='';$('case-editor').open=false;caseExistingImages=[];casePendingImages=[];caseRemovedImages.clear();renderizarPreviaImagensCaso();
    $('case-search').value='';$('case-status-filter').value='todos';$('case-sort').value='recentes';renderizarCasos();atualizarPainelMestre();
  }
};

/* ==========================================
   ANOTAÇÕES
========================================== */

$('form-anotacao').onsubmit = e => {
  e.preventDefault();

  const descricao = $('anotacao-texto').value.trim();

  if (!descricao) return;

  const registros = carregar('anotacoes');

  registros.push({
    id: id(),
    titulo: 'Anotação · ' + new Date().toLocaleString('pt-BR'),
    descricao
  });

  if (salvar('anotacoes', registros)) {
    $('form-anotacao').reset();
    mostrarRegistros('anotacoes', 'lista-anotacoes');
    atualizarPainelMestre();
  }
};

/* ==========================================
   ÁREA DO MESTRE
========================================== */

function mostrarCampanha() {
  const campanha = carregar('campanha')[0];

  $('campanha-nome').value = campanha?.titulo || '';
  $('campanha-descricao').value = campanha?.descricao || '';
  $('campanha-status').textContent = campanha
    ? 'Campanha salva neste perfil.'
    : '';
}

function fichasDaMesa() {
  const fichas = new Map();
  carregar('personagens').forEach(ficha => fichas.set(ficha.id, ficha));
  campanhaCompartilhada.fichas.forEach(ficha => fichas.set(ficha.id, ficha));
  return Array.from(fichas.values());
}

function criarRetratoMestre(ficha, classe = 'master-portrait') {
  const retrato = document.createElement('div');
  retrato.className = classe;

  if (ficha.imagem && imagemFichaPermitida(ficha.imagem)) {
    const imagem = document.createElement('img');
    imagem.src = ficha.imagem;
    imagem.alt = `Retrato de ${ficha.titulo || 'personagem'}`;
    imagem.loading = 'lazy';
    imagem.onerror = () => {
      retrato.replaceChildren();
      retrato.textContent = '♙';
    };
    retrato.append(imagem);
  } else {
    retrato.textContent = '♙';
  }

  return retrato;
}

function renderizarVisaoMesa() {
  const area = $('visao-mesa-personagens');
  area.replaceChildren();
  const personagens = fichasDaMesa().filter(ficha => ficha.tipo !== 'npc');

  if (!personagens.length) {
    const vazio = document.createElement('p');
    vazio.className = 'master-empty';
    vazio.textContent = 'As fichas dos investigadores aparecerão aqui.';
    area.append(vazio);
  } else {
    personagens.forEach(ficha => {
      const cartao = document.createElement('article');
      cartao.className = 'master-character-card';
      cartao.append(criarRetratoMestre(ficha));

      const nome = document.createElement('strong');
      nome.textContent = ficha.titulo || 'Investigador';
      const classe = document.createElement('span');
      classe.className = 'master-character-class';
      classe.textContent = ficha.classe || 'Investigador';
      const vida = document.createElement('span');
      vida.className = 'master-character-life';
      vida.textContent =
        `♥ ${ficha.pvAtual ?? ficha.pv ?? 20}/${ficha.pv ?? 20}`;

      const abrir = botao('ABRIR FICHA', () => abrirFicha(ficha.id), 'master-character-open');
      cartao.append(nome, classe, vida, abrir);
      area.append(cartao);
    });
  }

  const adicionar = document.createElement('button');
  adicionar.type = 'button';
  adicionar.className = 'master-add-character-tile';
  const simbolo = document.createElement('span');
  simbolo.setAttribute('aria-hidden', 'true');
  simbolo.textContent = '+';
  const rotulo = document.createElement('span');
  rotulo.textContent = 'Adicionar personagem';
  adicionar.append(simbolo, rotulo);
  adicionar.onclick = () => {
    abrirTela('tela-personagens');
    $('personagem-tipo').value = 'pj';
    $('form-personagem').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  area.append(adicionar);
}

function renderizarPainelNpcs() {
  const area = $('painel-npcs');
  area.replaceChildren();
  const npcs = fichasDaMesa().filter(ficha => ficha.tipo === 'npc');

  if (!npcs.length) {
    const vazio = document.createElement('p');
    vazio.className = 'master-empty';
    vazio.textContent = 'Nenhum NPC cadastrado nesta campanha.';
    area.append(vazio);
    return;
  }

  npcs.forEach(ficha => {
    const cartao = document.createElement('article');
    cartao.className = 'master-npc-row';
    cartao.append(criarRetratoMestre(ficha, 'master-npc-portrait'));

    const detalhes = document.createElement('div');
    const nome = document.createElement('strong');
    nome.textContent = ficha.titulo || 'NPC sem nome';
    const classe = document.createElement('small');
    classe.textContent = ficha.classe || 'Personagem não jogador';
    detalhes.append(nome, classe);

    const abrir = botao('ABRIR', () => abrirFicha(ficha.id), 'master-npc-open');
    cartao.append(detalhes, abrir);
    area.append(cartao);
  });
}

function renderizarAnotacoesMestra() {
  const area = $('painel-anotacoes');
  area.replaceChildren();
  const anotacoes = carregar('anotacoes').slice(-4).reverse();

  if (!anotacoes.length) {
    const vazio = document.createElement('p');
    vazio.className = 'master-empty';
    vazio.textContent = 'Suas pistas e ideias aparecerão aqui.';
    area.append(vazio);
    return;
  }

  anotacoes.forEach(anotacao => {
    const item = document.createElement('p');
    item.className = 'master-note-item';
    item.textContent = anotacao.descricao || anotacao.titulo || 'Anotação';
    area.append(item);
  });
}

function renderizarSeletorSessao() {
  const seletor = $('sessao-atual-seletor');
  const selecionada = seletor.value;
  const sessoes = carregar('sessoes');
  seletor.replaceChildren(new Option('Mesa livre · sem sessão cadastrada', ''));

  sessoes.forEach(sessao => {
    const status = sessao.status === 'andamento'
      ? 'Em andamento'
      : sessao.status === 'concluida'
        ? 'Concluída'
        : 'Planejada';
    seletor.append(new Option(
      `${sessao.codigo || 'Sem código'} · ${sessao.titulo || 'Sessão sem título'} · ${status}`,
      sessao.id
    ));
  });

  const proximaSelecionada = sessoes.some(sessao => sessao.id === selecionada)
    ? selecionada
    : (sessoes.find(sessao => sessao.status === 'andamento') || sessoes[0])?.id || '';
  seletor.value = proximaSelecionada;
  const sessaoAtual = sessoes.find(sessao => sessao.id === proximaSelecionada);
  const codigoAtual = $('sessao-codigo-atual');
  codigoAtual.hidden = !sessaoAtual;
  codigoAtual.textContent = sessaoAtual
    ? `CÓDIGO DA SESSÃO · ${sessaoAtual.codigo || 'INDISPONÍVEL'}`
    : '';
  $('iniciar-sessao-atual').disabled = false;
}

function renderizarOrdemIniciativa() {
  const lista = $('ordem-iniciativa');
  const personagens = fichasDaMesa();
  const rolar = $('rolar-iniciativa');
  lista.replaceChildren();
  rolar.disabled = personagens.length === 0;

  if (!personagens.length) {
    const vazio = document.createElement('li');
    vazio.className = 'master-empty';
    vazio.textContent = 'Crie ou compartilhe personagens para rolar a iniciativa.';
    lista.append(vazio);
    return;
  }

  if (!resultadosIniciativa) {
    const vazio = document.createElement('li');
    vazio.className = 'master-empty';
    vazio.textContent = 'A ordem aparecerá aqui depois da rolagem.';
    lista.append(vazio);
    return;
  }

  const fichasAtuais = new Map(personagens.map(personagem => [personagem.id, personagem]));
  resultadosIniciativa = resultadosIniciativa.filter(resultado =>
    fichasAtuais.has(resultado.id)
  );

  if (!resultadosIniciativa.length) {
    resultadosIniciativa = null;
    renderizarOrdemIniciativa();
    return;
  }

  resultadosIniciativa.forEach((resultado, indice) => {
    const linha = document.createElement('li');
    linha.className = 'initiative-result';

    const posicao = document.createElement('span');
    posicao.className = 'initiative-position';
    posicao.textContent = String(indice + 1).padStart(2, '0');

    const nome = document.createElement('strong');
    nome.textContent = resultado.nome;

    const conta = document.createElement('span');
    conta.className = 'initiative-calculation';
    conta.textContent =
      `AGL ${resultado.atributo ?? 1} · D20 [${(resultado.dados || [resultado.dado]).join(', ')}] ` +
      `→ ${resultado.dado} ${resultado.bonus >= 0 ? '+' : '−'} ${Math.abs(resultado.bonus)} = ${resultado.total}`;

    linha.append(posicao, nome, conta);
    lista.append(linha);
  });
}

let fichaMestreSelecionadaId = null;

function renderizarFichasJogadoresMestre() {
  const lista = $('master-players-list');
  const detalhe = $('master-dossier-detail');
  const campoBusca = $('master-players-search');
  const contador = $('master-players-count');
  if (!lista || !detalhe || !campoBusca || !contador) return;

  const busca = campoBusca.value.trim().toLocaleLowerCase('pt-BR');
  const fichas = fichasDaMesa()
    .filter(ficha => ficha.tipo !== 'npc')
    .sort((a, b) => String(a.titulo || '').localeCompare(String(b.titulo || ''), 'pt-BR'));
  const encontradas = fichas.filter(ficha =>
    (String(ficha.titulo || '') + ' ' + String(ficha.classe || '')).toLocaleLowerCase('pt-BR').includes(busca)
  );

  const criar = (tag, classe, texto) => {
    const elemento = document.createElement(tag);
    if (classe) elemento.className = classe;
    if (texto !== undefined) elemento.textContent = String(texto);
    return elemento;
  };

  contador.textContent = encontradas.length + ' de ' + fichas.length +
    ' investigador' + (fichas.length === 1 ? '' : 'es');
  lista.replaceChildren();
  detalhe.replaceChildren();

  if (!encontradas.length) {
    const mensagem = fichas.length
      ? 'Nenhum investigador corresponde à busca.'
      : campanhaCompartilhada.papel === 'mestre' && campanhaCompartilhada.codigo
        ? 'As fichas aparecerão aqui quando os jogadores criarem uma ficha na campanha ou escolherem “Enviar à campanha” na lista de personagens.'
        : 'Entre na campanha compartilhada para receber as fichas dos jogadores neste espaço.';
    lista.append(criar('p', 'master-dossier-sidebar-empty', fichas.length ? 'Sem resultados' : 'Aguardando fichas'));
    const vazio = criar('div', 'master-dossier-empty-state');
    vazio.append(
      criar('span', 'master-dossier-empty-icon', '♙'),
      criar('strong', '', fichas.length ? 'Nenhum resultado' : 'As fichas dos jogadores aparecerão aqui'),
      criar('p', '', mensagem)
    );
    detalhe.append(vazio);
    return;
  }

  if (!encontradas.some(ficha => ficha.id === fichaMestreSelecionadaId)) {
    fichaMestreSelecionadaId = encontradas[0].id;
  }

  encontradas.forEach(ficha => {
    const selecionada = ficha.id === fichaMestreSelecionadaId;
    const botaoJogador = criar('button', 'master-dossier-player' + (selecionada ? ' is-selected' : ''));
    botaoJogador.type = 'button';
    botaoJogador.setAttribute('aria-pressed', String(selecionada));
    botaoJogador.append(criarRetratoMestre(ficha, 'master-dossier-thumb'));
    const textos = criar('span', 'master-dossier-player-text');
    textos.append(
      criar('strong', '', ficha.titulo || 'Investigador'),
      criar('small', '', ficha.classe || 'Investigador')
    );
    const vida = ficha.pvAtual ?? ficha.pv;
    const pvMax = ficha.pv;
    if (vida !== undefined && pvMax !== undefined) {
      textos.append(criar('small', 'master-dossier-player-life', '♥ ' + vida + '/' + pvMax + ' PV'));
    }
    botaoJogador.append(textos, criar('span', 'master-dossier-chevron', '›'));
    botaoJogador.onclick = () => {
      fichaMestreSelecionadaId = ficha.id;
      renderizarFichasJogadoresMestre();
    };
    lista.append(botaoJogador);
  });

  const ficha = encontradas.find(item => item.id === fichaMestreSelecionadaId);
  if (!ficha) return;

  const topo = criar('div', 'master-dossier-hero');
  const retrato = criarRetratoMestre(ficha, 'master-dossier-portrait');
  const identidade = criar('div', 'master-dossier-identity');
  identidade.append(
    criar('span', 'master-dossier-kicker', 'DOSSIÊ DO INVESTIGADOR'),
    criar('h4', '', ficha.titulo || 'Investigador'),
    criar('p', '', (ficha.classe || 'Investigador') + (fichaUsaRegrasAntigas(ficha) ? ' · ficha antiga' : ' · ' + (ficha.classeBase || 'especialista') + ' · ' + (ficha.classeBase === 'sobrevivente' ? 'Estágio ' + (ficha.estagio || 1) : 'NEX ' + nexFicha(ficha) + '%')))
  );
  const defesa = criar('div', 'master-dossier-defense');
  defesa.append(criar('span', '', 'DEFESA'), criar('strong', '', ficha.defesa ?? '—'));
  topo.append(retrato, identidade, defesa);
  detalhe.append(topo);

  const recursos = criar('div', 'master-dossier-resources');
  for (const [rotulo, campo, campoAtual, cor] of [
    ['VIDA', 'pv', 'pvAtual', 'pv'],
    ['SANIDADE', 'san', 'sanAtual', 'san'],
    ['PONTOS DE ESFORÇO', 'pe', 'peAtual', 'pe']
  ]) {
    const maxRaw = ficha[campo];
    const atualRaw = ficha[campoAtual] ?? maxRaw;
    const max = Number(maxRaw);
    const atual = Number(atualRaw);
    const valido = maxRaw !== undefined && Number.isFinite(max) && max >= 0 && Number.isFinite(atual);
    const cartao = criar('div', 'master-dossier-resource resource-' + cor);
    cartao.append(
      criar('span', 'master-dossier-resource-label', rotulo),
      criar('strong', '', valido ? String(atualRaw) + ' / ' + String(maxRaw) : '—')
    );
    const barra = criar('div', 'master-dossier-track');
    const preenchimento = criar('span', '');
    preenchimento.style.width = valido && max > 0
      ? String(Math.max(0, Math.min(100, atual / max * 100))) + '%'
      : '0%';
    barra.append(preenchimento);
    cartao.append(barra);
    recursos.append(cartao);
  }
  detalhe.append(recursos);

  const conteudo = criar('div', 'master-dossier-columns');
  const atributos = criar('section', 'master-dossier-box');
  atributos.append(criar('h5', '', '◈ ATRIBUTOS'));
  const valores = criar('div', 'master-dossier-attributes');
  for (const [chave, nome, sigla] of (fichaUsaRegrasAntigas(ficha) ? atributosInfoLegado : atributosInfo)) {
    const item = criar('div', 'master-dossier-attribute');
    item.append(
      criar('span', '', sigla),
      criar('strong', '', ficha.atributos?.[chave] ?? '—')
    );
    item.title = nome;
    valores.append(item);
  }
  atributos.append(valores);

  const habilidades = criar('section', 'master-dossier-box');
  habilidades.append(criar('h5', '', '✦ HABILIDADES'));
  const listaHabilidades = habilidadesDaFicha(ficha);
  const habilidadesValidas = listaHabilidades.map(item => String(item).trim()).filter(Boolean);
  if (habilidadesValidas.length) {
    const itens = criar('ul', 'master-dossier-mini-list');
    habilidadesValidas.forEach(item => itens.append(criar('li', '', item)));
    habilidades.append(itens);
  } else {
    habilidades.append(criar('p', 'master-dossier-muted', 'Nenhuma habilidade cadastrada.'));
  }

  const inventario = criar('section', 'master-dossier-box master-dossier-inventory');
  inventario.append(criar('h5', '', '▤ INVENTÁRIO'));
  const itensInventario = Array.isArray(ficha.inventario) ? ficha.inventario : [];
  const capacidade = capacidadeInventario(ficha);
  if (capacidade !== null) inventario.append(criar('p', 'master-dossier-muted',
    'Carga: ' + unidadesInventario(ficha) + '/' + capacidade + ' unidades · 5 por ponto de Força.'));
  if (itensInventario.length) {
    const itens = criar('ul', 'master-dossier-mini-list');
    itensInventario.forEach(item => {
      const nome = typeof item === 'string' ? item : item?.nome || item?.titulo || 'Item sem nome';
      const quantidade = typeof item === 'object' && item !== null && Number(item.quantidade) > 1
        ? ' ×' + item.quantidade : '';
      itens.append(criar('li', '', String(nome) + quantidade));
    });
    inventario.append(itens);
  } else {
    inventario.append(criar('p', 'master-dossier-muted', 'Nenhum item no inventário.'));
  }
  conteudo.append(atributos, habilidades, inventario);
  detalhe.append(conteudo);

  if (ficha.historia && String(ficha.historia).trim()) {
    const historia = criar('section', 'master-dossier-story');
    historia.append(
      criar('h5', '', 'HISTÓRIA DO PERSONAGEM'),
      criar('p', '', ficha.historia)
    );
    detalhe.append(historia);
  }

  const rodape = criar('div', 'master-dossier-actions');
  const abrir = criar('button', 'primary master-dossier-open', '▤ VER FICHA COMPLETA');
  abrir.type = 'button';
  abrir.onclick = () => abrirFicha(ficha.id);
  rodape.append(abrir);
  detalhe.append(rodape);
}

 $('master-players-refresh').onclick = async () => {
  const botao = $('master-players-refresh');
  const textoOriginal = botao.textContent;
  const contador = $('master-players-count');
  botao.disabled = true;
  botao.textContent = '↻ ATUALIZANDO…';
  try {
    if (campanhaCompartilhada.codigo) {
      let consulta = supabase.from('campaign_characters')
        .select('id,data,tipo,owner_uid')
        .eq('campaign_id', campanhaCompartilhada.codigo);
      if (campanhaCompartilhada.papel === 'jogador') consulta = consulta.eq('tipo', 'pj');
      const { data, error } = await consulta;
      if (error) throw error;
      campanhaCompartilhada.fichas = (data || []).map(linha => ({
        ...linha.data,
        id: linha.id,
        tipo: linha.tipo,
        ...(linha.owner_uid ? { ownerUid: linha.owner_uid } : {})
      }));
      guardarCacheFichas(campanhaCompartilhada.codigo, campanhaCompartilhada.fichas);
      mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);
    } else {
      renderizarFichasJogadoresMestre();
    }
    if (contador && !campanhaCompartilhada.fichas.length && campanhaCompartilhada.codigo) {
      contador.textContent = 'Nenhuma ficha compartilhada ainda';
    }
  } catch (erro) {
    console.error('Não foi possível atualizar as fichas dos jogadores.', erro);
    if (contador) contador.textContent = 'Não foi possível atualizar. Verifique a conexão da campanha.';
    renderizarFichasJogadoresMestre();
  } finally {
    botao.disabled = false;
    botao.textContent = textoOriginal;
  }
};
$('master-open-player-dossier').onclick = () => {
  abrirTela('tela-personagens');
  mostrarAreaPersonagens('fichas');
  renderizarGaleriaFichas();
};
$('master-players-search').addEventListener('input', renderizarFichasJogadoresMestre);


/* Gerenciador de combate: estado local, fichas originais preservadas */
const csCmKey = () => chave('gerenciador-combate');
let csCm = {items:[],round:1,turn:0,selected:null,log:[]};
let csCmLoadedFor = null;
function csCmLoad() {
  if (!auth.currentUser) return;
  const key = csCmKey();
  if (csCmLoadedFor === key) return;
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null');
    csCm = data && Array.isArray(data.items) && Array.isArray(data.log)
      ? data : {items:[],round:1,turn:0,selected:null,log:[]};
  } catch { csCm = {items:[],round:1,turn:0,selected:null,log:[]}; }
  csCmLoadedFor = key;
}
const ID_COMBATE_PUBLICO = 'combate-visao-jogadores';
let campanhaComCombateAoVivo = '';
let filaCombatePublico = Promise.resolve();

function aplicarEstadoCombateServidor(st){
  campanhaCompartilhada.combatePublico=st||null;
  if(campanhaCompartilhada.papel==='mestre'&&st?.automatico&&st?.ordem){
    csCmLoad();
    const antigos=new Map(csCm.items.map(x=>[x.id,x]));
    csCm.items=st.ordem.map(x=>({...antigos.get(x.id),id:x.id,sheetId:x.sheetId,name:x.nome,init:x.iniciativa,conditions:x.condicoes||[]}));
    csCm.turn=st.turno||0;csCm.round=st.rodada||1;csCm.selected=csCm.items[csCm.turn]?.id||null;
    try{localStorage.setItem(csCmKey(),JSON.stringify(csCm));}catch{}
    if(st.automatico&&st.ordem.length)campanhaComCombateAoVivo=campanhaCompartilhada.codigo;
    csCmRender();
  }
  renderizarCombateJogadores();
}
async function comandoCombateAutomatico(action,payload,expectedToken=undefined){
  const c=campanhaCompartilhada,token=expectedToken===undefined?(c.combatePublico?.turnoId||null):expectedToken;
  const {data,error}=await supabase.rpc('controlar_combate',{p_campaign:c.codigo,p_action:action,p_payload:payload,p_token:token,p_request:crypto.randomUUID()});
  if(error)throw Error(error.message||'Não foi possível resolver o combate.');
  if(campanhaCompartilhada.codigo===c.codigo)aplicarEstadoCombateServidor(data.combate);
  return data;
}
function publicarCombate(compartilhar) {
  const {codigo,papel}=campanhaCompartilhada;if(!codigo||papel!=='mestre')return;
  const uid=auth.currentUser?.uid;
  const expectedToken=campanhaCompartilhada.combatePublico?.turnoId||null;
  const dados={rodada:csCm.round,turno:csCm.turn,ordem:csCm.items.map(x=>({id:x.id,nome:x.name,iniciativa:x.init,sheetId:x.sheetId||null,condicoes:x.conditions||[],tipo:csCmSheet(x)?.tipo||'avulso',disponivel:!csCmSheet(x)||Number(csCmSheet(x).pvAtual??csCmSheet(x).pv)>0}))};
  filaCombatePublico=filaCombatePublico.then(async()=>{
    if(auth.currentUser?.uid!==uid||campanhaCompartilhada.codigo!==codigo)return;
    const r=await comandoCombateAutomatico(compartilhar?'publicar':'ocultar',dados,expectedToken);
    $('cs-cm-share-status').textContent=compartilhar?r.mensagem:'Compartilhamento encerrado.';
  }).catch(async e=>{$('cs-cm-share-status').textContent=e.message||'Não foi possível atualizar o combate.';const {data}=await supabase.from('campaign_records').select('data').eq('campaign_id',codigo).eq('id',ID_COMBATE_PUBLICO).maybeSingle();if(campanhaCompartilhada.codigo===codigo&&data)aplicarEstadoCombateServidor(data.data);});
}

function jogadorControlaFichaCombate(ficha) {
  return campanhaCompartilhada.papel==='jogador' && ficha?.tipo==='pj'
    && !!auth.currentUser?.uid && ficha.ownerUid===auth.currentUser.uid;
}
let salvandoRecursoJogador=false;
async function alterarRecursoCombateJogador(fichaId,tipo,delta){
  if(salvandoRecursoJogador||!['pv','pe','san'].includes(tipo)||!Number.isInteger(delta))return;
  const ficha=campanhaCompartilhada.fichas.find(f=>f.id===fichaId);
  if(!jogadorControlaFichaCombate(ficha))return;
  const campo=tipo+'Atual',maximo=Math.max(0,Number(ficha[tipo])||0);
  const atual=Math.max(0,Number(ficha[campo]??maximo)||0);
  const valor=Math.max(0,Math.min(maximo,atual+delta));
  if(valor===atual)return;
  const grupo=campanhaCompartilhada.codigo;
  salvandoRecursoJogador=true;renderizarControleCombateJogador();
  const feedback=$('player-combat-feedback');feedback.textContent='Salvando…';
  try{
    await salvarFichaCompartilhada({...ficha,[campo]:valor});
    if(campanhaCompartilhada.codigo!==grupo)return;
    feedback.textContent=ficha.titulo+': '+tipo.toUpperCase()+' atualizado para '+valor+'.';
    if(ferramentasCombate)try{await ferramentasCombate.registro(ficha,'recurso',tipo.toUpperCase()+': '+atual+' para '+valor+'.');}catch{feedback.textContent+=' O recurso foi salvo, mas o histórico não pôde ser registrado.';}
  }catch(error){feedback.textContent='Não foi possível salvar. '+(error.message||'Tente novamente.');}
  finally{salvandoRecursoJogador=false;renderizarControleCombateJogador();}
}
function renderizarControleCombateJogador(){
  ferramentasCombate?.sync();
  const area=$('player-combat-characters');if(!area)return;area.replaceChildren();
  if(campanhaCompartilhada.papel!=='jogador'){
    area.append(csCmEl('p','muted','Os controles pessoais aparecem para cada jogador na própria conta. O mestre controla a mesa na área Combate.'));return;
  }
  const fichas=campanhaCompartilhada.fichas.filter(jogadorControlaFichaCombate);
  if(!fichas.length){area.append(csCmEl('p','muted','Sua conta ainda não tem uma ficha nesta campanha. Crie ou vincule sua ficha para controlá-la aqui.'));return;}
  area.append(csCmEl('h4','','Seu personagem'),csCmEl('p','muted','Recursos e defesa da sua ficha.'));
  for(const ficha of fichas){
    const card=csCmEl('section','player-combat-character');
    const identidade=csCmEl('header','player-combat-identity');identidade.append(csCmEl('h4','',ficha.titulo),csCmEl('span','player-combat-defense','Defesa '+(ficha.defesa??10)));card.append(identidade);
    const recursos=csCmEl('div','player-combat-resources');
    for(const [tipo,label] of [['pv','PV'],['pe','PE'],['san','Sanidade']]){
      const max=Math.max(0,Number(ficha[tipo])||0),atual=Math.max(0,Number(ficha[tipo+'Atual']??max)||0);
      const box=csCmEl('div','player-combat-resource resource-'+tipo);box.append(csCmEl('small','',label),csCmEl('strong','',atual+' / '+max));const track=csCmEl('div','player-combat-meter');const fill=csCmEl('span');fill.style.width=(max>0?Math.min(100,atual/max*100):0)+'%';track.append(fill);box.append(track);
      const qty=csCmEl('input');qty.type='number';qty.min='1';qty.max='9999';qty.step='1';qty.value='1';qty.setAttribute('aria-label','Quantidade de '+label);box.append(qty);
      for(const delta of [-1,1]){const b=csCmEl('button','outline',delta<0?'−1':'+1');b.type='button';b.setAttribute('aria-label',(delta<0?'Diminuir ':'Aumentar ')+label+' de '+ficha.titulo);b.disabled=salvandoRecursoJogador||(delta<0?atual<=0:atual>=max);b.textContent=delta<0?'−':'+';b.onclick=()=>{const n=Number(qty.value);if(!Number.isInteger(n)||n<1||n>9999){$('player-combat-feedback').textContent='Informe uma quantidade inteira entre 1 e 9999.';return;}alterarRecursoCombateJogador(ficha.id,tipo,delta*n);};box.append(b);}
      recursos.append(box);
    }
    card.append(recursos);
    const ataques=Array.isArray(ficha.ataques)?ficha.ataques:[];
    for(const ataque of ataques)card.append(csCmEl('p','',String(ataque.nome||'Ataque')+' · Dano '+(ataque.dano||'—')+' · Crítico '+(ataque.critico||'—')));
    const abrir=csCmEl('button','outline','Abrir ficha completa');abrir.type='button';abrir.onclick=()=>{const atual=campanhaCompartilhada.fichas.find(f=>f.id===ficha.id);if(!jogadorControlaFichaCombate(atual))return;abrirFicha(atual.id);selecionarAba('combate');};card.append(abrir);area.append(card);
  }
}

let ultimaTransicaoCombate = "";
function renderizarCombateJogadores() {
  renderizarControleCombateJogador();
  const combate = campanhaCompartilhada.combatePublico;
  const ordem = $('player-combat-order');
  ordem.replaceChildren();
  if (!combate?.ordem?.length) {
    ultimaTransicaoCombate = '';
    delete $('player-combat-status').dataset.turnKey;
    $('player-combat-status').className = '';
    $('player-combat-status').textContent = 'Nenhum combate compartilhado no momento.';
    $('player-tab-combat-state').textContent = 'Sem combate ativo';
    return;
  }
  const atual = combate.ordem[combate.turno];
  const aguardando=combate.fase==='iniciativas';
  const pendentes=combate.ordem.filter(x=>x.iniciativaPendente).length;
  const painel=$('player-combat-status');
  const minhaVez=!aguardando&&campanhaCompartilhada.fichas.some(f=>f.id===atual?.sheetId&&jogadorControlaFichaCombate(f));
  const chave=[campanhaCompartilhada.codigo,combate.iniciativaId,combate.fase,combate.rodada,combate.turno,atual?.id].join('|');
  if(painel.dataset.turnKey!==chave||painel.dataset.pending!==String(pendentes)){
    painel.dataset.turnKey=chave;painel.dataset.pending=String(pendentes);
    painel.className=minhaVez?'combat-turn-panel is-my-turn':'combat-turn-panel';
    const info=csCmEl('div','combat-turn-main');
    info.append(csCmEl('small','',aguardando?'PREPARAÇÃO':'RODADA '+combate.rodada),csCmEl('strong','',aguardando?'Role sua iniciativa':minhaVez?'Sua vez · '+atual.nome:'Vez de '+(atual?.nome||'—')));
    const seguinte=combate.ordem.slice(combate.turno+1).concat(combate.ordem.slice(0,combate.turno)).find(x=>x.disponivel!==false);
    info.append(csCmEl('span','',aguardando?pendentes+' personagem(ns) aguardando rolagem':seguinte?'A seguir: '+seguinte.nome:'Último personagem disponível'));
    painel.replaceChildren(csCmEl('span','combat-turn-symbol',aguardando?'◇':minhaVez?'◆':'◈'),info);
    if(!aguardando&&ultimaTransicaoCombate&&ultimaTransicaoCombate!==chave){
      painel.classList.add('combat-turn-enter');
      painel.onanimationend=()=>painel.classList.remove('combat-turn-enter');
    }
    ultimaTransicaoCombate=chave;
  }
  $('player-tab-combat-state').textContent = aguardando?'Role sua iniciativa': 'Rodada ' + combate.rodada + ' · vez de ' + (atual?.nome || '—');
  combate.ordem.forEach((item, indice) => {
    const linha = csCmEl('li', 'master-player-preview-item',
      item.nome + ' · '+(item.iniciativaPendente?'Aguardando rolagem':'Iniciativa '+item.iniciativa) + (!aguardando&&indice === combate.turno ? ' · Turno atual' : ''));
    if (!aguardando&&indice === combate.turno) linha.setAttribute('aria-current', 'step');
    ordem.append(linha);
  });
}

$('cs-cm-publish').onclick = () => {
  campanhaComCombateAoVivo = campanhaCompartilhada.codigo;
  publicarCombate(true);
};
$('cs-cm-unpublish').onclick = () => {
  campanhaComCombateAoVivo = '';
  publicarCombate(false);
};
function csCmSave(compartilhar=true) {
  try { localStorage.setItem(csCmKey(), JSON.stringify(csCm)); }
  catch (erro) { console.warn('Combate não salvo', erro); }
  if (compartilhar && campanhaComCombateAoVivo && campanhaComCombateAoVivo === campanhaCompartilhada.codigo) {
    publicarCombate(true);
  }
}
function csCmNote(msg) { csCm.log.unshift({at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),msg}); csCm.log=csCm.log.slice(0,70); csCmSave(); }
function csCmEl(tag, cls, value) { const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);return e; }
function csCmSheet(item) { return item.sheetId ? fichasDaMesa().find(f=>f.id===item.sheetId) : null; }
function csCmCurrent(item, type) {
  const f=csCmSheet(item);
  if(type==='pv') return f ? Math.max(0,Number(f.pvAtual ?? f.pv)||0) : item.hp;
  if(type==='san') return f ? Math.max(0,Number(f.sanAtual ?? f.san)||0) : 0;
  if(type==='pe') return f ? Math.max(0,Number(f.peAtual ?? f.pe)||0) : 0;
  return 0;
}
let salvandoCombateMestre=false;
async function csCmChange(item, type, delta) {
  if(salvandoCombateMestre||!['pv','san','pe'].includes(type)||!Number.isInteger(delta))return;
  const f=csCmSheet(item),feedback=$('cs-cm-feedback');
  if(campanhaCompartilhada.codigo&&campanhaCompartilhada.papel!=='mestre'){feedback.textContent='Use os controles da própria ficha na Visão dos Jogadores.';return;}
  salvandoCombateMestre=true;feedback.textContent='Salvando recurso…';
  try{
    if(f){
      const key=type+'Atual';const value=Math.max(0,Math.min(Number(f[type])||0,csCmCurrent(item,type)+delta));
      const nova={...f,[key]:value};
      if(campanhaCompartilhada.fichas.some(x=>x.id===f.id))await salvarFichaCompartilhada(nova);
      else{const locais=carregar('personagens');const ix=locais.findIndex(x=>x.id===f.id);if(ix<0)throw Error('Ficha não encontrada.');locais[ix]=nova;if(!salvar('personagens',locais))throw Error('Falha ao salvar.');}
      csCmNote(f.titulo+': '+type.toUpperCase()+' '+csCmCurrent(item,type)+' (ajuste '+(delta>0?'+':'')+delta+').');
    }else if(type==='pv'){
      item.hp=Math.max(0,Math.min(item.maxHp,item.hp+delta));csCmNote(item.name+': PV '+item.hp+'.');
    }
    feedback.textContent='Recurso atualizado.';
  }catch(error){feedback.textContent='Não foi possível salvar o recurso. Tente novamente.';}
  finally{salvandoCombateMestre=false;csCmRender();}
}
function csCmSortKeepTurn(){
  const ativo=csCm.items[csCm.turn]?.id;
  csCm.items.sort((a,b)=>b.init-a.init);
  csCm.turn=Math.max(0,csCm.items.findIndex(x=>x.id===ativo));
}

function csCmRender() {
  csCmLoad();
  $('cs-cm-sharing').hidden = campanhaCompartilhada.papel !== 'mestre' || !campanhaCompartilhada.codigo;
  const list=$('cs-cm-list'), detail=$('cs-cm-detail'), log=$('cs-cm-log');
  if(!list || !detail || !log)return;
  list.replaceChildren();detail.replaceChildren();log.replaceChildren();
  $('cs-cm-round').textContent='RODADA '+csCm.round;
  $('cs-cm-count').textContent=csCm.items.length+' COMBATENTES';
  const active=csCm.items[csCm.turn];
  $('cs-cm-turn').textContent=campanhaCompartilhada.combatePublico?.fase==='iniciativas'?'AGUARDANDO INICIATIVAS DOS JOGADORES':active?'TURNO: '+active.name:'AGUARDANDO COMBATENTES';
  $('cs-cm-next').disabled=!csCm.items.length||campanhaCompartilhada.combatePublico?.fase==='iniciativas';
  $('cs-cm-prev').disabled=campanhaCompartilhada.combatePublico?.fase==='iniciativas'||!csCm.items.length||(csCm.round===1&&csCm.turn===0);
  $('cs-cm-roll').disabled=!csCm.items.length;
  if(!csCm.items.length) list.append(csCmEl('p','cs-cm-empty','Adicione fichas ou inimigos para começar o combate.'));
  csCm.items.forEach((item,index)=>{
    const btn=csCmEl('button','cs-cm-entry'+(index===csCm.turn?' current':'')+(item.id===csCm.selected?' selected':''));btn.type='button';
    btn.append(csCmEl('strong','cs-cm-init',item.init??'…'),csCmEl('span','cs-cm-entry-name',item.name),csCmEl('small','',item.sheetId?'FICHA':'AVULSO'));
    btn.onclick=()=>{csCm.selected=item.id;csCmSave(false);csCmRender();};list.append(btn);
  });
  if(campanhaCompartilhada.papel==='mestre'&&campanhaCompartilhada.combatePublico?.automatico){const undo=csCmEl('button','outline','Desfazer última ação automática');undo.type='button';undo.onclick=async()=>{undo.disabled=true;try{const r=await comandoCombateAutomatico('desfazer',{});$('cs-cm-feedback').textContent=r.mensagem;}catch(e){$('cs-cm-feedback').textContent=e.message;undo.disabled=false;}};detail.append(undo);}
  const chosen=csCm.items.find(x=>x.id===csCm.selected)||active;
  if(!chosen)detail.append(csCmEl('p','cs-cm-empty','Selecione um combatente para ver seus recursos.'));
  else {
    const f=csCmSheet(chosen);
    const head=csCmEl('div','cs-cm-person');
    const avatar=csCmEl('span','cs-cm-avatar',f?.tipo==='npc'?'♟':'♙');
    const identity=csCmEl('div','cs-cm-identity');
    identity.append(csCmEl('small','','DOSSIÊ DO COMBATENTE'),csCmEl('h4','',chosen.name),csCmEl('p','',f ? [f.classe,f.trilha,f.nex ? 'NEX '+f.nex+'%' : ''].filter(Boolean).join(' · ') : 'Combatente avulso'));
    head.append(avatar,identity,csCmEl('span','cs-cm-defense','DEFESA '+(f?.defesa??chosen.defense)));
    detail.append(head);
    const initiativeForm=csCmEl('form','cs-cm-inline-form');
    const initLabel=csCmEl('label','','Iniciativa');
    const initInput=csCmEl('input');initInput.type='number';initInput.min='-999';initInput.max='999';initInput.step='1';initInput.value=chosen.init;initLabel.append(initInput);
    const initSave=csCmEl('button','outline','Atualizar iniciativa');initSave.type='submit';initiativeForm.append(initLabel,initSave);
    initiativeForm.onsubmit=e=>{e.preventDefault();const n=Number(initInput.value);if(!Number.isInteger(n)||n< -999||n>999)return;chosen.init=n;csCmSortKeepTurn();csCmNote(chosen.name+': iniciativa '+n+'.');csCmRender();};detail.append(initiativeForm);
    if(f){
      const abilityBox=csCmEl('details','cs-cm-ability-box');abilityBox.append(csCmEl('summary','','Ataques e habilidades'));
      for(const attack of (Array.isArray(f.ataques)?f.ataques:[])){abilityBox.append(csCmEl('strong','',attack.nome||'Ataque'),csCmEl('p','','Dano: '+(attack.dano||'—')+' · Crítico: '+(attack.critico||'—')));if(attack.habilidade)abilityBox.append(csCmEl('p','',attack.habilidade));}
      for(const skill of habilidadesDaFicha(f))abilityBox.append(csCmEl('p','',skill));
      if(!f.ataques?.length&&!habilidadesDaFicha(f).length)abilityBox.append(csCmEl('p','','Nenhum ataque ou habilidade cadastrado.'));
      detail.append(abilityBox);
      if(f.tipo==='npc'&&campanhaCompartilhada.papel==='mestre'){
        const rolls=csCmEl('section','cs-cm-npc-rolls');rolls.append(csCmEl('h5','','Rolagens do NPC'));
        const weaponLabel=csCmEl('label','','Arma ou ataque'),weapon=csCmEl('select');weapon.setAttribute('aria-label','Arma do NPC');
        const attacks=Array.isArray(f.ataques)?f.ataques:[];
        attacks.forEach((a,i)=>weapon.add(new Option((a.nome||'Ataque')+' · '+(Number(a.custoPE)||0)+' PE',String(i))));weaponLabel.append(weapon);
        const modeLabel=csCmEl('label','','Tipo de ataque'),mode=csCmEl('select');mode.add(new Option('Corpo a corpo · FOR + Luta','corpo'));mode.add(new Option('À distância · AGL + Pontaria','distancia'));modeLabel.append(mode);
        const output=csCmEl('p','cs-cm-roll-result','Escolha o ataque e faça a rolagem.');output.setAttribute('role','status');
        const hit=csCmEl('button','primary','Rolar acerto'),damage=csCmEl('button','outline','Rolar dano');hit.type=damage.type='button';damage.disabled=!attacks.length;
        const record=text=>{output.textContent=text;csCm.log.unshift({at:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),msg:text});csCm.log=csCm.log.slice(0,70);csCmSave(false);const row=csCmEl('li','',text);log.prepend(row);};
        hit.onclick=()=>{if(campanhaCompartilhada.papel!=='mestre')return;try{const key=mode.value==='distancia'?'agl':'for',skill=mode.value==='distancia'?'pontaria':'luta',bonus=Number(f.pericias?.[skill==='luta'?'Luta':'Pontaria']??f.pericias?.[skill]??0);const r=calcularAcerto(Number(f.atributos?.[key]??f[key]??0),bonus);record(chosen.name+' · '+(attacks[Number(weapon.value)]?.nome||'Ataque')+' · acerto: d20 ['+r.dados.join(', ')+'] + '+bonus+' = '+r.total);}catch(e){output.textContent=e.message;}};
        damage.onclick=()=>{if(campanhaCompartilhada.papel!=='mestre')return;try{const a=attacks[Number(weapon.value)];const r=calcularDano(a?.dano||'');record(chosen.name+' · '+a.nome+' · dano '+a.dano+': ['+r.dados.join(', ')+']'+(r.bonus?' + ('+r.bonus+')':'')+' = '+r.total);}catch(e){output.textContent=e.message;}};
        if(campanhaCompartilhada.combatePublico?.automatico){
          const targetLabel=csCmEl('label','','Alvo do ataque'),target=csCmEl('select');target.add(new Option('Escolha um alvo',''));
          for(const t of campanhaCompartilhada.combatePublico.ordem||[])if(t.sheetId&&t.sheetId!==f.id&&t.disponivel!==false)target.add(new Option(t.nome,t.sheetId));targetLabel.append(target);
          const auto=csCmEl('button','primary','Atacar · aplicar dano e PE'),end=csCmEl('button','outline','Encerrar turno do NPC');auto.type=end.type='button';
          const st=campanhaCompartilhada.combatePublico,isTurn=st.fase!=='iniciativas'&&st.ordem?.[st.turno]?.sheetId===f.id;
          auto.disabled=!isTurn||st.ataqueRealizado||!attacks.length;end.disabled=!isTurn;
          const execute=async(action,payload)=>{auto.disabled=end.disabled=true;try{const r=await comandoCombateAutomatico(action,payload);$('cs-cm-feedback').textContent=r.mensagem;}catch(e){output.textContent=e.message;auto.disabled=!isTurn||st.ataqueRealizado||!attacks.length;end.disabled=!isTurn;}};
          auto.onclick=()=>{if(!target.value){output.textContent='Escolha um alvo.';return;}execute('atacar',{ator:f.id,alvo:target.value,arma:Number(weapon.value),modo:mode.value});};end.onclick=()=>execute('passar',{ator:f.id});
          rolls.append(targetLabel,auto,end);
        }
        rolls.append(weaponLabel,modeLabel,hit,damage,output,csCmEl('small','','Compare o acerto com a Defesa do alvo. O dano é normal; crítico, resistências e desconto de PV ficam sob controle do mestre.'));detail.append(rolls);
      }
    }

    const stats=csCmEl('div','cs-cm-stats-grid');
    const stat=(label,current,max,type)=>{
      const card=csCmEl('div','cs-cm-stat cs-cm-stat-'+type);
      card.append(csCmEl('small','',label),csCmEl('strong','',current+' / '+max));
      const track=csCmEl('div','cs-cm-track');const fill=csCmEl('span','');
      fill.style.width=(max>0?Math.min(100,current/max*100):0)+'%';track.append(fill);card.append(track);stats.append(card);
    };
    stat('VIDA',csCmCurrent(chosen,'pv'),Number(f?.pv??chosen.maxHp)||0,'pv');
    if(f){stat('SANIDADE',csCmCurrent(chosen,'san'),Number(f.san)||0,'san');stat('PE',csCmCurrent(chosen,'pe'),Number(f.pe)||0,'pe');}
    detail.append(stats);
    if(f){
      const attributes=csCmEl('div','cs-cm-attributes');attributes.append(csCmEl('h5','','◆ ATRIBUTOS'));
      const cells=csCmEl('div','cs-cm-attr-cells');
      for(const [label,key] of [['AGL','agl'],['FOR','for'],['INT','int'],['PRE','pre'],['VIG','vig']]){
        const cell=csCmEl('div');cell.append(csCmEl('small','',label),csCmEl('strong','',Number(f.atributos?.[key] ?? f[key])||0));cells.append(cell);
      }
      attributes.append(cells);detail.append(attributes);
    }
    const resource=(type,label,max)=>{
      const current=csCmCurrent(chosen,type);
      const row=csCmEl('div','cs-cm-resource');
      const info=csCmEl('div','cs-cm-resource-label');info.append(csCmEl('strong','',label),csCmEl('span','',current+' / '+max));row.append(info);
      const bar=csCmEl('div','cs-cm-track');const fill=csCmEl('span','');fill.style.width=(max>0?Math.min(100,current/max*100):0)+'%';bar.append(fill);row.append(bar);
      const controls=csCmEl('div','cs-cm-resource-actions');
      const input=csCmEl('input');input.type='number';input.min='1';input.max='9999';input.value='1';input.setAttribute('aria-label','Quantidade de '+label);
      const minus=csCmEl('button','outline','− '+(type==='pv'?'DANO':'GASTAR'));minus.type='button';
      const plus=csCmEl('button','outline','＋ '+(type==='pv'?'CURA':'RECUPERAR'));plus.type='button';
      minus.onclick=()=>csCmChange(chosen,type,-Math.max(1,Math.min(9999,Math.trunc(Number(input.value)||1))));
      plus.onclick=()=>csCmChange(chosen,type,Math.max(1,Math.min(9999,Math.trunc(Number(input.value)||1))));
      minus.disabled=salvandoCombateMestre||current<=0;plus.disabled=salvandoCombateMestre||current>=max;
      controls.append(input,minus,plus);row.append(controls);detail.append(row);
    };
    resource('pv','VIDA',Number(f?.pv??chosen.maxHp)||0);
    if(f){resource('san','SANIDADE',Number(f.san)||0);resource('pe','PE',Number(f.pe)||0);}
    const cond=csCmEl('div','cs-cm-conditions');
    cond.append(csCmEl('strong','','CONDIÇÕES / EFEITOS'));
    const chips=csCmEl('div','cs-cm-chips');
    (chosen.conditions||[]).forEach((value,i)=>{const b=csCmEl('button','','× '+value);b.type='button';b.onclick=()=>{chosen.conditions.splice(i,1);csCmNote(chosen.name+': removeu '+value);csCmSave();csCmRender();};chips.append(b);});
    cond.append(chips);
    const add=csCmEl('button','outline','＋ ADICIONAR CONDIÇÃO');add.type='button';add.onclick=()=>{const v=prompt('Nome da condição (ex.: Caído, Sangrando):');if(!v?.trim())return;chosen.conditions??=[];chosen.conditions.push(v.trim().slice(0,60));csCmNote(chosen.name+': '+v.trim().slice(0,60));csCmSave();csCmRender();};cond.append(add);
    if(campanhaCompartilhada.combatePublico?.automatico&&campanhaCompartilhada.papel==='mestre'){
      const timed=csCmEl('form','cs-cm-inline-form'),nameLabel=csCmEl('label','','Condição temporária'),name=csCmEl('input');name.required=true;name.maxLength=60;name.placeholder='Ex.: Atordoado';nameLabel.append(name);
      const durationLabel=csCmEl('label','','Rodadas'),duration=csCmEl('input');duration.type='number';duration.min='1';duration.max='99';duration.value='1';duration.required=true;durationLabel.append(duration);const send=csCmEl('button','outline','Aplicar por rodadas');send.type='submit';timed.append(nameLabel,durationLabel,send);
      timed.onsubmit=async e=>{e.preventDefault();send.disabled=true;try{const r=await comandoCombateAutomatico('condicao',{item:chosen.id,nome:name.value,rodadas:Number(duration.value)});$('cs-cm-feedback').textContent=r.mensagem;}catch(err){$('cs-cm-feedback').textContent=err.message;send.disabled=false;}};cond.append(timed);
    }detail.append(cond);
    const actions=csCmEl('div','cs-cm-detail-actions');
    if(f){const open=csCmEl('button','outline','ABRIR FICHA →');open.type='button';open.onclick=()=>abrirFicha(f.id);actions.append(open);}
    const remove=csCmEl('button','outline','REMOVER DO COMBATE');remove.type='button';remove.onclick=()=>{if(!confirm('Remover '+chosen.name+' deste combate?'))return;const ix=csCm.items.findIndex(x=>x.id===chosen.id);csCm.items.splice(ix,1);if(ix<csCm.turn)csCm.turn--;if(csCm.items.length&&ix===csCm.turn&&csCm.turn>=csCm.items.length){csCm.turn=0;csCm.round++;}csCm.turn=Math.max(0,Math.min(csCm.turn,csCm.items.length-1));csCm.selected=csCm.items[csCm.turn]?.id||null;csCmNote(chosen.name+' saiu do combate.');csCmSave();csCmRender();};actions.append(remove);detail.append(actions);
  }
  if(!csCm.log.length)log.append(csCmEl('p','cs-cm-empty','Nenhum acontecimento registrado.'));
  csCm.log.forEach(x=>{const p=csCmEl('p','');p.append(csCmEl('time','',x.at+'  '),csCmEl('span','',x.msg));log.append(p);});
}
$('cs-cm-add').onclick=()=>{
  const sel=$('cs-cm-sheet');sel.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Combatente avulso (sem ficha)';sel.append(blank);
  fichasDaMesa().forEach(f=>{const o=document.createElement('option');o.value=f.id;o.textContent=(f.tipo==='npc'?'NPC · ':'PJ · ')+(f.titulo||'Sem nome');sel.append(o);});
  $('cs-cm-form').reset();$('cs-cm-dialog').showModal();
};
$('cs-cm-sheet').onchange=()=>{
  const f=fichasDaMesa().find(x=>x.id===$('cs-cm-sheet').value);
  if(!f)return;
  $('cs-cm-name').value=f.titulo||'Investigador';$('cs-cm-hp').value=Math.max(1,Number(f.pv)||1);$('cs-cm-defense').value=Number(f.defesa)||10;
};
$('cs-cm-cancel').onclick=()=>$('cs-cm-dialog').close();
$('cs-cm-form').onsubmit=e=>{
  e.preventDefault();const sheetId=$('cs-cm-sheet').value;
  if(sheetId && csCm.items.some(x=>x.sheetId===sheetId)){alert('Esta ficha já está no combate.');return;}
  const name=$('cs-cm-name').value.trim();if(!name)return;
  const maxHp=Math.max(1,Math.min(9999,Number($('cs-cm-hp').value)||1));
  const item={id:id(),sheetId:sheetId||null,name,maxHp,hp:maxHp,defense:Number($('cs-cm-defense').value)||0,init:Number($('cs-cm-initiative').value)||0,conditions:[]};
  csCm.items.push(item);if(!csCm.selected)csCm.selected=item.id;
  csCmNote(name+' entrou no combate.');$('cs-cm-dialog').close();csCmRender();
};
$('cs-cm-roll').onclick=async()=>{
  if(campanhaCompartilhada.combatePublico?.automatico){
    try{const r=await comandoCombateAutomatico('iniciativa',{});$('cs-cm-feedback').textContent=r.mensagem;}catch(e){$('cs-cm-feedback').textContent=e.message;}
    return;
  }
  for(const x of csCm.items){const f=csCmSheet(x),agl=Math.max(0,Math.min(6,Number(f?.atributos?.agl??1))),n=agl===0?2:agl;const rolls=Array.from({length:n},()=>Math.floor(Math.random()*20)+1);x.init=(agl===0?Math.min(...rolls):Math.max(...rolls))+(Number(f?.pericias?.Iniciativa)||0);}
  csCm.items.sort((a,b)=>b.init-a.init);csCm.turn=0;csCm.round=1;csCm.selected=csCm.items[0]?.id||null;
  csCmNote('Iniciativa: Agilidade e treinamento em Iniciativa das fichas.');csCmRender();
};
$('cs-cm-prev').onclick=()=>{
  if(!csCm.items.length||(csCm.round===1&&csCm.turn===0))return;
  if(csCm.turn===0){csCm.round--;csCm.turn=csCm.items.length-1;}else csCm.turn--;
  csCm.selected=csCm.items[csCm.turn].id;csCmNote('Retorno: rodada '+csCm.round+' · '+csCm.items[csCm.turn].name);csCmRender();
};
$('cs-cm-next').onclick=async()=>{
  if(!csCm.items.length)return;
  if(campanhaCompartilhada.combatePublico?.automatico){try{const st=campanhaCompartilhada.combatePublico;const r=await comandoCombateAutomatico('passar',{ator:st.ordem?.[st.turno]?.sheetId});$('cs-cm-feedback').textContent=r.mensagem;}catch(e){$('cs-cm-feedback').textContent=e.message;}return;}

  csCm.turn++;if(csCm.turn>=csCm.items.length){csCm.turn=0;csCm.round++;}
  csCm.selected=csCm.items[csCm.turn].id;csCmNote('Rodada '+csCm.round+' · Turno de '+csCm.items[csCm.turn].name);csCmRender();
};
$('cs-cm-reset').onclick=()=>{if(!confirm('Encerrar combate? Os recursos das fichas não serão restaurados.'))return;csCm={items:[],round:1,turn:0,selected:null,log:[]};csCmSave();csCmRender();};
function csCmSelected(){return csCm.items.find(x=>x.id===csCm.selected)||csCm.items[csCm.turn];}
document.querySelectorAll('[data-cm-action]').forEach(btn=>btn.onclick=()=>{
  const item=csCmSelected();
  if(!item){alert('Adicione ou selecione um combatente primeiro.');return;}
  const action=btn.dataset.cmAction;
  if(action==='condition'){
    const name=prompt('Qual condição deseja adicionar?');
    if(!name?.trim())return;
    item.conditions??=[];item.conditions.push(name.trim().slice(0,60));
    csCmNote(item.name+': condição '+name.trim().slice(0,60));csCmRender();return;
  }
  if(action==='remove-condition'){
    if(!item.conditions?.length){alert('Nenhuma condição cadastrada.');return;}
    const name=prompt('Digite o nome da condição a remover:\\n'+item.conditions.join(', '));
    if(!name)return;
    const ix=item.conditions.findIndex(x=>x.toLowerCase()===name.trim().toLowerCase());
    if(ix<0){alert('Condição não encontrada.');return;}
    csCmNote(item.name+': removeu '+item.conditions.splice(ix,1)[0]);csCmRender();return;
  }
  const type=action==='damage'||action==='heal'?'pv':action;
  if(type!=='pv'&&!csCmSheet(item)){alert('Sanidade e PE exigem uma ficha vinculada.');return;}
  const raw=prompt('Quantidade de '+(type==='pv'?'Vida':type.toUpperCase())+' a alterar:', '1');
  if(raw===null)return;
  const qty=Number(raw);
  if(!Number.isInteger(qty)||qty<=0||qty>9999){alert('Informe um número inteiro entre 1 e 9999.');return;}
  const delta=action==='damage'?-qty:action==='heal'?qty:(confirm('OK para recuperar; Cancelar para gastar/reduzir.')?qty:-qty);
  csCmChange(item,type,delta);
});
$('cs-cm-open-sheet').onclick=()=>{const item=csCmSelected(),f=item&&csCmSheet(item);if(!f){alert('Selecione um combatente com ficha vinculada.');return;}abrirFicha(f.id);};
$('cs-cm-open-dice').onclick=()=>{const target=document.querySelector('[data-aba="dados"],[data-tela="dados"],[data-screen="dados"]');if(target)target.click();else alert('Use a área Rolagem de Dados do menu principal.');};
$('cs-cm-clear-log').onclick=()=>{if(!confirm('Limpar registro do combate?'))return;csCm.log=[];csCmSave();csCmRender();};

function atualizarPainelMestre() {
  window.dispatchEvent(new Event('command-data-change'));
  csCmRender();
  if (!$('visao-mesa-personagens')) return;
  if (!$('painel-fichas-personagem').hidden) renderizarGaleriaFichas();
  const fichasUnicas = [...new Map([...carregar('personagens'), ...campanhaCompartilhada.fichas].map(f => [f.id, f])).values()];
  const contadores = {
    'mestre-total-pjs': fichasUnicas.filter(f => f.tipo !== 'npc').length,
    'mestre-total-npcs': fichasUnicas.filter(f => f.tipo === 'npc').length,
    'mestre-total-sessoes': carregar('sessoes').length,
    'mestre-total-casos': carregar('casos').length,
    'mestre-total-objetivos': carregar('objetivos').length
  };
  Object.entries(contadores).forEach(([id, n]) => { if ($(id)) $(id).textContent = String(n); });
  renderizarVisaoMesa();
  renderizarFichasJogadoresMestre();
  renderizarPainelNpcs();
  renderizarAnotacoesMestra();
  renderizarSeletorSessao();
  renderizarOrdemIniciativa();

  try {
    const nexSalvo = Number(localStorage.getItem(chave('nex')));
    const nex = Number.isInteger(nexSalvo) ? Math.max(0, Math.min(100, nexSalvo)) : 0;
    $('nex-valor').value = `${nex}%`;
    $('nex-ajuste').value = String(nex);
    atualizarLimitesTreinamento(nex);
  } catch (erro) {
    console.error('Não foi possível carregar o NEX da mesa.', erro);
    $('sessao-atual-status').textContent =
      'Não foi possível carregar o NEX salvo neste navegador.';
  }
}

function chaveCampanhaCompartilhada() {
  return `arquivo-cinza-${auth.currentUser.uid}-campanha-compartilhada`;
}

function mostrarFichasCompartilhadas(fichas) {
  renderizarControleCombateJogador();
  const area = $('lista-fichas-compartilhadas');
  if (!area) return;
  area.replaceChildren();

  if (!fichas.length) {
    const mensagem = document.createElement('p');
    mensagem.className = 'muted';
    mensagem.textContent = campanhaCompartilhada.codigo
      ? (campanhaCompartilhada.papel === 'mestre'
        ? 'Ainda não há fichas compartilhadas. Os jogadores podem criar uma ficha depois de entrar na campanha ou enviar uma ficha que já fizeram.'
        : 'Você ainda não tem ficha compartilhada. Crie uma ficha enquanto estiver conectada à campanha ou envie uma ficha local pela lista de personagens.')
      : 'O grupo ainda não tem fichas compartilhadas. Os jogadores podem criá-las após entrar pelo convite.';
    area.append(mensagem);
    atualizarPainelMestre();
    return;
  }

  fichas.forEach(ficha => {
    const cartao = document.createElement('article');
    cartao.className = 'registro shared-character';

    const detalhes = document.createElement('div');
    const nome = document.createElement('h3');
    nome.textContent = ficha.titulo || 'Sem nome';

    const tipo = document.createElement('p');
    tipo.className = 'muted';
    tipo.textContent =
      `${ficha.tipo === 'npc' ? 'NPC' : 'PJ'} · ${ficha.classe || 'Investigador'}`;

    detalhes.append(nome, tipo);
    cartao.append(detalhes);

    if (campanhaCompartilhada.papel === 'mestre' ||
        (campanhaCompartilhada.papel === 'jogador' && ficha.tipo === 'pj' && ficha.ownerUid === auth.currentUser?.uid)) {
      cartao.append(botao('EDITAR', () => editarFichaCompartilhada(ficha)));
    }

    cartao.append(botao('ABRIR FICHA', () => abrirFicha(ficha.id)));

    if (campanhaCompartilhada.papel === 'mestre') {
      cartao.append(botao('EXCLUIR', async () => {
        if (!confirm(`Excluir a ficha de ${ficha.titulo || 'Sem nome'}?`)) return;

        try {
          const { error } = await supabase.from('campaign_characters')
            .delete()
            .eq('campaign_id', campanhaCompartilhada.codigo)
            .eq('id', ficha.id);
          if (error) throw error;
          campanhaCompartilhada.fichas =
            campanhaCompartilhada.fichas.filter(item => item.id !== ficha.id);
          mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);
        } catch (erro) {
          console.error('Não foi possível excluir a ficha compartilhada.', erro);
          alert('Não foi possível excluir a ficha. Verifique a conexão com o Supabase.');
        }
      }));
    }

    area.append(cartao);
  });
  atualizarPainelMestre();
}

function editarFichaCompartilhada(ficha) {
  const jogadorPodeEditar = campanhaCompartilhada.papel === 'jogador' &&
    ficha.tipo === 'pj' && ficha.ownerUid === auth.currentUser?.uid;
  if (campanhaCompartilhada.papel !== 'mestre' && !jogadorPodeEditar) {
    alert('Você só pode editar a própria ficha de jogador.');
    return;
  }
  if (fichaUsaRegrasAntigas(ficha)) {
    alert('Esta ficha usa as regras antigas (CAR/PEC) e foi preservada. Para seguir as novas regras, crie uma nova ficha com PRE/VIG; você pode consultar a ficha antiga normalmente.');
    abrirFicha(ficha.id);
    return;
  }
  ficha = valoresComPP(ficha, -1);
  personagemEditandoId = ficha.id;
  $('personagem-classe-base').value = ficha.classeBase || 'especialista';
  $('personagem-nex').value = String(ficha.nex ?? 5);
  $('personagem-estagio').value = String(ficha.estagio ?? 1);
  $('personagem-origem').value = ficha.origem || '';
  prepararCamposProgressao();
  $('personagem-nome').value = ficha.titulo || '';
  const classeSalva = ficha.classe || '';
  const classeExiste = [...$('personagem-classe').options]
    .some(opcao => opcao.value === classeSalva);
  $('personagem-classe').value = classeExiste ? classeSalva : '__outra__';
  $('personagem-classe-personalizada').value = classeExiste ? '' : classeSalva;
  atualizarCampoClassePersonalizada();
  $('personagem-imagem').value = ficha.imagem || '';
  renderizarPreviaImagemPersonagem();
  $('personagem-pv').value = ficha.pv ?? 20;
  $('personagem-pe').value = ficha.pe ?? 3;
  $('personagem-san').value = ficha.san ?? 20;
  $('personagem-defesa').value = ficha.defesa ?? 15;
  $('personagem-tipo').value = ficha.tipo === 'npc' ? 'npc' : 'pj';
  $('personagem-historia').value = ficha.historia || '';
  $('personagem-habilidades').value = Array.isArray(ficha.habilidades)
    ? ficha.habilidades.join('\n')
    : ficha.habilidades || '';
  $('personagem-habilidades').readOnly = false;
  atualizarHabilidadesEspecialidade();

  atributosInfo.forEach(([chave]) => {
    const valorSalvo = Number(ficha.atributos?.[chave]);
    $('atributo-' + chave).value = String(
      Number.isFinite(valorSalvo) ? Math.max(0, Math.min(maximoAtributoPersonagem(), valorSalvo)) : 1
    );
  });
  periciasRPG.forEach(([nome], indice) => {
    $('pericia-' + indice).value = ficha.pericias?.[nome] ?? 0;
  });

  $('form-personagem').querySelector('[type="submit"]').textContent =
    'ATUALIZAR FICHA';
  atualizarLimitesTreinamento();
  atualizarResumoPericias();
  $('cancelar-edicao-personagem').hidden = false;
  atualizarTotal();
  abrirTela('tela-personagens');
  $('form-personagem').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function salvarFichaCompartilhada(personagem) {
  const fichaExistente = campanhaCompartilhada.fichas.find(item => item.id === personagem.id);
  const mestrePodeSalvar = campanhaCompartilhada.papel === 'mestre';
  const jogadorPodeSalvar = campanhaCompartilhada.papel === 'jogador' &&
    personagem.tipo === 'pj' && personagem.ownerUid === auth.currentUser?.uid &&
    (!fichaExistente || (fichaExistente.tipo === 'pj' && fichaExistente.ownerUid === auth.currentUser?.uid));
  if (!campanhaCompartilhada.codigo || (!mestrePodeSalvar && !jogadorPodeSalvar)) {
    throw Error('Sem permissão para salvar esta ficha compartilhada.');
  }

  const payload = {
    campaign_id: campanhaCompartilhada.codigo,
    id: personagem.id,
    owner_uid: personagem.ownerUid || null,
    tipo: personagem.tipo === 'npc' ? 'npc' : 'pj',
    data: personagem
  };
  const tabela = supabase.from('campaign_characters');
  const gravacao = personagem.progression
    ? tabela.update(payload).eq('campaign_id', payload.campaign_id).eq('id', payload.id)
    : tabela.upsert(payload, {onConflict:'campaign_id,id'});
  const { data: confirmacao, error } = await gravacao.select('id').single();
  if (error) throw error;
  if (!confirmacao?.id) throw Error('O banco não confirmou o salvamento da ficha. Tente novamente.');

  const indice = campanhaCompartilhada.fichas.findIndex(
    item => item.id === personagem.id
  );
  if (indice === -1) {
    campanhaCompartilhada.fichas.push(personagem);
  } else {
    campanhaCompartilhada.fichas[indice] = personagem;
  }
  guardarCacheFichas(campanhaCompartilhada.codigo, campanhaCompartilhada.fichas);
  mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);
}

async function ativarCampanhaCompartilhada(codigo, { enviarFichasLocais = true } = {}) {
  if (campanhaCompartilhada.pararEscuta) {
    campanhaCompartilhada.pararEscuta();
  }

  const { data: membro, error: erroMembro } = await supabase
    .from('campaign_members')
    .select('role, campaigns(title)')
    .eq('campaign_id', codigo)
    .eq('user_id', auth.currentUser.uid)
    .maybeSingle();
  if (erroMembro) throw erroMembro;

  if (!membro) {
    throw Error('Esta conta não está vinculada à campanha.');
  }

  const papel = membro.role;
  if (!['mestre', 'jogador'].includes(papel)) {
    throw Error('O perfil desta conta não tem uma função válida na campanha.');
  }

  campanhaCompartilhada = {
    codigo,
    papel,
    titulo: membro.campaigns?.title,
    fichas: (() => {
      try { return (lerListaSalva(chaveCacheFichas(codigo)) || []).filter(f => papel === 'mestre' || (f.tipo === 'pj' && f.ownerUid === auth.currentUser?.uid)); } catch { return []; }
    })(),
    pararEscuta: null
  };
  guardarCacheFichas(codigo, campanhaCompartilhada.fichas);
  atualizarConviteCampanha();
  arquivoPainel.sync();
  localStorage.setItem(chaveCampanhaCompartilhada(), codigo);
  mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);

  let criandoLuaNPC = false;
  const recarregarFichas = async () => {
    let consulta = supabase.from('campaign_characters')
      .select('id,data,tipo,owner_uid')
      .eq('campaign_id', codigo);
    if (papel === 'jogador') consulta = consulta.eq('tipo', 'pj').eq('owner_uid', auth.currentUser.uid);
    const { data, error } = await consulta;
    if (error) throw error;
    campanhaCompartilhada.fichas = (data || []).map(linha => ({
      ...linha.data,
      id: linha.id,
      tipo: linha.tipo,
      ...(linha.owner_uid ? { ownerUid: linha.owner_uid } : {})
    }));
    guardarCacheFichas(codigo, campanhaCompartilhada.fichas);
    mostrarFichasCompartilhadas(campanhaCompartilhada.fichas);
    if (personagemAberto) {
      const atualizado = campanhaCompartilhada.fichas.find(item => item.id === personagemAberto);
      if (atualizado) abrirFicha(atualizado.id);
    }

    // Lua é uma ficha NPC de campanha, separada dos registros do Arquivo da Mesa.
    // Criar uma única vez para que apareça em Fichas > NPCs para o mestre.
    if (papel === 'mestre' && !criandoLuaNPC &&
        !campanhaCompartilhada.fichas.some(ficha => ficha.id === 'npc-lua-loja')) {
      criandoLuaNPC = true;
      try {
        const lua = {
          id: 'npc-lua-loja',
          tipo: 'npc',
          titulo: 'Lua',
          classe: 'Comerciante · Proprietária da cafeteria',
          classeBase: 'especialista',
          origem: 'Comerciante',
          nex: 5,
          estagio: null,
          regras: 'ordem-v1.3-adaptado',
          historia: 'Lua é a proprietária de uma cafeteria. Reservada, observadora e sarcástica, reconhece clientes frequentes e memoriza rostos, horários e hábitos. Mantém uma loja com suprimentos úteis para investigadores.\n\nLOJA — CAFETERIA DA LUA\nCatálogo inicial: kit de investigação, lanterna compacta, pilhas extras, luvas descartáveis, gravador portátil, caderno de campo e kit de primeiros socorros. Preços e disponibilidade são definidos pelo mestre durante a sessão.\n\nFrase característica: “Vai querer o de sempre ou hoje pretende me surpreender?”',
          habilidades: ['Memória excelente', 'Observação', 'Negociação discreta'],
          imagem: '',
          atributos: { agl: 1, for: 0, int: 2, pre: 2, vig: 1 },
          pericias: Object.fromEntries(periciasRPG.map(([nome]) => [nome, 0])),
          pv: 16, pe: 3, san: 16, defesa: 10,
          pvAtual: 16, peAtual: 3, sanAtual: 16,
          ownerUid: null
        };
        await salvarFichaCompartilhada(lua);
      } catch (erro) {
        console.error('Não foi possível criar a ficha NPC da Lua.', erro);
      } finally {
        criandoLuaNPC = false;
      }
    }
  };

  const canal = supabase.channel(`campanha-fichas-${codigo}-${auth.currentUser.uid}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'campaign_characters',
      filter: `campaign_id=eq.${codigo}`
    }, () => {
      recarregarFichas().catch(erro => {
        console.error('Não foi possível atualizar as fichas compartilhadas.', erro);
      });
    })
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'character_progression',
      filter: `campaign_id=eq.${codigo}`
    }, () => {
      if (campanhaCompartilhada.codigo !== codigo) return;
      if (!$('tela-ficha').hidden && !$('aba-progressao').hidden) progressao.ficha();
      if (!$('tela-mestre').hidden && !$('master-panel-progressao').hidden) progressao.mestre();
    })
    .subscribe(estado => {
      if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') {
        console.error('Não foi possível conectar a atualização em tempo real do Supabase.');
      }
    });
  campanhaCompartilhada.pararEscuta = () => { void supabase.removeChannel(canal); };
  await recarregarFichas();

  // When a player links an existing account to the campaign, send their own
  // locally saved investigator sheets once so the GM can see them immediately.
  let fichasCompartilhadasAgora = 0;
  if (enviarFichasLocais && papel === 'jogador' && auth.currentUser?.uid) {
    const idsJaNaCampanha = new Set(campanhaCompartilhada.fichas.map(ficha => ficha.id));
    const fichasLocais = carregar('personagens').filter(ficha =>
      ficha.tipo !== 'npc' && ficha.id && !idsJaNaCampanha.has(ficha.id)
    );
    if (fichasLocais.length) {
      const linhas = fichasLocais.map(ficha => {
        const fichaJogador = { ...ficha, tipo: 'pj', ownerUid: auth.currentUser.uid };
        return {
          campaign_id: codigo,
          id: ficha.id,
          owner_uid: auth.currentUser.uid,
          tipo: 'pj',
          data: fichaJogador
        };
      });
      const { error } = await supabase.from('campaign_characters')
        .upsert(linhas, { onConflict: 'campaign_id,id' });
      if (error) {
        console.error('Não foi possível compartilhar as fichas locais ao entrar na campanha.', error);
        $('compartilhamento-status-jogador').textContent =
          'Você entrou, mas não foi possível enviar suas fichas antigas. Abra a lista de personagens e toque em “Enviar à campanha”.';
      } else {
        fichasCompartilhadasAgora = linhas.length;
        await recarregarFichas();
      }
    }
  }
  return fichasCompartilhadasAgora;
}

function atualizarConviteCampanha() {
  const painel = $('campaign-tab-invite-panel');
  if (!painel) return;
  const mestreConectado = campanhaCompartilhada.papel === 'mestre' && Boolean(campanhaCompartilhada.codigo);
  painel.hidden = !mestreConectado;
  $('remover-campanha').hidden = !mestreConectado;
  $('criar-campanha-compartilhada').disabled = mestreConectado;
  $('criar-campanha-compartilhada').hidden = mestreConectado;
  if (mestreConectado) {
    const linkConvite = new URL(window.location.pathname, window.location.origin);
    linkConvite.searchParams.set('convite', campanhaCompartilhada.codigo);
    $('campaign-tab-code-value').value = campanhaCompartilhada.codigo;
    $('campaign-tab-invite-value').value = linkConvite.toString();
    $('campaign-tab-invite-status').textContent = 'Código gerado automaticamente. Compartilhe o link com os jogadores para eles entrarem na campanha.';
    $('compartilhamento-status').textContent = 'Campanha compartilhada ativa.';
  }
}

$('remover-campanha').onclick = async () => {
  const grupo = campanhaCompartilhada;
  const usuario = auth.currentUser?.uid;
  const botao = $('remover-campanha');
  const status = $('compartilhamento-status');
  if (!usuario || grupo.papel !== 'mestre' || !grupo.codigo || botao.disabled) return;

  const identificacao = grupo.codigo.slice(-4);
  if (!confirm(`Remover a campanha com código final ${identificacao}? O convite, os vínculos dos jogadores, as fichas e os registros compartilhados serão apagados permanentemente. As fichas salvas localmente continuam no navegador.`)) return;

  botao.disabled = true;
  try {
    const { data, error } = await supabase.from('campaigns').delete()
      .eq('id', grupo.codigo).eq('owner_uid', usuario).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw Error('Campanha indisponível ou sem permissão para remover.');
    if (auth.currentUser?.uid !== usuario || campanhaCompartilhada !== grupo) return;

    grupo.pararEscuta?.();
    localStorage.removeItem(chaveCampanhaCompartilhada());
    localStorage.removeItem(chaveCacheFichas(grupo.codigo));
    await restaurarCampanhaCompartilhada();
    arquivoPainel.sync();
    status.textContent = 'Campanha removida.';
    void listarCampanhasDaConta();
  } catch (erro) {
    console.error('Não foi possível remover a campanha.', erro);
    status.textContent = 'Não foi possível remover a campanha. Atualize a página e tente novamente.';
  } finally {
    botao.disabled = false;
  }
};

$('campaign-tab-copy-invite').onclick = async () => {
  const campo = $('campaign-tab-invite-value');
  const status = $('campaign-tab-invite-status');
  try {
    await navigator.clipboard.writeText(campo.value);
    status.textContent = 'Link de convite copiado. Envie-o aos jogadores.';
  } catch {
    campo.select();
    document.execCommand('copy');
    status.textContent = 'Link selecionado e copiado.';
  }
};

$('campaign-tab-copy-code').onclick = async () => {
  const campo = $('campaign-tab-code-value');
  const status = $('campaign-tab-invite-status');
  try {
    await navigator.clipboard.writeText(campo.value);
    status.textContent = 'Código do grupo copiado.';
  } catch {
    campo.select();
    document.execCommand('copy');
    status.textContent = 'Código selecionado e copiado.';
  }
};

$('criar-campanha-compartilhada').onclick = async () => {
  if (!auth.currentUser) {
    $('compartilhamento-status').textContent = 'Entre na sua conta para criar a campanha compartilhada.';
    return;
  }
  const campanhaLocal = carregar('campanha')[0];
  const titulo = $('campanha-nome').value.trim() || campanhaLocal?.titulo;
  if (!titulo) {
    $('player-campaign-settings').open = true;
    $('campanha-nome').focus();
    $('compartilhamento-status').textContent = 'Preencha o nome da campanha para gerar o convite.';
    return;
  }
  const descricao = $('campanha-descricao').value.trim() || campanhaLocal?.descricao || '';
  const campanhaAtualizada = {
    id: campanhaLocal?.id || id(),
    titulo,
    descricao
  };
  if (!salvar('campanha', [campanhaAtualizada])) {
    $('compartilhamento-status').textContent = 'Não foi possível salvar os dados desta campanha neste navegador.';
    return;
  }
  mostrarCampanha();
  const aleatorio = new Uint8Array(8);
  crypto.getRandomValues(aleatorio);
  const codigo = Array.from(aleatorio, byte => byte.toString(16).padStart(2, '0')).join('');
  const botao = $('criar-campanha-compartilhada');
  botao.disabled = true;
  $('compartilhamento-status').textContent = 'Criando a campanha e preparando o convite…';
  try {
    const { error } = await supabase.rpc('create_campaign', {
      p_campaign_id: codigo,
      p_title: titulo,
      p_description: descricao
    });
    if (error) throw error;
    await ativarCampanhaCompartilhada(codigo);
  } catch (erro) {
    console.error('Não foi possível criar a campanha compartilhada.', erro);
    const campanhaFoiCriada = campanhaCompartilhada.papel === 'mestre' && campanhaCompartilhada.codigo === codigo;
    if (!campanhaFoiCriada) {
      $('compartilhamento-status').textContent = erro.message
        ? `Não foi possível criar o convite: ${erro.message}`
        : 'Falha ao criar a campanha compartilhada. Verifique a conexão e tente novamente.';
      botao.disabled = false;
    } else {
      $('campaign-tab-invite-panel').hidden = false;
      const linkConvite = new URL(window.location.pathname, window.location.origin);
      linkConvite.searchParams.set('convite', codigo);
      $('campaign-tab-code-value').value = codigo;
      $('campaign-tab-invite-value').value = linkConvite.toString();
      $('campaign-tab-invite-status').textContent = 'Código gerado automaticamente. Compartilhe o link com os jogadores para eles entrarem na campanha.';
    }
  }
};

async function entrarNaCampanhaComoJogador(codigo, status = $('compartilhamento-status-jogador')) {
  if (!auth.currentUser) {
    status.textContent = 'Entre na sua conta antes de vincular a campanha.';
    return false;
  }
  codigo = String(codigo || '').trim().toLowerCase();
  if (!/^[a-f0-9]{16}$/.test(codigo)) {
    status.textContent = 'Este link de convite não é válido. Peça ao mestre um novo link.';
    return false;
  }
  status.textContent = 'Entrando na campanha…';
  try {
    const { error } = await supabase.rpc('join_campaign', { p_campaign_id: codigo });
    if (error) {
      if (error.code === 'P0002') throw Error('A campanha deste convite não foi encontrada. Peça ao mestre um novo link.');
      throw error;
    }
    const fichasEnviadas = await ativarCampanhaCompartilhada(codigo);
    status.textContent = fichasEnviadas
      ? fichasEnviadas === 1
        ? '1 ficha sua apareceu para o mestre. Você entrou na campanha.'
        : `${fichasEnviadas} fichas suas apareceram para o mestre. Você entrou na campanha.`
      : 'Você entrou na campanha. Suas fichas criadas ou salvas nela aparecerão para o mestre.';
    selecionarVisaoMestre('jogadores');
    selecionarAbaVisaoJogadores('records');
    return true;
  } catch (erro) {
    console.error('Não foi possível entrar na campanha.', erro);
    status.textContent = erro.message || 'Não foi possível entrar. Confira se o link de convite ainda está ativo.';
    return false;
  }
}

$('central-campaign-join-form').onsubmit = async e => {
  e.preventDefault();
  const input = $('central-campaign-code');
  const status = $('central-campaign-join-status');
  const codigo = input.value.trim().toLowerCase();
  if (campanhaCompartilhada.papel === 'mestre' && campanhaCompartilhada.codigo === codigo) {
    status.textContent = 'Esta campanha já está conectada à sua conta como mestre. Compartilhe o código com os jogadores.';
    return;
  }
  const botao = e.currentTarget.querySelector('button[type="submit"]');
  botao.disabled = true;
  const entrou = await entrarNaCampanhaComoJogador(codigo, status);
  botao.disabled = false;
  if (entrou) {
    abrirTela('tela-mestre');
    selecionarAbaMestre('fichas');
    selecionarVisaoMestre('jogadores');
  }
};

async function processarConvitePendente() {
  const codigo = localStorage.getItem(chaveConvitePendente);
  if (!codigo || !auth.currentUser) return { tentou: false, entrou: false };
  const status = $('compartilhamento-status-jogador');
  const entrou = await entrarNaCampanhaComoJogador(codigo, status);
  if (!entrou) {
    if (/campanha deste convite não foi encontrada/i.test(status.textContent)) {
      localStorage.removeItem(chaveConvitePendente);
      history.replaceState({}, '', window.location.pathname);
    }
    return { tentou: true, entrou: false };
  }
  localStorage.removeItem(chaveConvitePendente);
  history.replaceState({}, '', window.location.pathname);
  return { tentou: true, entrou: true };
};

async function listarCampanhasDaConta() {
  const usuario = auth.currentUser?.uid;
  const form = $('linked-campaign-form');
  if (!usuario) {
    form.hidden = true;
    return;
  }
  const { data, error } = await supabase.from('campaign_members')
    .select('campaign_id, role, campaigns(title)')
    .eq('user_id', usuario);
  if (auth.currentUser?.uid !== usuario) return;
  if (error) {
    console.error('Não foi possível listar as campanhas da conta.', error);
    return;
  }
  const seletor = $('linked-campaign');
  seletor.replaceChildren(new Option('Escolha uma campanha', ''));
  for (const grupo of data || []) {
    const nome = grupo.campaigns?.title || 'Campanha';
    seletor.add(new Option(
      `${nome} · ${grupo.role === 'mestre' ? 'Mestre' : 'Jogador'} · final ${grupo.campaign_id.slice(-4)}`,
      grupo.campaign_id
    ));
  }
  seletor.value = campanhaCompartilhada.codigo;
  if (seletor.selectedIndex < 0) seletor.selectedIndex = 0;
  form.hidden = !data?.length;
}

$('linked-campaign-form').onsubmit = async evento => {
  evento.preventDefault();
  const botao = evento.currentTarget.querySelector('button');
  const status = $('linked-campaign-status');
  const codigo = $('linked-campaign').value;
  if (!codigo || botao.disabled) return;
  botao.disabled = true;
  status.textContent = 'Carregando fichas da campanha…';
  try {
    await ativarCampanhaCompartilhada(codigo, { enviarFichasLocais: false });
    abrirTela('tela-mestre');
    selecionarAbaMestre('fichas');
    selecionarVisaoMestre(campanhaCompartilhada.papel === 'mestre' ? 'mestre' : 'jogadores');
    status.textContent = '';
  } catch (erro) {
    console.error('Não foi possível abrir a campanha.', erro);
    status.textContent = 'Não foi possível carregar a campanha. Tente novamente.';
  } finally {
    botao.disabled = false;
  }
};

async function restaurarCampanhaCompartilhada() {
  const codigo = localStorage.getItem(chaveCampanhaCompartilhada());
  if (!codigo) {
    campanhaCompartilhada = {
      codigo: '',
      papel: '',
      fichas: [],
      pararEscuta: null
    };
    atualizarConviteCampanha();
    $('criar-campanha-compartilhada').disabled = false;
    mostrarFichasCompartilhadas([]);
    return;
  }

  try {
    await ativarCampanhaCompartilhada(codigo, { enviarFichasLocais: false });
  } catch (erro) {
    console.error('Não foi possível restaurar a campanha compartilhada.', erro);
  }
}

$('form-campanha').onsubmit = e => {
  e.preventDefault();

  const titulo = $('campanha-nome').value.trim();
  const descricao = $('campanha-descricao').value.trim();

  if (!titulo) return;

  const campanhaAnterior = carregar('campanha')[0];

  if (salvar('campanha', [{
    id: campanhaAnterior?.id || id(),
    titulo,
    descricao
  }])) {
    $('campanha-status').textContent = 'Campanha salva.';
  }
};

function dataLocalHoje() {
  const hoje = new Date();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${hoje.getFullYear()}-${mes}-${dia}`;
}

$('form-objetivo').onsubmit = e => {
  e.preventDefault();

  const titulo = $('objetivo-nome').value.trim();
  const descricao = $('objetivo-descricao').value.trim();

  if (!titulo) return;

  const registros = carregar('objetivos');
  registros.push({ id: id(), titulo, descricao });

  if (salvar('objetivos', registros)) {
    $('form-objetivo').reset();
    mostrarRegistros('objetivos', 'lista-objetivos');
  }
};

/* ==========================================
   ROLAGEM DE DADOS
========================================== */

function rolarDado(lados) {
  const numero = new Uint32Array(1);
  const limite = 4294967296;
  const aceito = limite - (limite % lados);

  do {
    crypto.getRandomValues(numero);
  } while (numero[0] >= aceito);

  return numero[0] % lados + 1;
}

const MOVIMENTO_REDUZIDO = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DURACAO_ANIMACAO_DADO = MOVIMENTO_REDUZIDO ? 50 : 1100;
const DURACAO_ROLAGEM_DADOS = MOVIMENTO_REDUZIDO ? 50 : 1850;
const AudioContextDados = window.AudioContext || window.webkitAudioContext;
let contextoSom;
let saidaSomDados;

function somDadosRPG(quantidadeDados = 1) {
  if (!AudioContextDados) {
    console.warn('Este navegador não oferece suporte ao áudio da rolagem de dados.');
    return;
  }

  contextoSom ??= new AudioContextDados();
  const ctx = contextoSom;

  if (!saidaSomDados) {
    const compressor = ctx.createDynamicsCompressor();
    saidaSomDados = ctx.createGain();
    saidaSomDados.gain.value = 0.7;
    compressor.threshold.value = -12;
    compressor.knee.value = 6;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    saidaSomDados.connect(compressor);
    compressor.connect(ctx.destination);
  }

  const reproduzir = () => {
    const inicio = ctx.currentTime + 0.02;
    const duracao = 0.045;
    const buffer = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * duracao),
      ctx.sampleRate
    );
    const amostras = buffer.getChannelData(0);

    for (let indice = 0; indice < amostras.length; indice += 1) {
      const progresso = indice / amostras.length;
      amostras[indice] =
        (Math.random() * 2 - 1) * Math.pow(1 - progresso, 5);
    }

    const batidas = [
      [0.00, 0.7, 900],
      [0.08, 0.9, 1200],
      [0.15, 0.6, 850],
      [0.24, 0.8, 1100],
      [0.34, 0.5, 1300],
      [0.46, 0.4, 950],
      [0.59, 0.3, 1250],
      [0.75, 0.2, 1000],
      [0.94, 0.15, 800]
    ];
    const reducaoVolume = 1 / Math.sqrt(Math.min(Math.max(quantidadeDados, 1), 12));

    batidas.forEach(([tempo, volume, frequencia]) => {
      const instante = inicio + tempo;
      const fonte = ctx.createBufferSource();
      const filtro = ctx.createBiquadFilter();
      const ganho = ctx.createGain();
      fonte.buffer = buffer;
      filtro.type = 'bandpass';
      filtro.frequency.setValueAtTime(frequencia, instante);
      filtro.Q.setValueAtTime(0.8, instante);
      ganho.gain.setValueAtTime(0.0001, instante);
      ganho.gain.exponentialRampToValueAtTime(
        volume * reducaoVolume,
        instante + 0.003
      );
      ganho.gain.exponentialRampToValueAtTime(0.0001, instante + duracao);
      fonte.connect(filtro);
      filtro.connect(ganho);
      ganho.connect(saidaSomDados);
      fonte.start(instante);
      fonte.stop(instante + duracao);
    });
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(reproduzir).catch(erro => {
      console.warn('Não foi possível iniciar o som dos dados.', erro);
    });
    return;
  }

  reproduzir();
}

const MODELOS_DADOS = {
  4: [
    { pontos: '60,5 8,103 60,84', valor: '1' },
    { pontos: '60,5 112,103 60,84', valor: '2' },
    { pontos: '8,103 112,103 60,84', valor: '3' }
  ],
  6: [
    { pontos: '60,8 105,32 60,57 15,32', valor: '2' },
    { pontos: '15,32 60,57 60,108 15,82', valor: '5' },
    { pontos: '60,57 105,32 105,82 60,108', valor: '1' }
  ],
  8: [
    { pontos: '60,7 8,60 60,60', valor: '1' },
    { pontos: '60,7 112,60 60,60', valor: '3' },
    { pontos: '8,60 60,113 60,60', valor: '5' },
    { pontos: '112,60 60,113 60,60', valor: '7' }
  ],
  10: Array.from({ length: 10 }, (_, indice) => {
    const angulo = (-90 + indice * 36) * Math.PI / 180;
    const proximo = (-90 + (indice + 1) * 36) * Math.PI / 180;
    const x = 60 + Math.cos(angulo) * 53;
    const y = 60 + Math.sin(angulo) * 53;
    const proximoX = 60 + Math.cos(proximo) * 53;
    const proximoY = 60 + Math.sin(proximo) * 53;
    return {
      pontos: `60,60 ${x.toFixed(2)},${y.toFixed(2)} ${proximoX.toFixed(2)},${proximoY.toFixed(2)}`,
      valor: String(indice + 1)
    };
  }),
  12: [
    { pontos: '60,5 86,16 103,38 86,51 60,41', valor: '1' },
    { pontos: '103,38 111,64 98,88 79,75 86,51', valor: '2' },
    { pontos: '98,88 76,107 49,107 54,83 79,75', valor: '3' },
    { pontos: '49,107 24,96 9,73 33,64 54,83', valor: '4' },
    { pontos: '9,73 9,45 24,22 42,42 33,64', valor: '5' },
    { pontos: '24,22 60,5 60,41 42,42', valor: '6' },
    { pontos: '60,41 86,51 79,75 54,83 33,64 42,42', valor: '7' }
  ],
  20: [
    { pontos: '60,5 105,30 60,60', valor: '3' },
    { pontos: '105,30 112,82 60,60', valor: '8' },
    { pontos: '112,82 60,112 60,60', valor: '20' },
    { pontos: '60,112 8,82 60,60', valor: '11' },
    { pontos: '8,82 15,30 60,60', valor: '5' },
    { pontos: '15,30 60,5 60,60', valor: '14' }
  ],
  100: Array.from({ length: 10 }, (_, indice) => {
    const angulo = (-90 + indice * 36) * Math.PI / 180;
    const proximo = (-90 + (indice + 1) * 36) * Math.PI / 180;
    const x = 60 + Math.cos(angulo) * 53;
    const y = 60 + Math.sin(angulo) * 53;
    const proximoX = 60 + Math.cos(proximo) * 53;
    const proximoY = 60 + Math.sin(proximo) * 53;
    return {
      pontos: `60,60 ${x.toFixed(2)},${y.toFixed(2)} ${proximoX.toFixed(2)},${proximoY.toFixed(2)}`,
      valor: String(indice * 10).padStart(2, '0')
    };
  })
};

let proximoGradienteDado = 0;

const PALETAS_DADOS = new Map([
  [4, { destaque: '#22c55e', faces: [
    ['#86efac', '#22c55e', '#08753c'],
    ['#4ade80', '#16a34a', '#065f35'],
    ['#bbf7d0', '#15803d', '#064e3b'],
    ['#34d399', '#047857', '#064e3b']
  ] }],
  [6, { destaque: '#20bfd0', faces: [
    ['#8ff5ff', '#20bfd0', '#087f91'],
    ['#4dd8e8', '#0ea5b7', '#075985'],
    ['#cffafe', '#0891b2', '#164e63'],
    ['#22d3ee', '#0e7490', '#164e63']
  ] }],
  [8, { destaque: '#a855f7', faces: [
    ['#e9b5ff', '#a855f7', '#6313a3'],
    ['#d08cff', '#9333ea', '#581c87'],
    ['#f3e8ff', '#7e22ce', '#4c1d95'],
    ['#c084fc', '#7e22ce', '#3b0764']
  ] }],
  [10, { destaque: '#ec4899', faces: [
    ['#ffb4db', '#ec4899', '#a21b62'],
    ['#f472b6', '#db2777', '#831843'],
    ['#fce7f3', '#be185d', '#701a43'],
    ['#fb7185', '#be185d', '#881337']
  ] }],
  [12, { destaque: '#e53935', faces: [
    ['#ffaaa2', '#e53935', '#8e1717'],
    ['#ff817c', '#ce1d2c', '#4b0b16'],
    ['#ffd0b5', '#ad1828', '#390712'],
    ['#e95450', '#941321', '#28050d']
  ] }],
  [20, { destaque: '#ff6500', faces: [
    ['#ffd18a', '#ff6500', '#b53200'],
    ['#ffad42', '#f45100', '#9a3412'],
    ['#ffedd5', '#ea580c', '#7c2d12'],
    ['#fb923c', '#c2410c', '#7c2d12']
  ] }],
  [100, { destaque: '#eab308', faces: [
    ['#fff0a6', '#eab308', '#9f6b00'],
    ['#facc15', '#ca8a04', '#854d0e'],
    ['#fef9c3', '#a16207', '#713f12'],
    ['#fde047', '#b45309', '#78350f']
  ] }]
]);

/* ---------- Cor escolhida pelo jogador ---------- */
const CHAVE_COR_DADOS = 'arquivo-cinza-cor-dados';
const CORES_RAPIDAS_DADOS = [
  { nome: 'Original', cor: '' },
  { nome: 'Vermelho', cor: '#e53935' },
  { nome: 'Laranja', cor: '#ff6500' },
  { nome: 'Dourado', cor: '#eab308' },
  { nome: 'Verde', cor: '#22c55e' },
  { nome: 'Ciano', cor: '#20bfd0' },
  { nome: 'Azul', cor: '#3b82f6' },
  { nome: 'Roxo', cor: '#a855f7' },
  { nome: 'Rosa', cor: '#ec4899' },
  { nome: 'Prata', cor: '#9ca3af' },
  { nome: 'Sombra', cor: '#3f3f46' }
];

function lerCorDados() {
  try {
    const cor = localStorage.getItem(CHAVE_COR_DADOS) || '';
    return /^#[0-9a-f]{6}$/i.test(cor) ? cor : '';
  } catch {
    return '';
  }
}

let corDadosEscolhida = lerCorDados();

function misturarCor(hex, alvo, quanto) {
  const n = parseInt(hex.slice(1), 16);
  const canais = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map(c => Math.round(c + (alvo - c) * quanto));
  return '#' + canais.map(c => c.toString(16).padStart(2, '0')).join('');
}

function paletaDaCor(hex) {
  const claro = q => misturarCor(hex, 255, q);
  const escuro = q => misturarCor(hex, 0, q);
  return {
    destaque: hex,
    faces: [
      [claro(0.55), hex, escuro(0.45)],
      [claro(0.35), escuro(0.1), escuro(0.6)],
      [claro(0.75), escuro(0.2), escuro(0.65)],
      [claro(0.25), escuro(0.3), escuro(0.7)]
    ]
  };
}

function paletaAtualDados(lados) {
  return corDadosEscolhida
    ? paletaDaCor(corDadosEscolhida)
    : (PALETAS_DADOS.get(lados) || PALETAS_DADOS.get(12));
}

function redesenharTodosDados() {
  if (typeof renderizarSeletoresDados === 'function' && $('seletores')) {
    try { renderizarSeletoresDados(); } catch { /* ainda carregando */ }
  }
  document.querySelectorAll('.dice-3d, .dice-2d').forEach(dado => {
    const lados = Number(dado.dataset.sides);
    if (lados) desenharDado(dado, lados);
  });
}

function aplicarCorDados(cor) {
  corDadosEscolhida = cor;
  try {
    if (cor) localStorage.setItem(CHAVE_COR_DADOS, cor);
    else localStorage.removeItem(CHAVE_COR_DADOS);
  } catch { /* sem armazenamento */ }
  document.querySelectorAll('#dice-color-swatches button').forEach(botao => {
    botao.setAttribute('aria-pressed', String(botao.dataset.cor === cor));
  });
  if (cor && $('dice-color-picker')) $('dice-color-picker').value = cor;
  redesenharTodosDados();
}

function montarSeletorCorDados() {
  const area = $('dice-color-swatches');
  if (!area) return;
  CORES_RAPIDAS_DADOS.forEach(({ nome, cor }) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'dice-color-swatch' + (cor ? '' : ' is-original');
    botao.dataset.cor = cor;
    botao.title = nome;
    botao.setAttribute('aria-label', `Dados ${nome.toLowerCase()}`);
    botao.setAttribute('aria-pressed', String(cor === corDadosEscolhida));
    if (cor) botao.style.setProperty('--swatch', cor);
    botao.addEventListener('click', () => aplicarCorDados(cor));
    area.appendChild(botao);
  });
  const seletor = $('dice-color-picker');
  if (corDadosEscolhida) seletor.value = corDadosEscolhida;
  seletor.addEventListener('input', () => aplicarCorDados(seletor.value.toLowerCase()));
}

function desenharDado(dado, lados) {
  const svg = dado.querySelector('.dice-model');
  const faces = MODELOS_DADOS[lados];
  if (!svg || !faces) return;

  svg.replaceChildren();
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const paleta = paletaAtualDados(lados);
  dado.style.setProperty('--dice-accent', paleta.destaque);

  faces.forEach((_, indice) => {
    const gradiente = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    const gradienteId = `dice-gradient-${proximoGradienteDado}-${indice}`;
    gradiente.setAttribute('id', gradienteId);
    gradiente.setAttribute('x1', '0');
    gradiente.setAttribute('y1', '0');
    gradiente.setAttribute('x2', '1');
    gradiente.setAttribute('y2', '1');
    paleta.faces[indice % paleta.faces.length].forEach((cor, parada) => {
      const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
      stop.setAttribute('offset', `${parada * 50}%`);
      stop.setAttribute('stop-color', cor);
      gradiente.appendChild(stop);
    });
    defs.appendChild(gradiente);
  });
  proximoGradienteDado += 1;
  svg.appendChild(defs);

  const profundidade = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  profundidade.setAttribute('class', 'dice-body-depth');
  profundidade.setAttribute('transform', 'translate(0 5)');
  faces.forEach(face => {
    const lateral = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    lateral.setAttribute('points', face.pontos);
    lateral.setAttribute('fill', '#12080b');
    lateral.setAttribute('stroke', '#090507');
    lateral.setAttribute('stroke-width', '2');
    lateral.setAttribute('stroke-linejoin', 'round');
    profundidade.appendChild(lateral);
  });
  svg.appendChild(profundidade);

  faces.forEach((face, indice) => {
    const poligono = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poligono.setAttribute('points', face.pontos);
    poligono.setAttribute('class', `dice-facet dice-facet-${indice % 4}`);
    poligono.setAttribute('fill', `url(#dice-gradient-${proximoGradienteDado - 1}-${indice})`);
    svg.appendChild(poligono);

    const pontos = face.pontos.split(' ').map(ponto => ponto.split(',').map(Number));
    const centroX = pontos.reduce((soma, ponto) => soma + ponto[0], 0) / pontos.length;
    const centroY = pontos.reduce((soma, ponto) => soma + ponto[1], 0) / pontos.length;
    const bevel = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    bevel.setAttribute('points', pontos.map(([x, y]) =>
      `${(centroX + (x - centroX) * 0.82).toFixed(1)},${(centroY + (y - centroY) * 0.82).toFixed(1)}`
    ).join(' '));
    bevel.setAttribute('class', 'dice-facet-bevel');
    svg.appendChild(bevel);

    const numero = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    numero.setAttribute('x', centroX.toFixed(1));
    numero.setAttribute('y', (centroY + 3).toFixed(1));
    numero.setAttribute('class', 'dice-facet-number');
    numero.textContent = face.valor;
    svg.appendChild(numero);
  });
}

document.querySelectorAll('.dice-3d').forEach(dado => {
  desenharDado(dado, Number(dado.dataset.sides));
});
montarSeletorCorDados();

const quantidadesDados = new Map(
  [4, 6, 8, 10, 12, 20, 100].map(lados => [lados, 0])
);
const MAX_DADOS_POR_TIPO = 10;
const historicoRolagens = [];
const LIMITE_DADOS_POR_ROLAGEM = 12;
let rolagemDadosAtiva = false;
const iconesDados = new Map([
  [4, '△'],
  [6, '⬡'],
  [8, '◇'],
  [10, '⬠'],
  [12, '⬡'],
  [20, '✧'],
  [100, '⬡']
]);

function criarDado2D(tipo, valor = null) {
  const cartao = document.createElement('div');
  cartao.className = 'rolled-die dice-2d-card';
  cartao.setAttribute('aria-label', valor === null
    ? `Dado de ${tipo} lados`
    : `Dado de ${tipo} lados: resultado ${valor}`);

  const titulo = document.createElement('strong');
  titulo.className = 'dice-2d-title';
  titulo.textContent = `D${tipo}`;

  const dado = document.createElement('div');
  dado.className = 'dice-2d';
  dado.dataset.sides = String(tipo);
  const direcaoGiro = Math.random() < 0.5 ? -1 : 1;
  const giroX = (360 + Math.floor(Math.random() * 3) * 180) *
    (Math.random() < 0.5 ? -1 : 1);
  const giroY = (540 + Math.floor(Math.random() * 2) * 180) *
    (Math.random() < 0.5 ? -1 : 1);
  const giroZ = direcaoGiro * (360 + Math.floor(Math.random() * 3) * 180);
  const etapasRolagem = [
    [14, 0.16, -12, -32],
    [34, 0.4, 26, -68],
    [52, 0.61, 18, -8],
    [68, 0.78, -16, -40],
    [84, 0.92, 7, -5],
    [94, 1, 0, -14],
    [100, 1, 0, 0]
  ];
  etapasRolagem.forEach(([etapa, fator, x, y]) => {
    dado.style.setProperty(`--dice-spin-x-${etapa}`, `${giroX * fator}deg`);
    dado.style.setProperty(`--dice-spin-y-${etapa}`, `${giroY * fator}deg`);
    dado.style.setProperty(`--dice-spin-z-${etapa}`, `${giroZ * fator}deg`);
    dado.style.setProperty(`--dice-x-${etapa}`, `${x * direcaoGiro}px`);
    dado.style.setProperty(`--dice-y-${etapa}`, `${y}px`);
  });
  const desenho = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  desenho.classList.add('dice-model');
  desenho.setAttribute('viewBox', '0 0 120 120');
  desenho.setAttribute('aria-hidden', 'true');
  dado.appendChild(desenho);
  desenharDado(dado, tipo);

  if (tipo === 6) {
    dado.classList.add('has-d6-cube');
    const cubo = document.createElement('div');
    cubo.className = 'dice-cube-d6';
    cubo.setAttribute('aria-hidden', 'true');
    [
      ['frente', 1],
      ['tras', 6],
      ['direita', 3],
      ['esquerda', 4],
      ['cima', 2],
      ['baixo', 5]
    ].forEach(([face, numero]) => {
      const elementoFace = document.createElement('span');
      elementoFace.className = `dice-cube-d6-face ${face}`;
      elementoFace.textContent = String(numero);
      cubo.appendChild(elementoFace);
    });
    dado.appendChild(cubo);
  }

  const resultado = document.createElement('span');
  resultado.className = 'rolled-die-result';
  resultado.textContent = valor === null ? 'Pronto' : `Resultado: ${valor}`;

  if (tipo === 6 && valor !== null) {
    dado.dataset.result = String(valor);
  }

  cartao.append(titulo, dado, resultado);
  return cartao;
}

function animarCuboD6(dado, resultado) {
  const cubo = dado.querySelector('.dice-cube-d6');
  if (!cubo || !resultado) return;

  const posicoes = new Map([
    [1, [-12, -18]],
    [2, [-78, -18]],
    [3, [-12, -72]],
    [4, [-12, 108]],
    [5, [78, -18]],
    [6, [-12, 162]]
  ]);
  const [alvoX, alvoY] = posicoes.get(resultado);
  const rotacaoInicialX = -25;
  const rotacaoInicialY = -30;
  const rotacaoFinalX = rotacaoInicialX + 720 +
    ((alvoX - rotacaoInicialX) % 360 + 360) % 360;
  const rotacaoFinalY = rotacaoInicialY + 720 +
    ((alvoY - rotacaoInicialY) % 360 + 360) % 360;
  const etapasCubo = [
    [14, 0.14],
    [34, 0.38],
    [52, 0.6],
    [68, 0.78],
    [84, 0.92],
    [94, 1],
    [100, 1]
  ];

  etapasCubo.forEach(([etapa, progresso]) => {
    const oscilacao = Math.sin(progresso * Math.PI * 4) * 42;
    cubo.style.setProperty(
      `--cube-rotate-x-${etapa}`,
      `${rotacaoInicialX + (rotacaoFinalX - rotacaoInicialX) * progresso + oscilacao}deg`
    );
    cubo.style.setProperty(
      `--cube-rotate-y-${etapa}`,
      `${rotacaoInicialY + (rotacaoFinalY - rotacaoInicialY) * progresso - oscilacao}deg`
    );
  });
  cubo.style.setProperty('--cube-rotate-x-final', `${rotacaoFinalX}deg`);
  cubo.style.setProperty('--cube-rotate-y-final', `${rotacaoFinalY}deg`);
  cubo.style.transform = `rotateX(${rotacaoFinalX}deg) rotateY(${rotacaoFinalY}deg)`;
  if (MOVIMENTO_REDUZIDO) return;

  cubo.classList.add('is-rolling');
  void cubo.offsetWidth;
}

function mostrarDadosIniciais2D() {
  const cenario = $('cenario-dados');
  cenario.replaceChildren();
  cenario.classList.remove('has-three-dice');
  cenarioDados3D.palco.classList.remove('has-three-dice');
  if (cenarioDados3D.renderer) removerDadosCenario3D();
  [6, 20, 12].forEach(lados => {
    cenario.appendChild(criarDado2D(lados));
  });
}

const cenarioDados3D = {
  biblioteca: null,
  cena: null,
  camera: null,
  renderer: null,
  objetos: [],
  observer: null,
  quadro: 0,
  pronto: null,
  palco: $('cenario-dados').closest('.dice-playfield')
};

function inicializarCenarioDados3D() {
  if (cenarioDados3D.pronto) return cenarioDados3D.pronto;

  cenarioDados3D.pronto = import(
    'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'
  ).then(THREE => {
    cenarioDados3D.biblioteca = THREE;
    cenarioDados3D.cena = new THREE.Scene();
    cenarioDados3D.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    cenarioDados3D.camera.position.set(0, 9, 14);
    cenarioDados3D.camera.lookAt(0, -0.45, 0);

    cenarioDados3D.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true
    });
    cenarioDados3D.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    cenarioDados3D.renderer.outputColorSpace = THREE.SRGBColorSpace;
    cenarioDados3D.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    cenarioDados3D.renderer.toneMappingExposure = 1.15;
    cenarioDados3D.renderer.shadowMap.enabled = true;
    cenarioDados3D.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    cenarioDados3D.renderer.domElement.className = 'dice-three-canvas';
    cenarioDados3D.renderer.domElement.setAttribute('aria-hidden', 'true');
    cenarioDados3D.palco.appendChild(cenarioDados3D.renderer.domElement);

    cenarioDados3D.cena.add(new THREE.HemisphereLight(0xffedf1, 0x160b18, 1.65));

    const luzPrincipal = new THREE.DirectionalLight(0xfff1e8, 3.4);
    luzPrincipal.position.set(-4, 9, 7);
    luzPrincipal.castShadow = true;
    luzPrincipal.shadow.mapSize.set(1024, 1024);
    luzPrincipal.shadow.camera.left = -14;
    luzPrincipal.shadow.camera.right = 14;
    luzPrincipal.shadow.camera.top = 14;
    luzPrincipal.shadow.camera.bottom = -14;
    luzPrincipal.shadow.bias = -0.001;
    const luzRecorte = new THREE.DirectionalLight(0xc7d9ff, 1.8);
    luzRecorte.position.set(3, 4, -6);
    cenarioDados3D.cena.add(luzRecorte);
    cenarioDados3D.cena.add(luzPrincipal);

    const luzVermelha = new THREE.PointLight(0xc52c2c, 70);
    luzVermelha.position.set(5, 5, 1);
    cenarioDados3D.cena.add(luzVermelha);

    const piso = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({
        color: 0x281715,
        roughness: 0.95,
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      })
    );
    piso.receiveShadow = true;
    piso.rotation.x = -Math.PI / 2;
    piso.position.y = -1.52;
    cenarioDados3D.cena.add(piso);

    cenarioDados3D.observer = new ResizeObserver(redimensionarCenarioDados3D);
    cenarioDados3D.observer.observe(cenarioDados3D.palco);
    cenarioDados3D.observer.observe($('cenario-dados'));
    redimensionarCenarioDados3D();
    return true;
  }).catch(erro => {
    cenarioDados3D.renderer?.dispose();
    cenarioDados3D.renderer?.domElement.remove();
    cenarioDados3D.renderer = null;
    console.error('Não foi possível iniciar a mesa 3D; usando a animação alternativa.', erro);
    cenarioDados3D.pronto = Promise.resolve(false);
    return false;
  });

  return cenarioDados3D.pronto;
}

function redimensionarCenarioDados3D() {
  const { palco, renderer, camera } = cenarioDados3D;
  if (!renderer || !camera) return;

  const largura = palco.clientWidth;
  const altura = palco.clientHeight;
  if (!largura || !altura) return;

  camera.aspect = largura / altura;
  camera.updateProjectionMatrix();
  renderer.setSize(largura, altura, false);
  if (!cenarioDados3D.quadro) renderer.render(cenarioDados3D.cena, camera);
}

function geometriaDado3D(lados) {
  const THREE = cenarioDados3D.biblioteca;
  if (lados === 4) return new THREE.TetrahedronGeometry(1);
  if (lados === 6) return new THREE.BoxGeometry(1.5, 1.5, 1.5);
  if (lados === 8) return new THREE.OctahedronGeometry(1);
  if (lados === 12) return new THREE.DodecahedronGeometry(1);
  if (lados === 20) return new THREE.IcosahedronGeometry(1);
  if (lados === 100) {
    return new THREE.CylinderGeometry(0.9, 0.9, 1.45, 10, 1);
  }

  const vertices = [0, 1.3, 0];
  const indices = [];
  const segmentos = 10;
  for (let indice = 0; indice < segmentos; indice += 1) {
    const angulo = 2 * Math.PI * indice / segmentos;
    vertices.push(Math.cos(angulo) * 0.95, 0, Math.sin(angulo) * 0.95);
  }
  vertices.push(0, -1.3, 0);
  for (let indice = 0; indice < segmentos; indice += 1) {
    const atual = 1 + indice;
    const proximo = 1 + (indice + 1) % segmentos;
    indices.push(0, atual, proximo, segmentos + 1, proximo, atual);
  }

  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3)
  );
  geometria.setIndex(indices);
  geometria.computeVertexNormals();
  return geometria;
}

function adicionarNumerosFacesDado3D(grupo, geometria, lados) {
  const THREE = cenarioDados3D.biblioteca;
  const geometriaFaces = geometria.index ? geometria.toNonIndexed() : geometria;
  const posicoes = geometriaFaces.getAttribute('position');
  const centroForma = new THREE.Vector3();
  for (let indice = 0; indice < posicoes.count; indice += 1) {
    centroForma.add(new THREE.Vector3().fromBufferAttribute(posicoes, indice));
  }
  centroForma.divideScalar(posicoes.count);

  const faces = new Map();
  const verticeA = new THREE.Vector3();
  const verticeB = new THREE.Vector3();
  const verticeC = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let indice = 0; indice < posicoes.count; indice += 3) {
    verticeA.fromBufferAttribute(posicoes, indice);
    verticeB.fromBufferAttribute(posicoes, indice + 1);
    verticeC.fromBufferAttribute(posicoes, indice + 2);
    normal.subVectors(verticeB, verticeA)
      .cross(new THREE.Vector3().subVectors(verticeC, verticeA))
      .normalize();

    const centroTriangulo = verticeA.clone().add(verticeB).add(verticeC)
      .divideScalar(3);
    if (normal.dot(centroTriangulo.clone().sub(centroForma)) < 0) {
      normal.negate();
    }

    const distancia = normal.dot(centroTriangulo);
    const chave = [
      normal.x.toFixed(3),
      normal.y.toFixed(3),
      normal.z.toFixed(3),
      distancia.toFixed(3)
    ].join(':');
    let face = faces.get(chave);
    if (!face) {
      face = {
        normal: normal.clone(),
        centro: new THREE.Vector3(),
        quantidadeVertices: 0,
        menorAresta: Infinity,
        pontos: new Map()
      };
      faces.set(chave, face);
    }
    face.centro.add(verticeA).add(verticeB).add(verticeC);
    face.quantidadeVertices += 3;
    [verticeA, verticeB, verticeC].forEach(vertice => {
      face.pontos.set(
        `${vertice.x.toFixed(4)}:${vertice.y.toFixed(4)}:${vertice.z.toFixed(4)}`,
        vertice.clone()
      );
    });
    face.menorAresta = Math.min(
      face.menorAresta,
      verticeA.distanceTo(verticeB),
      verticeB.distanceTo(verticeC),
      verticeC.distanceTo(verticeA)
    );
  }

  if (geometriaFaces !== geometria) geometriaFaces.dispose();

  const facesNumeradas = [...faces.values()]
    .filter(face => lados !== 100 || Math.abs(face.normal.y) < 0.5)
    .sort((a, b) => {
      const anguloA = Math.atan2(a.normal.z, a.normal.x);
      const anguloB = Math.atan2(b.normal.z, b.normal.x);
      return Math.abs(a.normal.y - b.normal.y) > 0.5
        ? b.normal.y - a.normal.y
        : anguloA - anguloB;
    });
  const numeros = lados === 100
    ? Array.from({ length: 10 }, (_, indice) => String(indice * 10).padStart(2, '0'))
    : Array.from({ length: lados }, (_, indice) => String(indice + 1));
  const paleta = paletaAtualDados(lados);
  const corDetalhe = new THREE.Color(paleta.destaque);
  const materialContorno = new THREE.LineBasicMaterial({
    color: corDetalhe.clone().lerp(new THREE.Color(0xffffff), 0.38),
    transparent: true,
    opacity: 0.62,
    depthWrite: false
  });

  const rotulos = [];
  facesNumeradas.forEach((face, indice) => {
    face.centro.divideScalar(face.quantidadeVertices);
    const pontosFace = [...face.pontos.values()];
    const eixoReferencia = Math.abs(face.normal.y) > 0.9
      ? new THREE.Vector3(1, 0, 0)
      : new THREE.Vector3(0, 1, 0);
    const eixoX = new THREE.Vector3().crossVectors(eixoReferencia, face.normal).normalize();
    const eixoY = new THREE.Vector3().crossVectors(face.normal, eixoX).normalize();
    pontosFace.sort((a, b) => {
      const deslocamentoA = a.clone().sub(face.centro);
      const deslocamentoB = b.clone().sub(face.centro);
      const anguloA = Math.atan2(deslocamentoA.dot(eixoY), deslocamentoA.dot(eixoX));
      const anguloB = Math.atan2(deslocamentoB.dot(eixoY), deslocamentoB.dot(eixoX));
      return anguloA - anguloB;
    });
    const pontosBiselados = pontosFace.map(ponto =>
      face.centro.clone().addScaledVector(ponto.clone().sub(face.centro), 0.88)
        .addScaledVector(face.normal, 0.012)
    );
    const geometriaContorno = new THREE.BufferGeometry().setFromPoints(pontosBiselados);
    const contorno = new THREE.LineLoop(geometriaContorno, materialContorno);
    contorno.renderOrder = 1;
    grupo.add(contorno);

    const texto = numeros[indice % numeros.length];
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Não foi possível criar os números das faces 3D.');

    contexto.scale(2, 2);
    let tamanhoFonte = 156;
    contexto.font = `600 ${tamanhoFonte}px Arial`;
    while (contexto.measureText(texto).width > 220) {
      tamanhoFonte -= 8;
      contexto.font = `600 ${tamanhoFonte}px Arial`;
    }
    contexto.textAlign = 'center';
    contexto.textBaseline = 'middle';
    contexto.lineJoin = 'round';
    contexto.shadowColor = '#000';
    contexto.shadowBlur = 5;
    contexto.shadowOffsetY = 2;
    contexto.lineWidth = 9;
    contexto.strokeStyle = '#100608';
    contexto.strokeText(texto, 128, 130);
    contexto.lineWidth = 3;
    contexto.strokeStyle = '#ffd4df';
    contexto.strokeText(texto, 128, 130);
    contexto.fillStyle = '#fffdf7';
    contexto.fillText(texto, 128, 130);

    const textura = new THREE.CanvasTexture(canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = Math.min(4, cenarioDados3D.renderer.capabilities.getMaxAnisotropy());
    const numero = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: textura,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: THREE.DoubleSide
      })
    );
    numero.position.copy(face.centro).addScaledVector(face.normal, 0.025);
    const tamanho = Math.min(0.92, face.menorAresta * 0.9);
    numero.scale.set(tamanho, tamanho, 1);
    numero.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face.normal);
    numero.renderOrder = 2;
    grupo.add(numero);
    rotulos.push({ sprite: numero, normal: face.normal, valor: Number(texto) });
  });
  return rotulos;
}

function criarTexturaGranuladaDado3D() {
  const THREE = cenarioDados3D.biblioteca;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('Não foi possível criar a textura do dado 3D.');

  const imagem = contexto.createImageData(canvas.width, canvas.height);
  for (let indice = 0; indice < imagem.data.length; indice += 4) {
    const ruido = 104 + ((indice * 37 + Math.floor(indice / 128) * 17) % 54);
    imagem.data[indice] = ruido;
    imagem.data[indice + 1] = ruido;
    imagem.data[indice + 2] = ruido;
    imagem.data[indice + 3] = 255;
  }
  contexto.putImageData(imagem, 0, 0);

  const textura = new THREE.CanvasTexture(canvas);
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.RepeatWrapping;
  textura.repeat.set(2, 2);
  return textura;
}

function atualizarVisibilidadeNumerosDado3D(dado) {
  const camera = cenarioDados3D.camera;
  dado.numerosFaces.forEach(({ sprite, normal }) => {
    const normalMundo = normal.clone().applyQuaternion(dado.grupo.quaternion);
    const posicaoMundo = sprite.position.clone()
      .applyQuaternion(dado.grupo.quaternion)
      .add(dado.grupo.position);
    const direcaoCamera = camera.position.clone().sub(posicaoMundo).normalize();
    sprite.visible = normalMundo.dot(direcaoCamera) > 0.05;
  });
}

function criarTexturaDado3D(texto) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('Não foi possível criar o rótulo do dado 3D.');

  contexto.fillStyle = '#f4dfc5';
  contexto.font = 'bold 100px Georgia';
  contexto.textAlign = 'center';
  contexto.textBaseline = 'middle';
  contexto.shadowColor = '#000';
  contexto.shadowBlur = 12;
  contexto.fillText(texto, 128, 132);
  return new cenarioDados3D.biblioteca.CanvasTexture(canvas);
}

function removerDadosCenario3D() {
  const { cena, objetos } = cenarioDados3D;
  objetos.forEach(({ grupo, sombra }) => {
    cena.remove(grupo, sombra);
    grupo.traverse(objeto => {
      objeto.geometry?.dispose();
      const materiais = Array.isArray(objeto.material)
        ? objeto.material
        : [objeto.material];
      materiais.forEach(material => {
        material?.map?.dispose();
        material?.dispose();
      });
    });
    sombra.geometry.dispose();
    sombra.material.dispose();
  });
  cenarioDados3D.objetos = [];
  if (cenarioDados3D.renderer && cena) {
    cenarioDados3D.renderer.render(cena, cenarioDados3D.camera);
  }
}

function posicionarDado3D(elemento) {
  const { biblioteca: THREE, camera, renderer } = cenarioDados3D;
  const areaCanvas = renderer.domElement.getBoundingClientRect();
  const caixa = elemento.getBoundingClientRect();
  const pontoTela = new THREE.Vector2(
    ((caixa.left + caixa.width / 2 - areaCanvas.left) / areaCanvas.width) * 2 - 1,
    -((caixa.top + caixa.height / 2 - areaCanvas.top) / areaCanvas.height) * 2 + 1
  );
  const raio = new THREE.Raycaster();
  raio.setFromCamera(pontoTela, camera);
  const plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.45);
  return raio.ray.intersectPlane(plano, new THREE.Vector3()) ||
    new THREE.Vector3(0, -0.45, 0);
}

function criarObjetoDado3D(rolagem, indice, total) {
  const THREE = cenarioDados3D.biblioteca;
  const grupo = new THREE.Group();
  const geometria = geometriaDado3D(rolagem.lados);
  const paleta = paletaAtualDados(rolagem.lados);
  const corAresta = new THREE.Color(paleta.destaque);
  const material = new THREE.MeshPhysicalMaterial({
    color: corAresta.clone().lerp(new THREE.Color(0x240d19), 0.26),
    metalness: 0.38,
    roughness: 0.25,
    flatShading: true,
    side: THREE.DoubleSide,
    bumpMap: criarTexturaGranuladaDado3D(),
    bumpScale: 0.008,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    emissive: corAresta.clone().multiplyScalar(0.12)
  });
  const malha = new THREE.Mesh(geometria, material);
  malha.castShadow = true;
  malha.receiveShadow = true;
  grupo.add(malha);

  const arestas = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometria),
    new THREE.LineBasicMaterial({
      color: corAresta.clone().lerp(new THREE.Color(0xffffff), 0.24),
      transparent: true,
      opacity: 0.55
    })
  );
  grupo.add(arestas);
  const numerosFaces = adicionarNumerosFacesDado3D(grupo, geometria, rolagem.lados);

  const faceResultado = numerosFaces.find(face => face.valor === rolagem.valor);
  const orientacaoFinal = new THREE.Quaternion();
  if (faceResultado) {
    const direcaoLeitura = cenarioDados3D.camera.position.clone().normalize();
    orientacaoFinal.setFromUnitVectors(faceResultado.normal, direcaoLeitura);
  }
  const textura = criarTexturaDado3D(`D${rolagem.lados}`);
  const rotulo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textura,
    transparent: true,
    depthTest: false
  }));
  rotulo.scale.set(1.35, 0.68, 1);
  rotulo.position.y = 1.55;
  grupo.add(rotulo);

  const THREEColor = new THREE.Color(0x000000);
  const sombra = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 32),
    new THREE.MeshBasicMaterial({
      color: THREEColor,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    })
  );
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = -1.5;

  const destino = posicionarDado3D(rolagem.elemento.querySelector('.dice-2d'));
  const colunas = Math.ceil(Math.sqrt(total));
  const linhas = Math.ceil(total / colunas);
  const coluna = indice % colunas;
  const linha = Math.floor(indice / colunas);
  const espalhamento = total > 1 ? 0.24 : 0;
  const baseX = destino.x + (coluna - (colunas - 1) / 2) * espalhamento;
  const baseZ = destino.z + (linha - (linhas - 1) / 2) * espalhamento;
  const dado = {
    grupo,
    sombra,
    rotulo,
    numerosFaces,
    orientacaoFinal,
    baseX,
    baseZ,
    inicioX: (Math.random() - 0.5) * 2.4,
    inicioZ: (Math.random() - 0.5) * 1.8,
    rotacao: new THREE.Vector3(
      (Math.random() - 0.5) * Math.PI * 2,
      (Math.random() - 0.5) * Math.PI * 2,
      (Math.random() - 0.5) * Math.PI * 2
    ),
    giro: new THREE.Vector3(
      (Math.random() * 2 + 2) * (Math.random() < 0.5 ? -1 : 1),
      (Math.random() * 2 + 2) * (Math.random() < 0.5 ? -1 : 1),
      (Math.random() * 2 + 2) * (Math.random() < 0.5 ? -1 : 1)
    ),
    fase: Math.random() * Math.PI * 2
  };
  grupo.position.set(baseX + dado.inicioX, -0.45, baseZ + dado.inicioZ);
  grupo.rotation.set(dado.rotacao.x, dado.rotacao.y, dado.rotacao.z);
  sombra.position.x = baseX;
  sombra.position.z = baseZ;
  cenarioDados3D.cena.add(grupo, sombra);
  cenarioDados3D.objetos.push(dado);
  atualizarVisibilidadeNumerosDado3D(dado);
  return dado;
}

function prepararDadosCenario3D(rolagens) {
  if (!cenarioDados3D.renderer) return false;

  const container = $('cenario-dados');
  removerDadosCenario3D();
  try {
    redimensionarCenarioDados3D();
    rolagens.forEach((rolagem, indice) => {
      criarObjetoDado3D(rolagem, indice, rolagens.length);
    });
    container.classList.add('has-three-dice');
    cenarioDados3D.palco.classList.add('has-three-dice');
    cenarioDados3D.renderer.render(cenarioDados3D.cena, cenarioDados3D.camera);
    return true;
  } catch (erro) {
    removerDadosCenario3D();
    container.classList.remove('has-three-dice');
    cenarioDados3D.palco.classList.remove('has-three-dice');
    console.error('Não foi possível montar os dados 3D; usando a animação alternativa.', erro);
    return false;
  }
}

function animarDadosCenario3D() {
  if (MOVIMENTO_REDUZIDO) {
    cenarioDados3D.objetos.forEach(dado => {
      dado.grupo.position.set(dado.baseX, -0.45, dado.baseZ);
      dado.grupo.quaternion.copy(dado.orientacaoFinal);
      atualizarVisibilidadeNumerosDado3D(dado);
    });
    cenarioDados3D.renderer.render(cenarioDados3D.cena, cenarioDados3D.camera);
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const inicio = performance.now();
    const duracao = DURACAO_ROLAGEM_DADOS;

    const quadro = agora => {
      const progresso = Math.min(1, (agora - inicio) / duracao);
      const ease = 1 - Math.pow(1 - progresso, 4);

      cenarioDados3D.objetos.forEach(dado => {
        const envelope = 1 - progresso;
        const quique = Math.abs(Math.sin(progresso * 5 * Math.PI)) *
          envelope * envelope * 0.8;
        const arco = Math.sin(Math.min(1, progresso / 0.65) * Math.PI) * envelope * 1.4;
        dado.grupo.position.set(
          dado.baseX + dado.inicioX * envelope +
            Math.sin(progresso * 9 + dado.fase) * 0.22 * envelope,
          -0.45 + arco + quique,
          dado.baseZ + dado.inicioZ * envelope +
            Math.cos(progresso * 7 + dado.fase) * 0.18 * envelope
        );
        dado.grupo.rotation.set(
          dado.rotacao.x + dado.giro.x * ease,
          dado.rotacao.y + dado.giro.y * ease,
          dado.rotacao.z + dado.giro.z * ease
        );
        // Aterrissagem suave: a face visível termina no resultado sorteado.
        const assentamento = Math.max(0, Math.min(1, (progresso - 0.65) / 0.35));
        const suave = assentamento * assentamento * (3 - 2 * assentamento);
        dado.grupo.quaternion.slerp(dado.orientacaoFinal, suave);
        atualizarVisibilidadeNumerosDado3D(dado);
        dado.rotulo.material.opacity = Math.max(0.35, ease);
        dado.sombra.material.opacity = 0.12 + (1 - Math.min(1, arco)) * 0.25;
        dado.sombra.scale.setScalar(0.72 + Math.min(1, arco) * 0.38);
      });
      cenarioDados3D.renderer.render(cenarioDados3D.cena, cenarioDados3D.camera);

      if (progresso < 1) {
        cenarioDados3D.quadro = window.requestAnimationFrame(quadro);
      } else {
        cenarioDados3D.quadro = 0;
        resolve();
      }
    };

    cenarioDados3D.quadro = window.requestAnimationFrame(quadro);
  });
}

function renderizarSeletoresDados() {
  const seletores = $('seletores');
  seletores.replaceChildren();

  quantidadesDados.forEach((quantidade, lados) => {
    const linha = document.createElement('div');
    linha.className = 'dice-count-row';
    linha.style.setProperty('--dice-accent', paletaAtualDados(lados).destaque);

    const icone = document.createElement('span');
    icone.className = 'dice-icon';
    icone.setAttribute('aria-hidden', 'true');
    icone.textContent = iconesDados.get(lados);

    const titulo = document.createElement('strong');
    titulo.textContent = `D${lados}`;

    const remover = document.createElement('button');
    remover.type = 'button';
    remover.dataset.countChange = '-1';
    remover.dataset.sides = String(lados);
    remover.setAttribute('aria-label', `Remover um D${lados}`);
    remover.textContent = '−';
    remover.onclick = () => alterarQuantidadeDado(lados, -1);

    const contador = document.createElement('output');
    contador.dataset.diceCount = String(lados);
    contador.textContent = String(quantidade);
    contador.setAttribute('aria-label', `Quantidade de D${lados}`);

    const adicionar = document.createElement('button');
    adicionar.type = 'button';
    adicionar.dataset.countChange = '1';
    adicionar.dataset.sides = String(lados);
    adicionar.setAttribute('aria-label', `Adicionar um D${lados}`);
    adicionar.textContent = '+';
    adicionar.onclick = () => alterarQuantidadeDado(lados, 1);

    linha.append(icone, titulo, remover, contador, adicionar);
    seletores.appendChild(linha);
  });
}

function interpretarFormulaDados(formula) {
  const compacta = formula.replace(/\s+/g, '').toLowerCase();
  if (!compacta) throw new Error('Digite uma fórmula de rolagem.');

  const grupos = new Map();
  let modificador = 0;
  let totalDados = 0;
  let posicao = 0;
  let primeiroTermo = true;

  while (posicao < compacta.length) {
    const restante = compacta.slice(posicao);
    if (!primeiroTermo && !/^[+-]/.test(restante)) {
      throw new Error('Separe cada dado ou modificador com + ou -.');
    }

    const termo = restante.match(/^([+-]?)(?:(\d*)d(100|4|6|8|10|12|20)|(\d+))/i);
    if (!termo) throw new Error('Fórmula inválida. Exemplo: 3d20+2 ou 2d6-1.');

    const [, sinal, quantidadeTexto, ladosTexto, constanteTexto] = termo;
    if (ladosTexto) {
      if (sinal === '-') {
        throw new Error('Não é possível subtrair um grupo de dados. Use um modificador, como 2d6-1.');
      }
      const quantidade = Number(quantidadeTexto || 1);
      const lados = Number(ladosTexto);
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_DADOS_POR_TIPO) {
        throw new Error(`Use de 1 a ${MAX_DADOS_POR_TIPO} dados de cada tipo.`);
      }
      grupos.set(lados, (grupos.get(lados) || 0) + quantidade);
      totalDados += quantidade;
      if (grupos.get(lados) > MAX_DADOS_POR_TIPO) {
        throw new Error(`Use no máximo ${MAX_DADOS_POR_TIPO} dados de cada tipo.`);
      }
    } else {
      modificador += (sinal === '-' ? -1 : 1) * Number(constanteTexto);
    }

    if (totalDados > LIMITE_DADOS_POR_ROLAGEM) {
      throw new Error(`Use no máximo ${LIMITE_DADOS_POR_ROLAGEM} dados por rolagem.`);
    }
    posicao += termo[0].length;
    primeiroTermo = false;
  }

  if (!totalDados) throw new Error('A fórmula precisa incluir pelo menos um dado.');
  return { grupos, modificador };
}

function formatarFormulaDados(grupos, modificador = 0) {
  const formulaDados = [...grupos.entries()]
    .map(([lados, quantidade]) => `${quantidade}d${lados}`)
    .join('+');
  if (!modificador) return formulaDados;
  return `${formulaDados}${modificador > 0 ? '+' : ''}${modificador}`;
}

function atualizarSelecaoDados() {
  const totalSelecionado = [...quantidadesDados.values()]
    .reduce((soma, quantidade) => soma + quantidade, 0);

  quantidadesDados.forEach((quantidade, lados) => {
    const contador = document.querySelector(`#seletores [data-dice-count="${lados}"]`);
    if (contador) contador.textContent = String(quantidade);
    document.querySelectorAll(`#tela-dados [data-sides="${lados}"][data-count-change="-1"]`)
      .forEach(botao => { botao.disabled = quantidade === 0; });
    document.querySelectorAll(`#tela-dados [data-sides="${lados}"][data-count-change="1"]`)
      .forEach(botao => {
        botao.disabled =
          quantidade === MAX_DADOS_POR_TIPO || totalSelecionado >= LIMITE_DADOS_POR_ROLAGEM;
      });
  });

  $('rolar').disabled =
    totalSelecionado === 0 && !$('dice-formula').value.trim();
}

function alterarQuantidadeDado(lados, alteracao) {
  const quantidade = quantidadesDados.get(lados) ?? 0;
  const totalSelecionado = [...quantidadesDados.values()]
    .reduce((soma, selecionada) => soma + selecionada, 0);
  if (alteracao > 0 && totalSelecionado >= LIMITE_DADOS_POR_ROLAGEM) {
    $('detalhes').textContent = `Use no máximo ${LIMITE_DADOS_POR_ROLAGEM} dados por rolagem.`;
    return;
  }

  const novaQuantidade = Math.max(
    0,
    Math.min(MAX_DADOS_POR_TIPO, quantidade + alteracao)
  );
  quantidadesDados.set(lados, novaQuantidade);
  $('dice-formula').value = formatarFormulaDados(
    new Map([...quantidadesDados].filter(([, quantidade]) => quantidade > 0))
  );
  $('dice-macro').value = '';
  atualizarSelecaoDados();
}

function renderizarHistoricoDados() {
  const historico = $('historico');
  historico.replaceChildren();

  if (!historicoRolagens.length) {
    const vazio = document.createElement('p');
    vazio.className = 'dice-history-empty';
    vazio.textContent = 'Suas rolagens aparecerão aqui.';
    historico.appendChild(vazio);
    return;
  }

  historicoRolagens.forEach(rolagem => {
    const item = document.createElement('article');
    item.className = 'dice-history-entry';

    const expressao = document.createElement('strong');
    expressao.textContent = rolagem.expressao;
    const horario = document.createElement('small');
    horario.textContent = rolagem.horario;
    item.append(expressao, horario);
    historico.appendChild(item);
  });
}

$('rolar').onclick = async () => {
  if (rolagemDadosAtiva) return;
  let grupos;
  let modificador = 0;
  const formulaDigitada = $('dice-formula').value.trim();
  if (formulaDigitada) {
    try {
      ({ grupos, modificador } = interpretarFormulaDados(formulaDigitada));
    } catch (erro) {
      $('detalhes').textContent = erro.message;
      return;
    }
  } else {
    grupos = new Map([...quantidadesDados.entries()]
      .filter(([, quantidade]) => quantidade > 0));
  }
  if (!grupos.size) return;

  const rolagens = [...grupos.entries()].flatMap(([lados, quantidade]) =>
    Array.from({ length: quantidade }, () => {
      const valor = rolarDado(lados);
      return {
        lados,
        valor,
        elemento: criarDado2D(lados, valor)
      };
    })
  );
  somDadosRPG(rolagens.length);
  $('cenario-dados').replaceChildren(...rolagens.map(rolagem => rolagem.elemento));
  rolagemDadosAtiva = true;
  $('total').textContent = '...';
  $('detalhes').textContent = 'Preparando a mesa de dados 3D...';
  document.querySelectorAll(
    '#tela-dados [data-count-change], #limpar, #rolar, #dice-formula, #dice-macro'
  )
    .forEach(botao => { botao.disabled = true; });

  const disponivel3D = await inicializarCenarioDados3D();
  const usarCenario3D = disponivel3D && prepararDadosCenario3D(rolagens);
  if (usarCenario3D) {
    $('detalhes').textContent = 'Os dados estão rolando...';
  } else {
    $('detalhes').textContent =
      'A mesa 3D não está disponível. Rolando na animação alternativa...';
    rolagens.forEach(rolagem => {
      const dado = rolagem.elemento.querySelector('.dice-2d');
      dado.classList.add('is-rolling');
      animarCuboD6(dado, rolagem.valor);
    });
  }

  if (!MOVIMENTO_REDUZIDO) {
    rolagens.forEach(rolagem => {
      const indicador = rolagem.elemento.querySelector('.rolled-die-result');
      indicador.textContent = '· · ·';
      rolagem.intervalo = window.setInterval(() => {
        indicador.textContent = `Girando · ${rolarDado(rolagem.lados)}`;
      }, 110);
    });
  }

  if (usarCenario3D) {
    await animarDadosCenario3D();
  } else {
    await new Promise(resolve =>
      window.setTimeout(resolve, DURACAO_ROLAGEM_DADOS + 150)
    );
  }

  const total = rolagens.reduce((soma, rolagem) => soma + rolagem.valor, modificador);
  rolagens.forEach(rolagem => {
    if (rolagem.intervalo) window.clearInterval(rolagem.intervalo);
    const dado = rolagem.elemento.querySelector('.dice-2d');
    dado.classList.remove('is-rolling');
    dado.querySelector('.dice-cube-d6')?.classList.remove('is-rolling');
    const critico = rolagem.lados >= 4 && rolagem.valor === rolagem.lados;
    const falha = rolagem.lados >= 4 && rolagem.valor === 1;
    rolagem.elemento.classList.toggle('is-critical', critico);
    rolagem.elemento.classList.toggle('is-fumble', falha);
    rolagem.elemento.querySelector('.rolled-die-result').textContent =
      critico ? `★ CRÍTICO: ${rolagem.valor}` :
      falha ? `✖ FALHA: ${rolagem.valor}` : `Resultado: ${rolagem.valor}`;
    rolagem.elemento.setAttribute(
      'aria-label',
      `Dado de ${rolagem.lados} lados: resultado ${rolagem.valor}`
    );
  });

  const expressao = [...grupos.entries()]
    .map(([lados, quantidade]) => {
      const resultados = rolagens
        .filter(rolagem => rolagem.lados === lados)
        .map(rolagem => rolagem.valor);
      return `${quantidade}d${lados} [${resultados.join(', ')}]`;
    })
    .join(' + ') +
    (modificador ? ` ${modificador > 0 ? '+' : '-'} ${Math.abs(modificador)}` : '');
  $('total').textContent = String(total);
  $('detalhes').textContent = expressao;
  const cartaoTotal = $('total').closest('.dice-total-card');
  cartaoTotal.classList.remove('is-critical', 'is-fumble', 'pop');
  void cartaoTotal.offsetWidth;
  cartaoTotal.classList.add('pop');
  if (rolagens.length === 1) {
    const unico = rolagens[0];
    if (unico.valor === unico.lados) cartaoTotal.classList.add('is-critical');
    else if (unico.valor === 1) cartaoTotal.classList.add('is-fumble');
  }
  historicoRolagens.unshift({
    expressao: `${expressao} = ${total}`,
    horario: ` · às ${new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    })}`
  });
  renderizarHistoricoDados();
  document.querySelectorAll(
    '#tela-dados [data-count-change], #limpar, #dice-formula, #dice-macro'
  )
    .forEach(botao => { botao.disabled = false; });
  rolagemDadosAtiva = false;
  atualizarSelecaoDados();
};

$('limpar').onclick = () => {
  if (rolagemDadosAtiva) return;
  quantidadesDados.forEach((_, lados) => quantidadesDados.set(lados, 0));
  $('dice-formula').value = '';
  $('dice-macro').value = '';
  historicoRolagens.length = 0;
  mostrarDadosIniciais2D();
  $('total').textContent = '—';
  $('detalhes').textContent = 'Selecione os dados para começar.';
  renderizarHistoricoDados();
  atualizarSelecaoDados();
};

$('dice-formula').addEventListener('input', () => {
  $('dice-macro').value = '';
  atualizarSelecaoDados();
});

$('dice-macro').addEventListener('change', () => {
  const formula = $('dice-macro').value;
  if (!formula) return;
  $('dice-formula').value = formula;
  const { grupos } = interpretarFormulaDados(formula);
  quantidadesDados.forEach((_, lados) => {
    quantidadesDados.set(lados, grupos.get(lados) || 0);
  });
  renderizarSeletoresDados();
  atualizarSelecaoDados();
});

renderizarSeletoresDados();
atualizarSelecaoDados();
mostrarDadosIniciais2D();
void inicializarCenarioDados3D();

document.querySelectorAll('[data-dado]').forEach(botao => {
  botao.onclick = () => {
    const lados = Number(botao.dataset.dado);
    const rolagem = botao.closest('.dice-roller');
    const dado = rolagem.querySelector('.dice-3d');
    const resultado = rolagem.querySelector('#master-roll-result, #resultado-dado');
    const valor = rolarDado(lados);
    somDadosRPG(1);

    rolagem.querySelectorAll('[data-dado]').forEach(botaoDado => {
      botaoDado.disabled = true;
    });

    dado.dataset.sides = String(lados);
    desenharDado(dado, lados);
    dado.querySelector('.dice-face-value').textContent = '…';
    dado.querySelector('.dice-face-label').textContent = `D${lados}`;
    resultado.textContent = 'ROLANDO...';
    dado.classList.remove('is-rolling');
    void dado.offsetWidth;
    dado.classList.add('is-rolling');

    window.setTimeout(() => {
      dado.classList.remove('is-rolling');
      dado.querySelector('.dice-face-value').textContent = String(valor);
      resultado.textContent = `D${lados}: ${valor}`;
      rolagem.querySelectorAll('[data-dado]').forEach(botaoDado => {
        botaoDado.disabled = false;
      });
    }, DURACAO_ANIMACAO_DADO);
  };
});

/* ==========================================
   ESTADO DO LOGIN
========================================== */

onAuthStateChanged(auth, async (usuario, eventoAuth) => {
  if (eventoAuth === 'PASSWORD_RECOVERY') {
    aguardandoNovaSenha = true;
    mostrarFormulario('novaSenha');
    mostrarTela('login');
    return;
  }
  if (aguardandoNovaSenha) return;

  if (usuario) {
    // Mostra a área autenticada imediatamente. A restauração da campanha
    // não deve impedir o acesso caso alguma consulta demore ou falhe.
    mostrarTela('app');
    $('welcome-message').textContent =
      `Bem-vindo, ${usuario.displayName || 'Investigador'}. ` +
      'Carregando seus dados da investigação...';

    try {
      migrarDadosLocaisFirebase(usuario);
      mostrarRegistros('personagens', 'lista-personagens');
      mostrarRegistros('casos', 'lista-casos');
      mostrarRegistros('anotacoes', 'lista-anotacoes');
      mostrarCampanha();
      mostrarRegistros('objetivos', 'lista-objetivos');

      await restaurarCampanhaCompartilhada();
      const resultadoConvite = await processarConvitePendente();
      atualizarPainelMestre();
      voltarPainel();
      mostrarTela('app');

      $('welcome-message').textContent =
        `Bem-vindo, ${usuario.displayName || 'Investigador'}. ` +
        'Selecione uma área para começar.';

      if (resultadoConvite?.tentou) {
        abrirTela('tela-mestre');
        selecionarAbaMestre('fichas');
        if (resultadoConvite.entrou) selecionarVisaoMestre('jogadores');
      }
    } catch (erro) {
      console.error('Acesso autenticado; falha ao restaurar dados da campanha:', erro);
      // Mantém o usuário dentro da conta mesmo se uma área secundária falhar.
      mostrarTela('app');
      $('welcome-message').textContent =
        'Você entrou na conta. Algumas informações da campanha não carregaram; atualize a página para tentar novamente.';
    }
  } else {
    mostrarTela('inicio');
    try {
      if (campanhaCompartilhada.pararEscuta) {
        campanhaCompartilhada.pararEscuta();
      }
      campanhaCompartilhada = {
        codigo: '',
        papel: '',
        fichas: [],
        pararEscuta: null
      };
      voltarPainel();
    } catch (erro) {
      console.error('Falha ao limpar a tela após sair:', erro);
    }
    mostrarFormulario('login');
    mostrarTela('inicio');
  }
});

$('logout-button').onclick = async () => {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  } catch {
    alert('Não foi possível sair da conta.');
  }
};

/* Arquivo reutilizável: separado das telas e fichas originais. */
import { iniciarPainel } from './painel-mestre.js?v=dt14';
import { iniciarBaseDaEquipe } from './campaign-base.js?v=3';
import { iniciarEspacoInvestigacao } from './investigation-workspace.js';
import { iniciarInvestigacaoInterativa, registroInterativo } from './investigacao-interativa.js?v=17';
import { iniciarCentral } from './central-comando.js?v=2';
const ID_RESUMO_CAMPANHA = 'resumo-ultima-sessao';

function abrirCampanhaAtiva() {
  const mestre = campanhaCompartilhada.papel === 'mestre';
  abrirTela('tela-mestre');
  if (mestre) selecionarAbaMestre('resumo');
  selecionarVisaoMestre(mestre ? 'mestre' : 'jogadores');
  if (!mestre) selecionarAbaVisaoJogadores('records');
}

function minhaFichaCompartilhada() {
  return campanhaCompartilhada.fichas.find(ficha =>
    ficha.tipo === 'pj' && ficha.ownerUid === auth.currentUser?.uid);
}

function renderizarPersonagemCentral() {
  const mestre = campanhaCompartilhada.papel === 'mestre' && Boolean(campanhaCompartilhada.codigo);
  const fichasLocais = carregar('personagens').filter(ficha => ficha.tipo !== 'npc');
  const ficha = minhaFichaCompartilhada() || fichasLocais[0];
  const imagem = $('central-character-image');
  imagem.hidden = true;
  imagem.removeAttribute('src');
  $('central-character-placeholder').hidden = false;
  if (!mestre && ficha?.imagem && imagemFichaPermitida(ficha.imagem)) {
    imagem.src = ficha.imagem;
    imagem.hidden = false;
    imagem.onerror = () => { imagem.hidden = true; $('central-character-placeholder').hidden = false; };
    $('central-character-placeholder').hidden = true;
  }
  $('central-character-label').textContent = mestre ? 'PERSONAGENS DA MESA' : 'MEU PERSONAGEM';
  $('central-character-title').textContent = mestre ? 'Fichas e investigadores' : ficha?.titulo || 'Crie seu investigador';
  $('central-character-info').textContent = mestre
    ? 'Consulte as fichas compartilhadas na sua campanha.'
    : ficha ? [ficha.classe, minhaFichaCompartilhada()?.id === ficha.id ? 'Compartilhado com a mesa' : 'Ficha nesta conta'].filter(Boolean).join(' · ')
    : 'Monte a ficha para participar da investigação.';
  const abrir = $('central-character-open');
  abrir.textContent = mestre ? 'Abrir fichas da mesa' : 'Abrir ficha';
  abrir.hidden = !mestre && !ficha;
  abrir.onclick = () => {
    if (mestre) { abrirCampanhaAtiva(); selecionarAbaMestre('fichas'); }
    else if (ficha) abrirFicha(ficha.id);
    else {
      abrirTela('tela-personagens');
      mostrarAreaPersonagens('criar');
      $('personagem-tipo').value = 'pj';
    }
  };
}
$('central-character-create').onclick = () => {
  if (personagemEditandoId) $('cancelar-edicao-personagem').click();
  abrirTela('tela-personagens');
  mostrarAreaPersonagens('criar');
  $('personagem-tipo').value = 'pj';
  $('form-personagem').scrollIntoView({behavior:'smooth',block:'start'});
  $('personagem-nome').focus({preventScroll:true});
};
$('central-character-all').onclick = () => {
  abrirTela('tela-personagens');
  mostrarRegistros('personagens','lista-personagens');
  mostrarAreaPersonagens('fichas');
};
document.querySelectorAll('[data-open-campaign-picker]').forEach(botao => {
  botao.onclick = () => {
    $('central-campaign-picker').open = true;
    $('central-campaign-picker').scrollIntoView({behavior:'smooth',block:'start'});
    $('campaign-access-title').focus({preventScroll:true});
  };
});

function renderizarCampanhaAtiva() {
  const grupo = campanhaCompartilhada;
  const card = $('active-campaign-card');
  card.hidden = !auth.currentUser || !grupo.codigo;
  $('central-campaign-empty').hidden = !card.hidden;
  renderizarPersonagemCentral();
  const jogador = !card.hidden && grupo.papel === 'jogador';
  $('player-desktop-nav').hidden = !jogador;
  if (card.hidden) {
    $('master-session-date').textContent = 'Abra uma campanha para definir a sessão';
    $('master-session-goal').textContent = '';
    $('master-session-current-goal').textContent = 'Abra uma campanha para acompanhar seu objetivo.';
    return;
  }

  const mestre = grupo.papel === 'mestre';
  $('active-campaign-release').hidden = !mestre;
  $('active-campaign-riddles').hidden = !mestre;
  const ficha = minhaFichaCompartilhada();
  $('active-campaign-title').textContent = grupo.titulo || 'Campanha · final ' + grupo.codigo.slice(-4);
  $('active-campaign-info').textContent = mestre
    ? 'Mestre · Fichas compartilhadas: ' + grupo.fichas.filter(item => item.tipo === 'pj').length
    : 'Jogador · ' + (ficha ? 'Ficha enviada à campanha' : 'Nenhuma ficha enviada à campanha');
  $('active-campaign-sheets').textContent = mestre ? 'Ver fichas compartilhadas'
    : ficha ? 'Abrir minha ficha' : 'Enviar minha ficha';
  $('active-campaign-extra').textContent = mestre ? 'Copiar convite' : 'Ver pistas liberadas';
  const resumo = grupo.resumo;
  $('central-campaign-objective').textContent = resumo?.objetivo || 'O mestre ainda vai definir o objetivo desta investigação.';
  $('player-investigation-campaign').textContent = grupo.titulo || 'Investigação da mesa';
  const objetivo = $('player-investigation-objective');
  objetivo.textContent = resumo?.objetivo || 'Aguardando o mestre publicar um objetivo.';
  const pistaDestacada = resumo?.pista || '';
  $('player-investigation-clue').textContent = pistaDestacada;
  $('player-investigation-clue-block').hidden = !pistaDestacada;
  $('active-campaign-open').textContent = mestre ? 'Abrir campanha' : 'Continuar investigação';
  const proxima = $('campaign-next-session');
  const data = resumo?.proxima ? new Date(resumo.proxima) : null;
  proxima.hidden = !data || Number.isNaN(data.getTime());
  proxima.textContent = proxima.hidden ? '' : 'Próxima sessão · ' +
    data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) +
    (resumo.proximoObjetivo ? ' · ' + resumo.proximoObjetivo : '');
  $('master-session-date').textContent = proxima.hidden ? 'Horário ainda não definido'
    : data.toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' });
  $('master-session-goal').textContent = resumo?.proximoObjetivo || '';
  $('master-session-current-goal').textContent = resumo?.objetivo || 'Defina o objetivo no editor de horário e resumo.';
  $('campaign-recap-text').textContent = [
    resumo?.recado,
    resumo?.objetivo && 'Objetivo atual · ' + resumo.objetivo,
    resumo?.pista && 'Pista liberada · ' + resumo.pista
  ].filter(Boolean).join('\n') || 'O mestre ainda não publicou um resumo.';
  const editor = $('campaign-recap-editor');
  if (editor.dataset.campaign !== grupo.codigo) {
    editor.open = false;
    editor.dataset.campaign = grupo.codigo;
    $('active-campaign-feedback').textContent = '';
  }
  editor.hidden = !mestre;
}

$('open-investigation-tools').onclick = () => {
  const status = $('open-investigation-status');
  if (!campanhaCompartilhada.codigo) {
    status.textContent = 'Abra uma mesa em Minhas campanhas ou entre com um código de convite para acessar o quadro e os enigmas.';
    status.hidden = false;
    return;
  }
  status.hidden = true;
  abrirCampanhaAtiva();
  if (campanhaCompartilhada.papel === 'mestre') selecionarAbaMestre('arquivo');
  investigacaoInterativa.renderizar();
  if (campanhaCompartilhada.papel === 'jogador') selecionarAbaVisaoJogadores('board');
  $('investigation-board-heading').parentElement.open = true;
  $('investigation-phone-heading').parentElement.open = true;
  $('investigation-board-heading').focus({ preventScroll: true });
  $('investigacao-interativa').scrollIntoView({ block: 'start' });
};

$('active-campaign-release').onclick = () => {
  if (campanhaCompartilhada.papel !== 'mestre') return;
  abrirCampanhaAtiva();
  selecionarAbaMestre('arquivo');
  $('arquivo-workspace').scrollIntoView({ block: 'start' });
};
$('active-campaign-riddles').onclick = () => {
  abrirCampanhaAtiva();
  selecionarAbaMestre('enigmas');
  investigacaoInterativa.renderizar();
  $('investigation-phone-heading').parentElement.open = true;
};
$('player-desktop-sheet').onclick = () => $('active-campaign-sheets').click();
$('player-desktop-dice').onclick = () => abrirTela('tela-dados');
$('player-desktop-clues').onclick = () => {
  selecionarAbaVisaoJogadores('records');
  $('player-archive-disclosure').open = true;
  $('player-investigation-section').scrollIntoView({ block: 'start' });
};

$('active-campaign-open').onclick = abrirCampanhaAtiva;
$('active-campaign-sheets').onclick = () => {
  if (campanhaCompartilhada.papel === 'mestre') {
    abrirCampanhaAtiva();
    $('master-players-title').scrollIntoView({ block: 'start' });
    return;
  }
  const ficha = minhaFichaCompartilhada();
  if (ficha) abrirFicha(ficha.id);
  else if (carregar('personagens').some(item => item.tipo !== 'npc')) $('visitor-open-sheets').click();
  else $('visitor-create-sheet').click();
};
$('active-campaign-extra').onclick = async () => {
  if (campanhaCompartilhada.papel !== 'mestre') {
    abrirCampanhaAtiva();
    selecionarAbaVisaoJogadores('records');
    $('player-archive-disclosure').open = true;
    $('player-investigation-section').scrollIntoView({ block: 'start' });
    return;
  }
  const campo = $('campaign-tab-invite-value');
  const status = $('active-campaign-feedback');
  try {
    await navigator.clipboard.writeText(campo.value);
    status.textContent = 'Convite copiado.';
  } catch {
    abrirCampanhaAtiva();
    campo.focus();
    campo.select();
  }
};

$('campaign-recap-editor').addEventListener('toggle', evento => {
  if (!evento.currentTarget.open) return;
  const resumo = campanhaCompartilhada.resumo;
  $('campaign-recap-note').value = resumo?.recado || '';
  $('campaign-recap-goal').value = resumo?.objetivo || '';
  $('campaign-recap-clue').value = resumo?.pista || '';
  const data = resumo?.proxima ? new Date(resumo.proxima) : null;
  $('campaign-next-date').value = data && !Number.isNaN(data.getTime())
    ? new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  $('campaign-next-goal').value = resumo?.proximoObjetivo || '';
});
$('campaign-recap-form').onsubmit = async evento => {
  evento.preventDefault();
  const grupo = campanhaCompartilhada;
  if (grupo.papel !== 'mestre' || !grupo.codigo) return;
  const botao = evento.currentTarget.querySelector('button');
  const status = $('active-campaign-feedback');
  const resumo = {
    recado: $('campaign-recap-note').value.trim(),
    objetivo: $('campaign-recap-goal').value.trim(),
    pista: $('campaign-recap-clue').value.trim(),
    proxima: $('campaign-next-date').value ? new Date($('campaign-next-date').value).toISOString() : '',
    proximoObjetivo: $('campaign-next-goal').value.trim()
  };
  botao.disabled = true;
  try {
    const { error } = await supabase.from('campaign_records').upsert({
      campaign_id: grupo.codigo, id: ID_RESUMO_CAMPANHA, liberado: true, data: resumo
    }, { onConflict: 'campaign_id,id' });
    if (error) throw error;
    if (campanhaCompartilhada !== grupo) return;
    grupo.resumo = resumo;
    renderizarCampanhaAtiva();
    $('campaign-recap-editor').open = false;
    status.textContent = 'Resumo publicado para os jogadores.';
    $('master-schedule-feedback').textContent = 'Horário e resumo publicados para a mesa.';
  } catch (erro) {
    console.error('Não foi possível publicar o resumo.', erro);
    if (campanhaCompartilhada === grupo) {
      status.textContent = 'Não foi possível publicar o resumo. Tente novamente.';
      $('master-schedule-feedback').textContent = status.textContent;
    }
  } finally {
    botao.disabled = false;
  }
};
window.addEventListener('command-data-change', renderizarCampanhaAtiva);

const arquivoPainel = iniciarPainel({
 localKey: tipo => chave(tipo),
 existing: () => ['casos','anotacoes','personagens'].flatMap(tipo=>carregar(tipo).map((r,i)=>({
 id:'origem-'+tipo+'-'+(r.id||i), tipo:tipo==='casos'?'Caso':tipo==='anotacoes'?'Anotação':'Personagem',
 titulo:r.titulo||r.nome||(tipo==='anotacoes'?'Anotação '+(i+1):'Sem título'),texto:r.descricao||r.texto||r.historia||'',caso:'',
 habilidades:habilidadesDaFicha(r).join('\n'),atributos:Object.entries(r.atributos||{}).map(([k,v])=>k.toUpperCase()+' '+v).join(', '),defesa:r.defesa??10,dificuldade:r.dificuldade??15,liberado:false
 }))),
 context: () => ({ uid: auth.currentUser?.uid || '', codigo: campanhaCompartilhada.codigo, papel: campanhaCompartilhada.papel }),
 open: () => abrirTela('tela-mestre'),
 save: async record => {
   if(campanhaCompartilhada.papel!=='mestre')throw Error('Sem permissão');
   const {testeMestre,...publico}=record;
   const registros=[{campaign_id:campanhaCompartilhada.codigo,id:record.id,liberado:record.liberado===true,data:publico}];
   if(testeMestre!==undefined)registros.push({campaign_id:campanhaCompartilhada.codigo,id:'teste-mestre-'+record.id,liberado:false,data:{tipo:'Teste reservado',registroId:record.id,testeMestre}});
   const {error}=await supabase.from('campaign_records').upsert(registros,{onConflict:'campaign_id,id'});
   if(error)throw error;
 },
 remove: async id => {
   if(!campanhaCompartilhada.codigo)return;
   if(campanhaCompartilhada.papel!=='mestre')throw Error('Sem permissão');
   const {error}=await supabase.from('campaign_records').delete()
     .eq('campaign_id',campanhaCompartilhada.codigo).in('id',[id,'teste-mestre-'+id]);
   if(error)throw error;
 },
 subscribe: (c,ok,error) => {
   let channel;
   let encerrado = false;
   let ultimaConsulta = 0;
   let ultimoResultado;
   const refresh=async()=>{
     const consultaAtual = ++ultimaConsulta;
     let consulta=supabase.from('campaign_records').select('id,data,liberado').eq('campaign_id',c.codigo);
     if(c.papel!=='mestre')consulta=consulta.eq('liberado',true);
     const {data,error:erro}=await consulta;
     if (encerrado || consultaAtual !== ultimaConsulta) return;
     if(erro)throw erro;
     const assinatura = JSON.stringify([...(data || [])].sort((a, b) => a.id.localeCompare(b.id)));
     if (assinatura === ultimoResultado) return;
     ultimoResultado = assinatura;
     if (campanhaCompartilhada.codigo === c.codigo && auth.currentUser?.uid === c.uid) {
       const combate = data?.find(linha => linha.id === ID_COMBATE_PUBLICO && (c.papel==='mestre'||linha.liberado));
       aplicarEstadoCombateServidor(combate?.data);
       renderizarCombateJogadores();
       campanhaCompartilhada.resumo = data?.find(linha => linha.id === ID_RESUMO_CAMPANHA)?.data;
       renderizarCampanhaAtiva();
       investigacaoInterativa.atualizar((data || []).filter(linha => !linha.id.startsWith('teste-mestre-') && linha.id !== ID_COMBATE_PUBLICO && (c.papel === 'mestre' || !linha.id.startsWith('phone-secret-')))
         .map(linha => ({ ...linha.data, id: linha.id, liberado: linha.liberado })));
     }
     const testes=new Map((data||[]).filter(linha=>linha.id.startsWith('teste-mestre-')&&!linha.liberado).map(linha=>[linha.data.registroId,linha.data.testeMestre]));
     ok((data || []).filter(linha => !linha.id.startsWith('teste-mestre-') && linha.id !== ID_RESUMO_CAMPANHA && linha.id !== ID_COMBATE_PUBLICO && !registroInterativo(linha.id))
       .map(linha => ({ ...linha.data, id: linha.id, liberado: linha.liberado,...(c.papel==='mestre'&&testes.has(linha.id)?{testeMestre:testes.get(linha.id)}:{}) })));
   };
   channel=supabase.channel(`campanha-arquivo-${c.codigo}-${auth.currentUser?.uid||'visitante'}`)
     .on('postgres_changes',{event:'*',schema:'public',table:'campaign_records',filter:`campaign_id=eq.${c.codigo}`},()=>{
       refresh().catch(error);
     })
     .subscribe();
   refresh().catch(error);
   // Uma alteração que oculta um registro pode deixar de ser visível na assinatura do jogador.
   const atualizarVisiveis = () => { if (!document.hidden) refresh().catch(error); };
   const intervalo = c.papel === 'jogador' ? setInterval(atualizarVisiveis, 12000) : null;
   if (intervalo !== null) document.addEventListener('visibilitychange', atualizarVisiveis);
   return () => {
     encerrado = true;
     if (intervalo !== null) {
       clearInterval(intervalo);
       document.removeEventListener('visibilitychange', atualizarVisiveis);
     }
     if (channel) void supabase.removeChannel(channel);
   };
 }
});
onAuthStateChanged(auth,()=>arquivoPainel.sync());

let visaoMestreAtual='mestre';
const investigacaoInterativa = iniciarInvestigacaoInterativa({
  banco: supabase,
  contexto: () => ({
    codigo: campanhaCompartilhada.codigo,
    papel: campanhaCompartilhada.papel,
    uid: auth.currentUser?.uid,
    previa: visaoMestreAtual === 'jogadores'
  })
});
const baseDaEquipe = iniciarBaseDaEquipe({
  banco: supabase,
  contexto: () => ({
    codigo: campanhaCompartilhada.codigo,
    papel: campanhaCompartilhada.papel,
    uid: auth.currentUser?.uid,
    previa: campanhaCompartilhada.papel === 'mestre' && visaoMestreAtual === 'jogadores'
  })
});
$('central-open-base').onclick = () => {
  if (!campanhaCompartilhada.codigo) {
    $('central-campaign-picker').open = true;
    $('central-campaign-picker').scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  abrirCampanhaAtiva();
  if (campanhaCompartilhada.papel === 'mestre') selecionarAbaMestre('base');
  else selecionarAbaVisaoJogadores('base');
};
const espacoInvestigacao = iniciarEspacoInvestigacao({
  banco: supabase,
  contexto: () => ({
    codigo: campanhaCompartilhada.codigo,
    papel: campanhaCompartilhada.papel,
    uid: auth.currentUser?.uid,
    previa: campanhaCompartilhada.papel === 'mestre' && visaoMestreAtual === 'jogadores'
  })
});
function renderizarDescobertasENovidades(liberados = arquivoPainel.playerRecords()) {
  const conectado = Boolean(campanhaCompartilhada.codigo);
  const descobertas = conectado ? investigacaoInterativa.descobertas() : [];
  const lista = $('player-discoveries-list');
  lista.replaceChildren();
  $('player-discoveries').hidden = descobertas.length === 0;
  for (const item of descobertas) {
    const card = document.createElement('article');
    card.className = 'master-player-preview-item';
    const titulo = document.createElement('strong');
    titulo.textContent = item.titulo;
    const texto = document.createElement('p');
    texto.textContent = item.texto;
    card.append(titulo, texto);
    lista.append(card);
  }

  const chave = 'cs-novidades:' + auth.currentUser?.uid + ':' + campanhaCompartilhada.codigo;
  let vistas = new Set();
  try {
    const salvas = JSON.parse(localStorage.getItem(chave) || '[]');
    if (Array.isArray(salvas)) vistas = new Set(salvas);
  } catch { /* O painel continua disponível se o navegador bloquear o armazenamento. */ }
  const novidades = [
    ...liberados.filter(item => item.tipo === 'Pista').map(item => ({ id: item.id, texto: 'Pista liberada · ' + item.titulo })),
    ...descobertas.map(item => ({ id: item.id, texto: 'Enigma resolvido · ' + item.titulo }))
  ];
  const pendentes = novidades.filter(item => !vistas.has(item.id));
  const painel = $('player-investigation-news');
  painel.hidden = !conectado || pendentes.length === 0;
  $('player-investigation-news-list').replaceChildren(...pendentes.map(item => {
    const linha = document.createElement('li');
    linha.textContent = item.texto;
    return linha;
  }));
  $('player-investigation-news-seen').onclick = () => {
    try {
      localStorage.setItem(chave, JSON.stringify([...vistas, ...pendentes.map(item => item.id)]));
    } catch { /* A ação ainda recolhe o painel nesta tela. */ }
    painel.hidden = true;
  };
}

function atualizarProximoPassoJogador() {
  const botao = $('visitor-next-step');
  if (campanhaCompartilhada.papel !== 'jogador' || !campanhaCompartilhada.codigo) return;
  if (minhaFichaCompartilhada()) {
    botao.textContent = 'Continuar investigação';
    botao.onclick = abrirCampanhaAtiva;
  } else if (carregar('personagens').some(ficha => ficha.tipo !== 'npc')) {
    botao.textContent = 'Enviar minha ficha';
    botao.onclick = () => $('visitor-open-sheets').click();
  } else {
    botao.textContent = 'Criar minha ficha';
    botao.onclick = () => $('visitor-create-sheet').click();
  }
}

function renderizarPreviaJogadores(){
  const sheets=$('master-player-preview-sheets'),records=$('master-player-preview-records');
  if(!sheets||!records)return;sheets.replaceChildren();records.replaceChildren();
  const connected=Boolean(campanhaCompartilhada.codigo);
  const jogadores=campanhaCompartilhada.fichas.filter(f=>f.tipo!=='npc');
  const liberados=arquivoPainel.playerRecords();
  atualizarProximoPassoJogador();
  renderizarDescobertasENovidades(liberados);
  $('master-player-sheet-count').textContent=String(jogadores.length);
  $('master-player-record-count').textContent=String(liberados.length);
  $('player-tab-record-count').textContent=liberados.length+' '+(liberados.length===1?'registro':'registros');
  $('player-board-empty').hidden=connected;
  $('player-riddle-empty').hidden=connected;
  $('master-player-preview-status').textContent=!connected
    ? 'Nenhum grupo está conectado. Crie um grupo em Jogadores e acesso para convidar os participantes.'
    : campanhaCompartilhada.papel==='jogador'
      ? 'Esta conta está conectada como jogador. São exibidas somente fichas PJ e registros liberados.'
      : 'Prévia de jogador · somente fichas PJ compartilhadas e registros liberados aparecem aqui.';
  if(!jogadores.length){
    const empty=document.createElement('p');
    empty.className='command-muted';
    empty.textContent=!connected
      ? 'As fichas aparecerão aqui depois que os jogadores entrarem pelo convite.'
      : campanhaCompartilhada.papel==='jogador'
        ? 'Você ainda não tem ficha neste grupo. Toque em “Criar minha ficha” e salve; ela aparecerá aqui e será compartilhada com o mestre.'
        : 'Os jogadores ainda não criaram ou compartilharam fichas com este grupo.';
    sheets.append(empty);
  }
  jogadores.forEach(f=>{const card=document.createElement('article');card.className='master-player-preview-item';const name=document.createElement('strong');name.textContent=f.titulo||'Investigador';const meta=document.createElement('small');meta.textContent=[f.classe||'Personagem jogador',f.origem,f.nex!=null?'NEX '+f.nex+'%':null].filter(Boolean).join(' · ');card.append(name,meta);sheets.append(card);});
  if(!liberados.length){const empty=document.createElement('p');empty.className='command-muted';empty.textContent=connected?'Ainda não há registros liberados aos jogadores. Na aba Investigação, use “Liberar aos jogadores”.':'Os registros liberados aparecerão aqui depois que o grupo for criado.';records.append(empty);}
  liberados.forEach(r=>{const card=document.createElement('article');card.className='master-player-preview-item';const badge=document.createElement('small');badge.textContent=r.tipo||'Registro';const title=document.createElement('strong');title.textContent=r.titulo||'Sem título';card.append(badge,title);if(r.caso){const relation=document.createElement('p');relation.textContent='Caso: '+r.caso;card.append(relation);}if(r.texto){const body=document.createElement('p');body.textContent=r.texto;card.append(body);}records.append(card);});
}
function selecionarVisaoMestre(visao){
  const isPlayer=visao==='jogadores';
  if(!isPlayer&&campanhaCompartilhada.papel==='jogador'){visao='jogadores';}
  const mudou = visaoMestreAtual !== visao;
  visaoMestreAtual=visao;
  if (mudou) investigacaoInterativa.renderizar();
  espacoInvestigacao.sync();
  $('master-view-master').hidden=visaoMestreAtual!=='mestre';
  $('master-view-players').hidden=visaoMestreAtual!=='jogadores';
  $('master-view-tab-master').hidden=campanhaCompartilhada.papel==='jogador';
  $('visitor-player-actions').hidden=campanhaCompartilhada.papel!=='jogador';
  $('master-view-tab-master').setAttribute('aria-selected',String(visaoMestreAtual==='mestre'));
  $('master-view-tab-players').setAttribute('aria-selected',String(visaoMestreAtual==='jogadores'));
  if (visaoMestreAtual === 'jogadores') {
    renderizarPreviaJogadores();
    renderizarCombateJogadores();
  }
  baseDaEquipe.sync();
}
function selecionarAbaVisaoJogadores(nome) {
  const abas = [...document.querySelectorAll('[data-player-view-tab]')];
  const ferramenta = nome === 'board' || nome === 'riddles';
  const destino = ferramenta ? 'records' : nome;
  const ativa = abas.find(aba => aba.dataset.playerViewTab === destino);
  if (!ativa) return;
  abas.forEach(aba => {
    const selecionada = aba === ativa;
    aba.setAttribute('aria-selected', String(selecionada));
    aba.tabIndex = selecionada ? 0 : -1;
    aba.classList.toggle('is-active', selecionada);
  });
  abas.forEach(aba => {
    const painel = document.getElementById(aba.getAttribute('aria-controls'));
    if (painel) painel.hidden = aba !== ativa;
  });
  if (ferramenta) {
    investigacaoInterativa.renderizar();
    const detalhe = nome === 'board' ? $('investigation-board-heading').parentElement : $('investigation-phone-heading').parentElement;
    detalhe.open = true;
  }
  baseDaEquipe.sync();
}
const abasVisaoJogadores = [...document.querySelectorAll('[data-player-view-tab]')];
abasVisaoJogadores.forEach((aba, indice) => {
  aba.addEventListener('click', () => selecionarAbaVisaoJogadores(aba.dataset.playerViewTab));
  aba.addEventListener('keydown', evento => {
    let proximo = indice;
    if (evento.key === 'ArrowRight') proximo = (indice + 1) % abasVisaoJogadores.length;
    else if (evento.key === 'ArrowLeft') proximo = (indice - 1 + abasVisaoJogadores.length) % abasVisaoJogadores.length;
    else if (evento.key === 'Home') proximo = 0;
    else if (evento.key === 'End') proximo = abasVisaoJogadores.length - 1;
    else return;
    evento.preventDefault();
    const destino = abasVisaoJogadores[proximo];
    selecionarAbaVisaoJogadores(destino.dataset.playerViewTab);
    destino.focus();
  });
});
$('master-view-tab-master').onclick=()=>selecionarVisaoMestre('mestre');
$('master-view-tab-players').onclick=()=>selecionarVisaoMestre('jogadores');
$('visitor-create-sheet').onclick=()=>{
  abrirTela('tela-personagens');
  mostrarAreaPersonagens('criar');
  $('personagem-tipo').value='pj';
};
$('visitor-open-sheets').onclick=()=>{
  abrirTela('tela-personagens');
  mostrarRegistros('personagens','lista-personagens');
  mostrarAreaPersonagens('fichas');
};
window.addEventListener('puzzle-discovery-change', () => renderizarDescobertasENovidades());
window.addEventListener('command-data-change', () => {
  selecionarVisaoMestre(visaoMestreAtual);
  if ($('investigacao-interativa').dataset.campaign !== campanhaCompartilhada.codigo) {
    $('investigacao-interativa').dataset.campaign = campanhaCompartilhada.codigo;
    investigacaoInterativa.renderizar();
  }
});

function atualizarRelogioMestre() {
  const agora = new Date();
  $('master-live-clock').textContent = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('master-live-clock').dateTime = agora.toISOString();
  $('master-live-timezone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
}
atualizarRelogioMestre();
setInterval(atualizarRelogioMestre, 30000);
$('master-edit-schedule').onclick = () => {
  selecionarAbaMestre('resumo');
  $('campaign-recap-editor').open = true;
  $('campaign-recap-editor').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
$('master-create-riddle').onclick = () => {
  if (campanhaCompartilhada.papel !== 'mestre' || !campanhaCompartilhada.codigo) {
    $('master-riddle-count').textContent = 'Abra uma campanha para preparar os enigmas.';
    return;
  }
  $('investigation-phone-heading').parentElement.open = true;
  $('form-celular').hidden = false;
  $('form-celular').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('form-celular').elements.namedItem('titulo').focus({ preventScroll: true });
};
$('master-riddle-filter').onchange = () => investigacaoInterativa.renderizar();
document.querySelectorAll('[data-master-category]').forEach(botao => {
  botao.onclick = () => {
    selecionarAbaMestre('arquivo');
    const detalhe = $('master-workspace-extra').querySelector('[data-category="' + botao.dataset.masterCategory + '"]');
    if (detalhe) {
      detalhe.open = true;
      detalhe.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
});

// Abas de organização: apenas alternam os painéis; fichas e dados mantêm seu estado.
function selecionarAbaMestre(nome) {
  if (nome === 'progressao') progressao.mestre();
  window.dispatchEvent(new Event('command-data-change'));
  document.querySelectorAll('[data-master-tab]').forEach(aba => {
    const ativa = aba.dataset.masterTab === nome;
    aba.setAttribute('aria-selected', String(ativa));
    aba.tabIndex = ativa ? 0 : -1;
  });
  document.querySelectorAll('.master-workspace-panel').forEach(painel => {
    painel.hidden = painel.id !== 'master-panel-' + nome;
  });
  investigacaoInterativa.renderizar();
  baseDaEquipe.sync();
}
document.querySelectorAll('[data-master-tab]').forEach(aba => {
  aba.addEventListener('click', () => selecionarAbaMestre(aba.dataset.masterTab));
  aba.addEventListener('keydown', event => {
    const abas = [...document.querySelectorAll('[data-master-tab]')];
    let indice = abas.indexOf(aba);
    if (event.key === 'ArrowRight') indice = (indice + 1) % abas.length;
    else if (event.key === 'ArrowLeft') indice = (indice - 1 + abas.length) % abas.length;
    else if (event.key === 'Home') indice = 0;
    else if (event.key === 'End') indice = abas.length - 1;
    else return;
    event.preventDefault();
    selecionarAbaMestre(abas[indice].dataset.masterTab);
    abas[indice].focus();
  });
});
document.querySelectorAll('[data-master-open]').forEach(atalho => {
  atalho.addEventListener('click', () => {
    selecionarAbaMestre(atalho.dataset.masterOpen);
    document.getElementById('master-tab-' + atalho.dataset.masterOpen).focus();
  });
});
selecionarAbaMestre('resumo');

// O arquivo tem sua própria aba para manter o painel compacto.
const arquivoOrganizado = document.getElementById('arquivo-workspace');
if (arquivoOrganizado) document.getElementById('master-panel-arquivo').append(arquivoOrganizado);

// Formato aberto de intercâmbio: JSON portátil para outros sistemas de RPG.
$('exportar-fichas').onclick = () => {
  const fichas = fichasDaMesa();
  if (!fichas.length) { alert('Nenhuma ficha carregada para exportar.'); return; }
  const pacote = {
    format: 'rpg-character-sheets',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    source: 'Codigo Sombrio',
    description: 'Formato aberto: cada ficha preserva seus campos e estruturas originais.',
    fichas
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(pacote, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fichas-rpg-' + new Date().toISOString().slice(0,10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('importar-fichas').onclick = () => $('arquivo-backup-fichas').click();
$('arquivo-backup-fichas').onchange = async event => {
  const arquivo = event.target.files?.[0];
  if (!arquivo) return;
  try {
    const conteudo = JSON.parse(await arquivo.text());
    // Aceita o formato aberto, o backup antigo do Código Sombrio e uma ficha avulsa.
    const fichas = Array.isArray(conteudo) ? conteudo
      : Array.isArray(conteudo.fichas) ? conteudo.fichas
      : (conteudo && typeof conteudo === 'object' && (conteudo.titulo || conteudo.nome) ? [conteudo] : null);
    const formatoAceito = Array.isArray(conteudo)
      || ['rpg-character-sheets', 'codigo-sombrio-fichas'].includes(conteudo?.format || conteudo?.formato);
    if (!formatoAceito || !Array.isArray(fichas) || !fichas.length
      || !fichas.every(f => f && typeof f === 'object'
        && (typeof f.titulo === 'string' || typeof f.nome === 'string')
        && (f.atributos === undefined || (f.atributos && typeof f.atributos === 'object')))) {
      throw Error('Arquivo incompatível');
    }
    const atuais = carregar('personagens');
    const ids = new Set(atuais.map(f => f.id));
    const novas = [];
    for (const original of fichas) {
      const ficha = {...original, id: typeof original.id === 'string' && original.id ? original.id : id(),
        titulo: original.titulo || original.nome};
      if (ids.has(ficha.id)) continue;
      ids.add(ficha.id);
      novas.push(ficha);
    }
    if (!novas.length) { alert('Todas as fichas desse arquivo já estão salvas aqui.'); return; }
    if (!confirm('Importar ' + novas.length + ' ficha(s) como cópias locais privadas, sem substituir as atuais?')) return;
    if (salvar('personagens', [...atuais, ...novas])) {
      atualizarPainelMestre();
      renderizarGaleriaFichas();
      alert('Fichas importadas. Os dados originais foram preservados.');
    }
  } catch {
    alert('Não foi possível importar. Use um arquivo JSON no formato aberto RPG Character Sheets ou uma ficha JSON compatível.');
  } finally {
    event.target.value = '';
  }
};
$('recuperar-fichas').onclick = () => {
  try {
    const backup = lerListaSalva(chave('personagens') + '-backup') || [];
    const atuais = carregar('personagens');
    const ids = new Set(atuais.map(f => f.id));
    const faltantes = backup.filter(f => !ids.has(f.id));
    if (!faltantes.length) { alert('Não há fichas adicionais na cópia local. Se foram criadas em outro link ou dispositivo, abra esse endereço e use Baixar cópia.'); return; }
    if (!confirm('Recuperar ' + faltantes.length + ' ficha(s) da cópia anterior?')) return;
    if (salvar('personagens', [...atuais,...faltantes])) {atualizarPainelMestre();renderizarGaleriaFichas();}
  } catch {alert('Não foi possível acessar a cópia local.');}
};

$('form-personagem').addEventListener('reset', () => {
  $('personagem-habilidades').readOnly = false;
  delete $('personagem-habilidades').dataset.habilidadesManuais;
  $('habilidades-especialidade-regra').textContent = 'Escolha uma especialidade cadastrada para receber suas duas habilidades automaticamente, sem alterar perícias: Perito Criminal, Analista Criminal, Analista Forense, Médico Legista, Policial Tático, Investigador Disfarçado ou Interrogador.';
  queueMicrotask(()=>{renderizarPreviaImagemPersonagem();$('personagem-imagem-upload-status').textContent='JPG, PNG ou WebP · a imagem é reduzida para a ficha';});
});

function podeEditarHistoriaFicha(ficha, compartilhada) {
  if(!ficha)return false;
  if(!compartilhada)return true;
  return campanhaCompartilhada.papel==='mestre'||(campanhaCompartilhada.papel==='jogador'
    &&ficha.tipo==='pj'&&!!auth.currentUser?.uid&&ficha.ownerUid===auth.currentUser.uid);
}
function atualizarContadorHistoria(){
  const total=Array.from($('ficha-historia-texto').value).length;
  $('story-editor-count').textContent=total.toLocaleString('pt-BR')+' '+(total===1?'caractere':'caracteres');
}
$('ficha-historia-texto').addEventListener('input',atualizarContadorHistoria);
$('ficha-historia-editor').addEventListener('toggle',atualizarContadorHistoria);
$('ficha-historia-cancelar').onclick=()=>{
  $('ficha-historia-editor').open=false;
  const ficha=campanhaCompartilhada.fichas.find(f=>f.id===personagemAberto)||carregar('personagens').find(f=>f.id===personagemAberto);
  $('ficha-historia-texto').value=ficha?.historia||'';
  atualizarContadorHistoria();
  $('ficha-historia-status').textContent='';
};
$('ficha-historia-form').onsubmit=async event=>{
  event.preventDefault();
  const fichaId=personagemAberto;
  const compartilhada=campanhaCompartilhada.fichas.find(f=>f.id===fichaId);
  const locais=carregar('personagens');
  const ficha=compartilhada||locais.find(f=>f.id===fichaId);
  const status=$('ficha-historia-status');
  if(!podeEditarHistoriaFicha(ficha,!!compartilhada)){status.textContent='Você só pode editar a história da própria ficha.';return;}
  const historia=$('ficha-historia-texto').value.trim();
  const button=event.currentTarget.querySelector('[type="submit"]');
  button.disabled=true;status.textContent='Salvando história…';
  try{
    const nova={...ficha,historia};
    if(compartilhada)await salvarFichaCompartilhada(nova);
    else{locais[locais.findIndex(f=>f.id===fichaId)]=nova;if(!salvar('personagens',locais))throw Error('Falha ao salvar.');atualizarPainelMestre();}
    if(personagemAberto===fichaId){$('ficha-historia').textContent=historia||'História ainda não registrada.';$('ficha-historia-editor').open=false;status.textContent='História salva. Os demais dados da ficha foram mantidos.';}
  }catch(error){if(personagemAberto===fichaId)status.textContent='Não foi possível salvar. Seu texto continua no campo para tentar novamente.';}
  finally{button.disabled=false;}
};

$('personagem-imagem-salvar').onclick=async()=>{
  const button=$('personagem-imagem-salvar');
  const status=$('personagem-imagem-upload-status');
  const fichaId=personagemEditandoId;
  if(!fichaId)return;
  const imagem=$('personagem-imagem').value.trim();
  if(imagem&&!imagemFichaPermitida(imagem)){status.textContent='Escolha uma imagem ou informe um link http/https válido.';return;}
  const compartilhada=campanhaCompartilhada.fichas.find(f=>f.id===fichaId);
  const locais=carregar('personagens');
  const atual=compartilhada||locais.find(f=>f.id===fichaId);
  if(!atual){status.textContent='Ficha não encontrada. Reabra a ficha e tente novamente.';return;}
  button.disabled=true;status.textContent='Salvando imagem…';
  try{
    const nova={...atual,imagem};
    if(compartilhada)await salvarFichaCompartilhada(nova);
    else{const indice=locais.findIndex(f=>f.id===fichaId);locais[indice]=nova;if(!salvar('personagens',locais))throw Error('Não foi possível salvar neste navegador.');atualizarPainelMestre();}
    if(personagemEditandoId===fichaId)status.textContent=imagem?'Imagem salva na ficha. Os demais dados foram mantidos.':'Imagem removida da ficha. Os demais dados foram mantidos.';
  }catch(error){status.textContent=error.message||'Não foi possível salvar a imagem. Verifique a conexão.';}
  finally{button.disabled=false;}
};
$('personagem-imagem').addEventListener('input',renderizarPreviaImagemPersonagem);
$('personagem-imagem-escolher').onclick=()=>$('personagem-imagem-arquivo').click();
$('personagem-imagem-arquivo').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  try{$('personagem-imagem').value=await prepararImagemPersonagem(file);$('personagem-imagem-upload-status').textContent='Imagem reduzida e pronta para salvar com a ficha.';renderizarPreviaImagemPersonagem();}
  catch(error){$('personagem-imagem-upload-status').textContent=error.message||'Não foi possível adicionar essa imagem.';}
});
$('personagem-imagem-remover').onclick=()=>{$('personagem-imagem').value='';$('personagem-imagem-upload-status').textContent='Imagem removida. Salve a ficha para confirmar.';renderizarPreviaImagemPersonagem();};
const personImageField=document.querySelector('.character-image-field');
personImageField.addEventListener('dragover',event=>{event.preventDefault();personImageField.classList.add('is-dragging');});
personImageField.addEventListener('dragleave',()=>personImageField.classList.remove('is-dragging'));
personImageField.addEventListener('drop',async event=>{event.preventDefault();personImageField.classList.remove('is-dragging');const file=event.dataTransfer.files?.[0];if(!file)return;try{$('personagem-imagem').value=await prepararImagemPersonagem(file);$('personagem-imagem-upload-status').textContent='Imagem reduzida e pronta para salvar com a ficha.';renderizarPreviaImagemPersonagem();}catch(error){$('personagem-imagem-upload-status').textContent=error.message||'Não foi possível adicionar essa imagem.';}});

// Alguns navegadores restauram a seleção sem disparar change.
$('personagem-classe').addEventListener('input', atualizarHabilidadesEspecialidade);
$('personagem-classe-personalizada').addEventListener('input', atualizarHabilidadesEspecialidade);
window.addEventListener('pageshow', atualizarHabilidadesEspecialidade);
atualizarHabilidadesEspecialidade();

const centralComando = iniciarCentral({
  context: () => ({uid:auth.currentUser?.uid||'',codigo:campanhaCompartilhada.codigo,papel:campanhaCompartilhada.papel}),
  read:carregar, save:salvar, sheets:fichasDaMesa,
  archive:() => arquivoPainel.records(),
  open:() => abrirTela('tela-mestre'), tab:selecionarAbaMestre,
  openSheet:abrirFicha, openSession:abrirMesaSessao, openCases:()=>abrirTela('tela-casos'),
  sessionCode:gerarCodigoSessao, refresh:atualizarPainelMestre
});
$('cs-cm-open-dice').onclick=()=>abrirTela('tela-dados');

ferramentasCombate=iniciarFerramentasCombate({
 db:supabase,
 context:()=>({codigo:campanhaCompartilhada.codigo,papel:campanhaCompartilhada.papel,uid:auth.currentUser?.uid||'',combate:campanhaCompartilhada.combatePublico}),
 sheets:()=>campanhaCompartilhada.fichas,
 abilities:habilidadesDaFicha,
 auto:comandoCombateAutomatico,
 saveOwn:async ficha=>{if(!jogadorControlaFichaCombate(ficha))throw Error('Sem permissão');await salvarFichaCompartilhada(ficha);}
});
window.addEventListener('command-data-change',()=>ferramentasCombate.sync());
ferramentasCombate.sync();
