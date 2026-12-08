// Página do jogador: gera/recupera a cartela e acompanha os sorteios.
// PESSOAS e FOTO_CENTRO vêm de pessoas.js
const CHAVE = "bingo_cartela"; // guarda {n, p (partida), r (rodada), m (casas marcadas)}
const PAUSA_BINGO = 30000; // ms antes de poder apertar BINGO de novo
const INTERVALO = 3000; // ms entre consultas ao servidor

const $ = id => document.getElementById(id);
const boasVindas = $("boasVindas");
const jogo = $("jogo");
const numeroCartela = $("numeroCartela");
const grade = $("gradeCartela");

let numero = null;
let cartela = [];
let sorteados = [];
let timer = null;
let partida = "0";
let fase = "linha"; // "linha" ou "completa": o que vale como BINGO agora (o sorteador controla)
let ultimaDecisao = null; // id da última resposta do sorteador já tratada
let wakeLock = null;
let rodada; // identifica o sorteio atual; muda quando o organizador reseta
let sorteadosSet = new Set();
let marcadas = new Set(); // posições (0-24) marcadas pelo jogador (FIXAS: depois de marcar, não desmarca)
let timerAviso = null;
let timerBingo = null;

const fmt = n => String(n).padStart(2, "0");

async function chamar(url, opcoes) {
  const resp = await fetch(url, opcoes);
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const e = new Error(dados.erro || "Falha na conexão");
    e.status = resp.status;
    throw e;
  }
  return dados;
}

function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ n: numero, p: partida, r: rodada, m: [...marcadas] }));
  } catch (e) {}
}

function esquecer() {
  try { localStorage.removeItem(CHAVE); } catch (e) {}
}

function lido() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch (e) { return null; }
}

/* ---------- Fluxo ---------- */
function mostrarBoasVindas(msg) {
  jogo.hidden = true;
  numeroCartela.hidden = true;
  boasVindas.hidden = false;
  $("erroGerar").textContent = msg || "";
  clearInterval(timer);
}

function iniciarJogo(n, c, p, marcasSalvas, rodadaSalva) {
  numero = n;
  cartela = c;
  partida = p;
  rodada = rodadaSalva;
  sorteadosSet = new Set();
  marcadas = new Set(marcasSalvas || []);
  salvar();

  numeroCartela.innerHTML = `<small>Cartela</small>#${fmt(n)}`;
  numeroCartela.hidden = false;
  boasVindas.hidden = true;
  jogo.hidden = false;
  $("contTotal").textContent = `/ ${PESSOAS.length}`;

  desenharGrade();
  atualizarBotaoBingo();
  atualizar();
  manterTelaLigada();
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) atualizar(); }, INTERVALO);
}

function desenharGrade() {
  grade.innerHTML = "";
  cartela.forEach((idx, pos) => {
    const casa = document.createElement("div");
    casa.className = "casa";
    casa.dataset.pos = pos;
    const img = document.createElement("img");
    const nome = document.createElement("div");
    nome.className = "nome";

    if (idx === -1) {
      casa.classList.add("livre", "marcada");
      img.src = FOTO_CENTRO;
      img.alt = "Livre";
      nome.textContent = "Nazaré";
      const selo = document.createElement("div");
      selo.className = "selo";
      selo.textContent = "LIVRE";
      casa.append(img, selo, nome);
    } else {
      img.src = PESSOAS[idx].foto;
      img.alt = PESSOAS[idx].nome;
      nome.textContent = PESSOAS[idx].nome;
      const marca = document.createElement("div");
      marca.className = "marca";
      marca.textContent = "✓";
      casa.append(img, marca, nome);
      casa.classList.toggle("marcada", marcadas.has(pos));
      casa.addEventListener("click", () => tentarMarcar(pos, casa));
    }
    grade.appendChild(casa);
  });
}

function aviso(texto) {
  const el = $("aviso");
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), 2600);
}

// Marcação FIXA: só marca quem já foi sorteado e, depois de marcado, o toque não desfaz.
async function tentarMarcar(pos, casa) {
  if (marcadas.has(pos)) return; // já está fixa
  const idx = cartela[pos];
  if (!sorteadosSet.has(idx)) {
    // O celular pode estar alguns segundos atrasado: confere de novo antes de recusar.
    await atualizar();
    if (marcadas.has(pos)) return;
  }
  if (!sorteadosSet.has(idx)) {
    casa.classList.remove("recusa");
    void casa.offsetWidth; // reinicia a animação
    casa.classList.add("recusa");
    aviso(`${PESSOAS[idx].nome} ainda não foi sorteado(a).`);
    return;
  }
  marcadas.add(pos);
  casa.classList.add("marcada");
  salvar();
  atualizarBotaoBingo();
  if (navigator.vibrate) navigator.vibrate(30);
}

