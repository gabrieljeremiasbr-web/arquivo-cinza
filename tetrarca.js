const interfaceTetrarca = "\n<section class=\"painel\">\n<header class=\"topo\"><small>CÓDIGO SOMBRIO · VISÃO DO JOGADOR</small></header>\n<div class=\"hero\"><h2></h2><p>O compartimento da oficina está protegido por um cadeado de quatro dígitos.</p></div>\n<div class=\"metodos\" role=\"group\" aria-label=\"Escolher como abrir\">\n<button type=\"button\" class=\"cursor-interaction\" data-method=\"code\" aria-pressed=\"true\"><img alt=\"\" src=\"data:image/webp;base64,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\"><span>Combinação</span></button>\n<button type=\"button\" class=\"cursor-interaction\" data-method=\"cut\" aria-pressed=\"false\"><img alt=\"\" src=\"data:image/webp;base64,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\"><span>Alicate de corte<small>Desafio de timing</small></span></button>\n<button type=\"button\" class=\"cursor-interaction\" data-method=\"pick\" aria-pressed=\"false\"><img alt=\"\" src=\"data:image/webp;base64,UklGRtgEAABXRUJQVlA4IMwEAAAQGACdASqhAEsAPlUmkEajoaGhJBbaAHAKiWkA0hnSvo7ONaAXYe/77vMk3994FbjX9N/0H9A/GTnP45v9d4A3ivSqfzf/l/yHnE+cv/H/hfgI/l/9Y613pAEPhcBGYUIRcxvzYU+0oUocmbQzHSPzs6XPljwUf/+FP2oEaWGw7bn7M/EDe0O3715mVXFSE390wsRNRDqu+e6mS9r/+kKPFaepeIqL+ILW/zxJflDQf7k/H337Yp4iiaZdnW/LAlZSNGCpLdp95QAA/v0g15dI5j4hqeMYI599Aw7L4sV4+NuKLFsCINdDDus7UeqkNmW7863QOAuSTT39uVJR6UXwqswmUb3UIEI5MVykIVbo2fvibQVBqZnq/kNQSQI6tKp+/jYGlLM9hhtFIuRqrO2+flkUMh6rrwd79hrnn/Ck5kGKPNhxkBmhprhX2L0FHNhff129S2y3MFxNj1lbi6i1JTG1LKoCKrbHItAy9QztA7HdrYwiPdxu9pt0KO6enbCaLhef4atkrX3lRtgeuZiASXur169EjuJE4sOZt+QznhKAgmb2PZGlaov/+V5DjuoeO4ciPPX7v0l1IGMNFIHVQAMBMYfCB7j9VwsuHXq9pBZOB76OeWGdMiFFV6mkpLxPR322JDQj6QlbS1fV9N1z66usgsAhKDByXbSybPds4UNZIdnHkiww6i0i0c6zy1/loVgu29ecGEghm25r+mmxTw56qdYSbxp5/dOk96mDf8ZOZEnW+MY7RE0dzfaXLKms2Gjrxjy/HLoLypSC+fIx/r4BFvqBofMUK46xod7Wr/ZO+kj6mbNAdKugLtkX9Y7zMv/qeDhZEn3AjZPorwD3UnkbKeN0EScA4I0Yo/LPkwaCZ+riVtjhtxz2h2pK2Lz6SLSeDzu6ZQojpZrDsY7Dk53xXOlFcbe9l/OF6URLS71I6+wJ9aQ9MbtiNMT1cKYnX3HNXRsRT+mQv+t/nv6t/KtuGsAzRY6dXSR34sdW5y8gxRzFg3hEaHn6T5qMvZcFS19n6jcI7zLhnCqZbzt9CHcHKUxhUHGDm3y7iTzOl0DU5ZEMtfSts3qbF0LYinrarC2weQSwg3WQMmMMbrXN73unEp2msX5NGsuW650dQMfmVGqGrJImhVKnYBDWZiVz1qCh4KGk7U8/vhRhakeRMt6p5GPJnBzlQN9GVWlMg1sPIybZABlqA6IH4nkDu4hXzAmAk3MH/vV5pG9WAj5ZfYjrxLis4qjUEnj4mABcm+5NyPILTyOWlB2ye1lF9aN98dAGvYvZWh/7NwpbiuXSaIc5NhC3HNrgdbIFVhWskj0h0ULVVQ8U71zVye1KCYMCf7PXjv96+RBLcXzLDwEKk9VHzs4mccauXDmAXpisdYURMJ0UnXTZOJInABXqL9+Pa9seQ3Mu8A5F3MKyEPH/Smh5iLzUnffKecL2sJUsa0m6wCROyI5uySrgeDSafQQOy7LfibEKW/5Aqbq7Ri5eo7w3ayVZ6FEaqfAsCj+2qQ17Bo5jVWGln6HF0N320199q8dtKAufTQ59ONgLkOA3o8eJ8yDswkdN6mZYcqb7/EjQOg4ADu2MaiUipIWSQxU+6IFmPiCxu1WnrMn+euaoQSPlV0oRWHFQ8AAA\"><span>Gazua<small>Três encaixes</small></span></button>\n</div>\n<div class=\"base\"><div class=\"controle\">\n<div data-combinacao><div class=\"arco-demo\" aria-hidden=\"true\"></div><div class=\"corpo\"><div class=\"discos\" aria-label=\"Quatro discos do cadeado\"></div></div><p>Arraste os números para girar os discos ou use as setas.</p></div>\n\n<p data-rule hidden></p>\n<div data-corte hidden>\n  <div class=\"alicate-demo\" aria-hidden=\"true\">✂</div>\n  <div class=\"trilho-corte\" aria-hidden=\"true\"><span class=\"alvo-corte\"></span><span class=\"marca-corte\"></span></div>\n  <p data-progresso-corte>Cortes certos: 0 de 3</p>\n</div>\n<div data-gazua hidden>\n  <div class=\"gazua-cena\" aria-hidden=\"true\"><span class=\"fenda\"></span><span class=\"haste\"></span></div>\n  <label>Mover a gazua <input data-angulo type=\"range\" min=\"0\" max=\"100\" value=\"50\"></label>\n  <p data-encaixes>Encaixes encontrados: 0 de 3</p>\n</div>\n<button type=\"button\" class=\"cursor-interaction\" data-try>Tentar abrir</button>\n<p role=\"status\">Cadeado trancado.</p></div><p class=\"pista\"></p></div>\n</section>\n";

