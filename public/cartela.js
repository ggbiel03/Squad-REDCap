// Página do jogador: gera/recupera a cartela e acompanha os sorteios.
// PESSOAS e FOTO_CENTRO vêm de pessoas.js
const CHAVE = "bingo_cartela"; // guarda {n, p (partida), r (rodada), m (casas marcadas)}
const PAUSA_BINGO = 30000; // ms antes de poder apertar BINGO de novo
const INTERVALO = 4000; // ms entre consultas ao servidor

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

function atualizarBotaoBingo() {
  // 4 pessoas + a casa livre é o mínimo para uma linha. Evita toques sem querer logo no começo.
  const pronto = marcadas.size >= 4 && !timerBingo;
  $("btnBingo").disabled = !pronto;
  $("dicaBingo").hidden = marcadas.size >= 4;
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
      aplicar(d.sorteados || [], d.rodada);
    })
    .catch(() => {}); // sem sinal: tenta de novo no próximo ciclo
}

// Só mostra o que foi sorteado; quem marca a cartela é o jogador.
function aplicar(lista, rodadaServidor) {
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
      body: JSON.stringify({ n: numero, p: partida })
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
document.addEventListener("visibilitychange", () => { if (!document.hidden && numero) atualizar(); });

const salvo = lido();
if (salvo && salvo.n) recuperar(salvo.n, salvo.p, salvo.m, salvo.r);
else mostrarBoasVindas();