const LINHAS = (() => {
  const l = [];
  for (let i = 0; i < 5; i++) {
    l.push([0, 1, 2, 3, 4].map(c => i * 5 + c)); // horizontal
    l.push([0, 1, 2, 3, 4].map(r => r * 5 + i)); // vertical
  }
  l.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]); // diagonais
  return l;
})();

// A casa livre (-1) conta como marcada.
function feitaNaPos(pos) {
  return cartela[pos] === -1 || marcadas.has(pos);
}

function bingoValido() {
  if (!cartela.length) return false;
  if (fase === "completa") return cartela.every((_, pos) => feitaNaPos(pos));
  return LINHAS.some(l => l.every(feitaNaPos));
}

function atualizarBotaoBingo() {
  // Só libera quando as marcações realmente formam o que vale agora:
  // linha (horizontal, vertical ou diagonal) e, depois, a cartela completa.
  // O botão fica sempre livre (só pausa depois de enviar). A validação acontece ao clicar.
  $("btnBingo").disabled = !!timerBingo;
  $("btnBingo").textContent = fase === "completa" ? "🎉 BINGO! (cartela completa)" : "🎉 BINGO! (linha)";
  $("faseAtual").textContent = fase === "completa" ? "Valendo agora: cartela completa" : "Valendo agora: linha";
  $("dicaBingo").hidden = false;
  $("dicaBingo").textContent = fase === "completa"
    ? "Agora vale a CARTELA COMPLETA: todas as pessoas marcadas."
    : "Vale LINHA: 5 em linha na horizontal, vertical ou diagonal (a casa livre conta).";
}

function atualizar() {
  return chamar("/api/estado")
    .then(d => {
      if (d.partida !== undefined && d.partida !== partida) {
        // O organizador começou uma nova partida: esta cartela não vale mais.
        esquecer();
        numero = null;
        clearTimeout(timerBingo);
        timerBingo = null;
        $("statusBingo").hidden = true;
        fecharConfirmacao();
        mostrarBoasVindas("Uma nova partida começou! Gere a sua nova cartela.");
        return;
      }
      aplicar(d.sorteados || [], d.rodada, d.fase, d.decisoes);
    })
    .catch(() => {}); // sem sinal: tenta de novo no próximo ciclo
}

// Só mostra o que foi sorteado; quem marca a cartela é o jogador.
// Resposta do sorteador a um pedido de BINGO (aceito/recusado), enviada para todos.
function mostrarDecisao(texto, tipo) {
  const box = $("decisao");
  $("decisaoTexto").textContent = texto;
  box.className = "decisao " + (tipo || "");
  box.hidden = false;
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
}

function tratarDecisoes(decisoes) {
  if (!Array.isArray(decisoes)) return;
  const maior = decisoes.reduce((m, d) => Math.max(m, d.id), 0);
  if (ultimaDecisao === null) { // primeira leitura: não repete o que aconteceu antes de entrar
    ultimaDecisao = maior;
    return;
  }
  decisoes.filter(d => d.id > ultimaDecisao).forEach(d => {
    const minha = d.n === numero;
    const nome = d.fase === "linha" ? "linha" : "cartela completa";
    if (minha) {
      clearTimeout(timerBingo);
      timerBingo = null;
      $("statusBingo").hidden = true;
      if (d.tipo === "aceito") {
        mostrarDecisao(d.fase === "linha"
          ? "🎉 Seu BINGO de linha foi ACEITO! Agora vale a cartela completa."
          : "🏆 Seu BINGO de cartela completa foi ACEITO! Parabéns!", "aceito");
      } else {
        mostrarDecisao("Seu BINGO de " + nome + " não foi aceito. Continue jogando!", "recusado");
      }
    } else if (d.tipo === "aceito") {
      mostrarDecisao(d.fase === "linha"
        ? `A cartela #${fmt(d.n)} fez BINGO de linha! Agora vale a cartela completa.`
        : `A cartela #${fmt(d.n)} completou a cartela! Fim do jogo.`);
    }
  });
  ultimaDecisao = Math.max(ultimaDecisao, maior);
  atualizarBotaoBingo();
}

async function manterTelaLigada() {
  try {
    if (navigator.wakeLock && !document.hidden) wakeLock = await navigator.wakeLock.request("screen");
  } catch (e) {}
}