export function criarTetrarca(item, desbloquear) {
  const root = document.createElement('div');
  root.className = 'tetrarca';
  root.innerHTML = interfaceTetrarca;
  root.querySelector('h2').textContent = item.titulo;
  root.querySelector('.pista').textContent = item.dica || 'Nenhum bilhete encontrado.';
  const digits = [0, 0, 0, 0];
  const status = root.querySelector('[role=status]');
  const action = root.querySelector('[data-try]');
  const controls = [];
  const methods = [...root.querySelectorAll('[data-method]')];
  const rule = root.querySelector('[data-rule]');
  let method = 'code';
  const corte = root.querySelector('[data-corte]');
  const marcador = corte.querySelector('.marca-corte');
  const alicate = corte.querySelector('.alicate-demo');
  const progressoCorte = root.querySelector('[data-progresso-corte]');
  let cortes = 0;
  let faseCorte = 0;
  let quadroCorte;
  function animarCorte(agora) {
    if (method !== 'cut' || root.classList.contains('aberto') || !root.isConnected) return;
    const ciclo = ((agora - faseCorte) % 2200) / 1100;
    const posicao = (ciclo <= 1 ? ciclo : 2 - ciclo) * 100;
    marcador.style.setProperty('--pos', posicao + '%');
    marcador.dataset.posicao = posicao;
    quadroCorte = requestAnimationFrame(animarCorte);
  }
  const gazua = root.querySelector('[data-gazua]');
  const angulo = root.querySelector('[data-angulo]');
  const cena = gazua.querySelector('.gazua-cena');
  const encaixes = root.querySelector('[data-encaixes]');
  const alvos = [25, 74, 42];
  let etapa = 0;
  function perto() { return Math.abs(Number(angulo.value) - alvos[etapa]) <= 6; }
  function mover() {
    cena.style.setProperty('--angulo', (Number(angulo.value) - 50) * 1.1 + 'deg');
    cena.classList.toggle('quente', perto());
    encaixes.textContent = 'Encaixes encontrados: ' + etapa + ' de 3' + (perto() ? ' · Encaixe encontrado!' : '');
  }
  angulo.addEventListener('input', mover);
  function select(next) {
    method = next;
    methods.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.method === method)));
    root.querySelector('[data-combinacao]').hidden = method !== 'code';
    rule.hidden = method === 'code';
    gazua.hidden = method !== 'pick';
    corte.hidden = method !== 'cut';
    cancelAnimationFrame(quadroCorte);
    if (method === 'cut') {
      faseCorte = performance.now();
      marcador.dataset.posicao = 0;
      marcador.style.setProperty('--pos', '0%');
      quadroCorte = requestAnimationFrame(animarCorte);
    }
    if (method === 'pick') mover();
    rule.textContent = method === 'cut'
      ? 'Aperte o alicate quando o marcador estiver na faixa verde.'
      : 'Mova a gazua. Quando a fenda brilhar, confirme o encaixe.';
    action.textContent = method === 'code' ? 'Tentar abrir' : method === 'pick' ? 'Confirmar encaixe' : 'Apertar alicate';
    status.textContent = 'Cadeado trancado.';
  }
  methods.forEach(button => button.onclick = () => select(button.dataset.method));
  function open(message, conteudo) {
    root.classList.add('aberto');
    [...controls, ...methods].forEach(control => { control.disabled = true; });
    angulo.disabled = true;
    action.hidden = true;
    status.textContent = message;
    const descoberta = document.createElement('p');
    descoberta.className = 'carro-descoberta';
    descoberta.textContent = conteudo;
    status.after(descoberta);
  }
  async function tentar(codigo, mensagem) {
    action.disabled = true;
    try {
      const conteudo = await desbloquear(codigo);
      if (conteudo) open(mensagem, conteudo);
      else status.textContent = 'A combinação não abriu o cadeado.';
    } catch {
      status.textContent = 'Não foi possível verificar a tentativa. Tente novamente.';
    } finally {
      action.disabled = false;
    }
  }
  digits.forEach((_, index) => {
    const wheel = document.createElement('div');
    const display = document.createElement('output');
    display.textContent = '0';
    display.setAttribute('aria-label', 'Disco ' + (index + 1));
    function girar(step) {
      if (root.classList.contains('aberto')) return;
      digits[index] = (digits[index] + step + 10) % 10;
      display.textContent = digits[index];
      display.classList.remove('girando');
      void display.offsetWidth;
      display.classList.add('girando');
      status.textContent = 'Cadeado trancado.';
    }
    let gesto;
    display.addEventListener('pointerdown', event => {
      if (root.classList.contains('aberto') || event.button !== 0 || gesto) return;
      gesto = { id: event.pointerId, y: event.clientY };
      display.setPointerCapture(event.pointerId);
    });
    display.addEventListener('pointermove', event => {
      if (gesto?.id !== event.pointerId) return;
      const passos = Math.trunc((gesto.y - event.clientY) / 22);
      if (passos) {
        girar(passos % 10);
        gesto.y -= passos * 22;
      }
    });
    display.addEventListener('lostpointercapture', () => { gesto = undefined; });
    const button = (label, step) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'cursor-interaction';
      control.textContent = label;
      control.setAttribute('aria-label', (step > 0 ? 'Aumentar' : 'Diminuir') + ' disco ' + (index + 1));
      control.onclick = () => girar(step);
      controls.push(control);
      return control;
    };
    wheel.append(button('▲', 1), display, button('▼', -1));
    root.querySelector('.discos').append(wheel);
  });
  action.onclick = () => {
    if (action.disabled || root.classList.contains('aberto')) return;
    if (method === 'pick') {
      if (etapa === alvos.length) { void tentar('gazua', 'O cadeado abriu em silêncio.'); return; }
      if (!perto()) {
        status.textContent = 'Ainda não encaixou. Mova a gazua mais um pouco.';
        return;
      }
      etapa += 1;
      mover();
      if (etapa === alvos.length) void tentar('gazua', 'O cadeado abriu em silêncio.');
      else status.textContent = 'Você ouviu um clique. Procure o próximo encaixe.';
    } else if (method === 'cut') {
      if (cortes === 3) { void tentar('alicate', 'O cadeado cedeu com um estalo alto.'); return; }
      const posicao = Number(marcador.dataset.posicao);
      alicate.classList.remove('cortou');
      void alicate.offsetWidth;
      alicate.classList.add('cortou');
      if (posicao < 38 || posicao > 62) {
        status.textContent = 'O alicate escapou e fez barulho. Tente de novo.';
        return;
      }
      cortes += 1;
      progressoCorte.textContent = 'Cortes certos: ' + cortes + ' de 3';
      if (cortes === 3) void tentar('alicate', 'O cadeado cedeu com um estalo alto.');
      else {
        status.textContent = 'O metal cedeu um pouco.';
        faseCorte = performance.now();
        marcador.dataset.posicao = 0;
        marcador.style.setProperty('--pos', '0%');
      }
    } else {
      void tentar(digits.join(''), 'Cadeado aberto.');
    }
  };
  select('code');
  if (item.conteudo) open('Compartimento aberto.', item.conteudo);
  return root;
}