function aplicar(lista, rodadaServidor, faseServidor, decisoes) {
  if (faseServidor && faseServidor !== fase) {
    fase = faseServidor;
    atualizarBotaoBingo();
  }
  tratarDecisoes(decisoes);
  if (rodadaServidor !== undefined && rodadaServidor !== rodada) {
    // O sorteio foi reiniciado (sem trocar de partida): as marcações antigas não valem mais.
    if (rodada !== undefined && marcadas.size) {
      marcadas.clear();
      desenharGrade();
      aviso("O sorteio foi reiniciado. Marcações limpas.");
    }
    rodada = rodadaServidor;
    salvar();
    atualizarBotaoBingo();
  }
  const anterior = sorteados.length;
  sorteados = lista;
  sorteadosSet = new Set(lista);

  const ultimo = lista[lista.length - 1];
  if (ultimo !== undefined) {
    $("ultimoFoto").src = PESSOAS[ultimo].foto;
    $("ultimoNome").textContent = PESSOAS[ultimo].nome;
  } else {
    $("ultimoFoto").removeAttribute("src");
    $("ultimoNome").textContent = "Aguardando…";
  }
  $("contSorteados").textContent = lista.length;

  const ol = $("listaSorteados");
  ol.innerHTML = "";
  [...lista].reverse().forEach((idx, i) => {
    const li = document.createElement("li");
    li.value = lista.length - i;
    li.textContent = PESSOAS[idx].nome;
    ol.appendChild(li);
  });

  if (lista.length > anterior && navigator.vibrate) navigator.vibrate(60);
}

async function gerar() {
  const btn = $("btnGerar");
  btn.disabled = true;
  $("erroGerar").textContent = "";
  try {
    const d = await chamar("/api/cartela", { method: "POST" });
    iniciarJogo(d.numero, d.cartela, d.partida);
  } catch (e) {
    $("erroGerar").textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- BINGO ---------- */
function abrirConfirmacao() {
  if (!bingoValido()) { // sem linha (ou sem cartela completa): não deixa enviar
    aviso(fase === "completa"
      ? "Ainda não: marque todas as pessoas da cartela."
      : "Ainda não tem uma linha completa (horizontal, vertical ou diagonal).");
    return;
  }
  $("bingoNumero").textContent = `#${fmt(numero)}`;
  $("modalBingo").hidden = false;
}

function fecharConfirmacao() {
  $("modalBingo").hidden = true;
}

async function enviarBingo() {
  const btn = $("btnConfirmarBingo");
  btn.disabled = true;
  $("erroBingo").textContent = "";
  try {
    await chamar("/api/bingo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ n: numero, p: partida, m: [...marcadas] })
    });
    fecharConfirmacao();
    $("statusBingo").textContent = `BINGO enviado! O sorteador vai conferir a cartela #${fmt(numero)}.`;
    $("statusBingo").hidden = false;
    if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    // Bloqueia o botão por um tempo para ninguém apertar várias vezes.
    timerBingo = setTimeout(() => {
      timerBingo = null;
      $("statusBingo").hidden = true;
      atualizarBotaoBingo();
    }, PAUSA_BINGO);
    atualizarBotaoBingo();
  } catch (e) {
    $("erroBingo").textContent = e.message;
    if (e.status === 409) atualizar(); // partida mudou
  } finally {
    btn.disabled = false;
  }
}

async function recuperar(n, p, marcasSalvas, rodadaSalva) {
  try {
    const d = await chamar(`/api/cartela?n=${n}` + (p !== undefined ? `&p=${encodeURIComponent(p)}` : ""));
    iniciarJogo(d.numero, d.cartela, d.partida, marcasSalvas, rodadaSalva);
  } catch (e) {
    if (e.status === 404) {
      esquecer();
      mostrarBoasVindas("Essa cartela não existe mais (uma nova partida pode ter começado). Gere uma nova.");
    } else {
      mostrarBoasVindas(e.message);
    }
  }
}

$("btnGerar").addEventListener("click", gerar);
$("btnBingo").addEventListener("click", abrirConfirmacao);
$("btnCancelarBingo").addEventListener("click", fecharConfirmacao);
$("btnConfirmarBingo").addEventListener("click", enviarBingo);
$("formRecuperar").addEventListener("submit", e => {
  e.preventDefault();
  const n = parseInt($("inputRecuperar").value, 10);
  if (n > 0) recuperar(n);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && numero) { atualizar(); manterTelaLigada(); } });
$("btnDecisaoOk").addEventListener("click", () => ($("decisao").hidden = true));

const salvo = lido();
if (salvo && salvo.n) recuperar(salvo.n, salvo.p, salvo.m, salvo.r);
else mostrarBoasVindas();
