// Painel do sorteador (online). A lista de sorteados vive no servidor,
// então os jogadores veem o resultado em tempo real nas suas cartelas.
// PESSOAS vem de pessoas.js

const grid = document.getElementById("grid");
const destaqueFoto = document.getElementById("destaqueFoto");
const destaqueNome = document.getElementById("destaqueNome");
const contador = document.getElementById("contador");
const btnSortear = document.getElementById("btnSortear");
const btnResetar = document.getElementById("btnResetar");
const btnFullscreen = document.getElementById("btnFullscreen");
const finalMsg = document.getElementById("finalMsg");
const statusBingo = document.getElementById("statusBingo");

let sorteados = new Set();
const ordem = new Map(); // índice -> ordem em que foi sorteado
let sorteando = false;
let senha = sessionStorage.getItem("bingo_senha") || "";

/* ---------------- API ---------------- */
async function api(acao, metodo = "GET", extra = {}) {
  const opcoes = { method: metodo, headers: { "x-host-password": senha } };
  let url = "/api/host";
  if (metodo === "GET") {
    url += `?acao=${acao}`;
  } else {
    opcoes.headers["Content-Type"] = "application/json";
    opcoes.body = JSON.stringify({ acao, ...extra });
  }
  const resp = await fetch(url, opcoes);
  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    sessionStorage.removeItem("bingo_senha");
    senha = "";
    mostrarLogin("Senha incorreta.");
    throw new Error("não autorizado");
  }
  if (!resp.ok && resp.status !== 409) throw new Error(dados.erro || "Falha na conexão");
  return { status: resp.status, ...dados };
}

/* ---------------- Tela principal ---------------- */
function aplicarSorteados(lista) {
  sorteados = new Set(lista);
  ordem.clear();
  lista.forEach((idx, i) => ordem.set(idx, i + 1));
  finalMsg.classList.toggle("visivel", sorteados.size === PESSOAS.length);
  btnSortear.textContent = sorteados.size === PESSOAS.length ? "TODOS SORTEADOS" : "SORTEAR";
  renderGrid();
  if (typeof renderBingos === "function" && pedidos.length) renderBingos();
}

function renderGrid() {
  grid.innerHTML = "";

  PESSOAS.forEach((pessoa, index) => {
    const card = document.createElement("div");
    card.className = "pessoa";
    card.dataset.index = index;
    if (sorteados.has(index)) card.classList.add("sorteada");
    card.title = pessoa.nome;

    const img = document.createElement("img");
    img.src = pessoa.foto;
    img.alt = pessoa.nome;
    const marca = document.createElement("div");
    marca.className = "marca";
    marca.textContent = "✓";
    const ord = document.createElement("div");
    ord.className = "ordem";
    ord.textContent = ordem.has(index) ? ordem.get(index) : "";
    const nome = document.createElement("div");
    nome.className = "nome";
    nome.textContent = pessoa.nome;
    card.append(img, marca, ord, nome);

    grid.appendChild(card);
  });

  contador.textContent = `${sorteados.size} / ${PESSOAS.length}`;
}

function destacar(index) {
  const pessoa = PESSOAS[index];
  destaqueFoto.src = pessoa.foto;
  destaqueFoto.alt = pessoa.nome;
  destaqueNome.textContent = pessoa.nome;
}

function limparDestaque() {
  destaqueFoto.removeAttribute("src");
  destaqueFoto.removeAttribute("alt");
  destaqueNome.textContent = "Pronto para sortear";
}

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fmt(num) {
  return String(num).padStart(2, "0");
}

async function atualizarContagem() {
  try {
    const r = await api("estado");
    statusBingo.textContent = `${r.cartelas} cartela${r.cartelas === 1 ? "" : "s"} gerada${r.cartelas === 1 ? "" : "s"}`;
  } catch (e) {}
}

async function sortear() {
  if (sorteando || sorteados.size === PESSOAS.length) return;

  sorteando = true;
  btnSortear.disabled = true;

  try {
    // O servidor decide o sorteado (e já grava); aqui só fazemos a animação.
    const r = await api("sortear", "POST");
    if (r.status === 409) {
      aplicarSorteados(r.sorteados || []);
      return;
    }
    const escolhido = r.escolhido;
    const lista = PESSOAS.map((_, i) => i).filter(i => !sorteados.has(i));
    const ciclos = Math.min(16, Math.max(8, lista.length));

    for (let i = 0; i < ciclos; i++) {
      destacar(lista[Math.floor(Math.random() * lista.length)]);
      await esperar(70 + i * 10);
    }

    destacar(escolhido);
    aplicarSorteados(r.sorteados);
    atualizarContagem();
  } catch (e) {
    if (e.message !== "não autorizado") alert("Não foi possível sortear: " + e.message);
  } finally {
    sorteando = false;
    btnSortear.disabled = sorteados.size === PESSOAS.length;
  }
}

async function resetar() {
  if (sorteando) return;
  if (sorteados.size > 0 && !confirm("Resetar o sorteio? As cartelas dos jogadores continuam valendo.")) return;

  try {
    await api("resetar", "POST");
    aplicarFase("linha");
    aplicarVencedores([]);
    limparDestaque();
    aplicarSorteados([]);
    receberPedidos([]);
    atualizarContagem();
  } catch (e) {
    if (e.message !== "não autorizado") alert("Não foi possível resetar: " + e.message);
  }
}

async function carregarEstado() {
  const r = await api("estado");
  aplicarSorteados(r.sorteados);
  aplicarFase(r.fase);
  if (r.sorteados.length) destacar(r.sorteados[r.sorteados.length - 1]);
  atualizarContagem();
}

btnSortear.addEventListener("click", sortear);
btnResetar.addEventListener("click", resetar);

btnFullscreen.addEventListener("click", async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch (erro) {
    console.warn("Não foi possível alternar para tela cheia.", erro);
  }
});

/* ---------------- Login ---------------- */
const modalLogin = document.getElementById("modalLogin");
const formLogin = document.getElementById("formLogin");
const inputSenha = document.getElementById("inputSenha");
const erroLogin = document.getElementById("erroLogin");

function mostrarLogin(msg) {
  erroLogin.textContent = msg || "";
  modalLogin.hidden = false;
  inputSenha.value = "";
  inputSenha.focus();
}

formLogin.addEventListener("submit", async e => {
  e.preventDefault();
  senha = inputSenha.value;
  try {
    await carregarEstado();
    sessionStorage.setItem("bingo_senha", senha);
    modalLogin.hidden = true;
  } catch (err) {
    if (err.message !== "não autorizado") erroLogin.textContent = err.message;
  }
});

/* ---------------- QR Code ---------------- */
const modalQr = document.getElementById("modalQr");
const qrImagem = document.getElementById("qrImagem");
const qrLink = document.getElementById("qrLink");

function abrirQr() {
  const url = location.origin + "/";
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  qrImagem.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
  qrLink.textContent = url.replace(/^https?:\/\//, "");
  modalQr.hidden = false;
}

document.getElementById("btnQr").addEventListener("click", abrirQr);
document.getElementById("btnFecharQr").addEventListener("click", () => (modalQr.hidden = true));
modalQr.addEventListener("mousedown", e => { if (e.target === modalQr) modalQr.hidden = true; });

/* ---------------- Desempate de cartelas ---------------- */
const modal = document.getElementById("modalDesempate");
const btnDesempate = document.getElementById("btnDesempate");
const btnFecharDesempate = document.getElementById("btnFecharDesempate");
const inputCartela = document.getElementById("inputCartela");
const btnAddCartela = document.getElementById("btnAddCartela");
const erroCartela = document.getElementById("erroCartela");
const chips = document.getElementById("chips");
const btnSortearVencedora = document.getElementById("btnSortearVencedora");
const btnLimparCartelas = document.getElementById("btnLimparCartelas");
const btnZerarCartelas = document.getElementById("btnZerarCartelas");
const resultadoBox = document.getElementById("resultadoBox");
const resultadoNumero = document.getElementById("resultadoNumero");
const resultadoRotulo = document.getElementById("resultadoRotulo");
const historicoWrap = document.getElementById("historicoWrap");
const historico = document.getElementById("historico");

let cartelas = [];
let vencedora = null;
let sorteandoCartela = false;

function algumModalAberto() {
  return [...document.querySelectorAll(".modal")].some(m => !m.hidden);
}

function modalidadeAtual() {
  return document.querySelector('input[name="modalidade"]:checked').value;
}

function aleatorio(n) {
  const buf = new Uint32Array(1);
  const limite = Math.floor(0x100000000 / n) * n;
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limite);
  return buf[0] % n;
}

function renderChips() {
  chips.innerHTML = "";
  cartelas.forEach(num => {
    const chip = document.createElement("span");
    chip.className = "chip" + (num === vencedora ? " vencedora" : "");
    chip.append(fmt(num));
    const x = document.createElement("button");
    x.textContent = "✕";
    x.title = "Remover";
    x.disabled = sorteandoCartela;
    x.addEventListener("click", () => {
      cartelas = cartelas.filter(n => n !== num);
      vencedora = null;
      renderChips();
    });
    chip.appendChild(x);
    chips.appendChild(chip);
  });
  btnSortearVencedora.disabled = sorteandoCartela || cartelas.length < 2;
}

function adicionarCartelas() {
  if (sorteandoCartela) return;
  const partes = inputCartela.value.split(/[^0-9]+/).filter(Boolean);
  erroCartela.textContent = "";

  if (partes.length === 0) {
    if (inputCartela.value.trim()) erroCartela.textContent = "Digite apenas números.";
    return;
  }

  const repetidas = [];
  partes.forEach(p => {
    const num = parseInt(p, 10);
    if (num < 1) return;
    if (cartelas.includes(num)) repetidas.push(num);
    else cartelas.push(num);
  });

  if (repetidas.length) erroCartela.textContent = `Já na lista: ${[...new Set(repetidas)].join(", ")}`;

  cartelas.sort((a, b) => a - b);
  vencedora = null;
  inputCartela.value = "";
  renderChips();
  inputCartela.focus();
}

async function sortearVencedora() {
  if (sorteandoCartela || cartelas.length < 2) return;

  sorteandoCartela = true;
  vencedora = null;
  resultadoBox.classList.remove("final");
  resultadoRotulo.textContent = "Sorteando...";
  renderChips();

  const participantes = [...cartelas];
  const escolhida = participantes[aleatorio(participantes.length)];

  for (let i = 0; i < 22; i++) {
    resultadoNumero.textContent = fmt(participantes[aleatorio(participantes.length)]);
    await esperar(60 + i * i * 0.6 + i * 8);
  }

  resultadoNumero.textContent = fmt(escolhida);
  resultadoRotulo.textContent = "Cartela vencedora";
  resultadoBox.classList.add("final");

  vencedora = escolhida;
  sorteandoCartela = false;

  const li = document.createElement("li");
  const b = document.createElement("b");
  b.textContent = `Cartela #${fmt(escolhida)}`;
  const span = document.createElement("span");
  span.textContent = `${modalidadeAtual()} · entre ${participantes.length}: ${participantes.join(", ")}`;
  li.append(b, span);
  historico.prepend(li);
  historicoWrap.hidden = false;

  renderChips();
}

function limparCartelas() {
  if (sorteandoCartela) return;
  cartelas = [];
  vencedora = null;
  erroCartela.textContent = "";
  resultadoNumero.textContent = "?";
  resultadoRotulo.textContent = "Cartela vencedora";
  resultadoBox.classList.remove("final");
  renderChips();
  inputCartela.focus();
}

async function zerarPartida() {
  if (sorteando || sorteandoCartela) return;
  if (!confirm("NOVA PARTIDA: isso apaga TODAS as cartelas geradas e o sorteio. Os jogadores terão que gerar cartelas novas. Continuar?")) return;
  try {
    await api("zerar", "POST");
    aplicarFase("linha");
    aplicarVencedores([]);
    limparDestaque();
    aplicarSorteados([]);
    receberPedidos([]);
    limparCartelas();
    historico.innerHTML = "";
    historicoWrap.hidden = true;
    atualizarContagem();
  } catch (e) {
    if (e.message !== "não autorizado") alert("Não foi possível zerar: " + e.message);
  }
}

function abrirDesempate() {
  modal.hidden = false;
  inputCartela.focus();
}

function fecharDesempate() {
  if (sorteandoCartela) return;
  modal.hidden = true;
}

btnDesempate.addEventListener("click", abrirDesempate);
btnFecharDesempate.addEventListener("click", fecharDesempate);
modal.addEventListener("mousedown", e => { if (e.target === modal) fecharDesempate(); });
btnAddCartela.addEventListener("click", adicionarCartelas);
inputCartela.addEventListener("keydown", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    adicionarCartelas();
  }
});
btnSortearVencedora.addEventListener("click", sortearVencedora);
btnLimparCartelas.addEventListener("click", limparCartelas);
btnZerarCartelas.addEventListener("click", zerarPartida);

/* ---------------- Pedidos de BINGO (jogadores apertaram o botão) ---------------- */
const painelBingos = document.getElementById("bingos");
const listaBingos = document.getElementById("bingosLista");
const alertaBingo = document.getElementById("alertaBingo");
const btnBingosDesempate = document.getElementById("btnBingosDesempate");
let fase = "linha";
let pedidos = [];
let conhecidos = new Set(); // pedidos que já geraram aviso
let abertos = new Set(); // cartelas com a grade aberta
let timerAlerta = null;

function bip() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1100, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.17);
    });
  } catch (e) {}
}

function alertar(novos) {
  const nums = novos.map(p => "#" + fmt(p.n)).join(", ");
  alertaBingo.textContent = `🎉 BINGO! Cartela${novos.length > 1 ? "s" : ""} ${nums}`;
  alertaBingo.hidden = false;
  clearTimeout(timerAlerta);
  timerAlerta = setTimeout(() => (alertaBingo.hidden = true), 8000);
  bip();
}

function statusPedido(p) {
  if (fase === "completa") {
    return p.completa ? { ok: true, texto: "Confere: cartela completa" } : { ok: false, texto: "Cartela ainda não está completa" };
  }
  return p.linha ? { ok: true, texto: "Confere: linha" + (p.completa ? " (e cartela completa)" : "") } : { ok: false, texto: "Ainda não tem linha" };
}

function aplicarFase(f) {
  if (!f) return;
  fase = f;
  document.getElementById("btnFase").textContent = f === "completa" ? "Valendo: CARTELA COMPLETA ⇄" : "Valendo: LINHA ⇄";
}

function aplicarVencedores(lista) {
  const box = document.getElementById("vencedoresBox");
  const linhas = (lista || []).filter(v => v.fase === "linha").map(v => "#" + fmt(v.n));
  const completas = (lista || []).filter(v => v.fase === "completa").map(v => "#" + fmt(v.n));
  box.hidden = !(lista && lista.length);
  box.textContent = "";
  if (linhas.length) box.append("🏆 Linha: " + linhas.join(", "));
  if (linhas.length && completas.length) box.append(document.createElement("br"));
  if (completas.length) box.append("🏆 Cartela completa: " + completas.join(", "));
}

document.getElementById("btnFase").addEventListener("click", async () => {
  try {
    const r = await api("fase", "POST", { fase: fase === "linha" ? "completa" : "linha" });
    aplicarFase(r.fase);
    receberPedidos(r.pedidos);
  } catch (e) {}
});

function miniGrade(p) {
  const g = document.createElement("div");
  g.className = "mini-grade";
  p.cartela.forEach(idx => {
    const c = document.createElement("div");
    c.className = "mini-casa";
    if (idx === -1) {
      c.classList.add("livre");
      c.textContent = "★";
    } else {
      const img = document.createElement("img");
      img.src = PESSOAS[idx].foto;
      img.alt = PESSOAS[idx].nome;
      img.title = PESSOAS[idx].nome;
      c.appendChild(img);
      if (sorteados.has(idx)) c.classList.add("sorteada");
    }
    g.appendChild(c);
  });
  return g;
}

function renderBingos() {
  painelBingos.hidden = pedidos.length === 0;
  document.getElementById("bingosQtd").textContent = pedidos.length ? `(${pedidos.length})` : "";
  listaBingos.innerHTML = "";
  const validos = pedidos.filter(p => statusPedido(p).ok);
  btnBingosDesempate.hidden = validos.length < 2;

  pedidos.forEach(p => {
    const st = statusPedido(p);
    const item = document.createElement("div");
    item.className = "bingo-item" + (st.ok ? " ok" : " nao");

    const linha = document.createElement("div");
    linha.className = "bingo-linha";
    const num = document.createElement("div");
    num.className = "bingo-num";
    num.textContent = "#" + fmt(p.n);
    const info = document.createElement("div");
    info.className = "bingo-info";
    const hora = new Date(p.t).toLocaleTimeString("pt-BR");
    info.innerHTML = "";
    const b = document.createElement("b");
    b.textContent = (st.ok ? "✔ " : "✖ ") + st.texto;
    const small = document.createElement("span");
    small.textContent = "pediu às " + hora;
    info.append(b, small);

    const ver = document.createElement("button");
    ver.className = "btn-mini";
    ver.textContent = abertos.has(p.n) ? "Fechar" : "Ver cartela";
    ver.addEventListener("click", () => {
      if (abertos.has(p.n)) abertos.delete(p.n);
      else abertos.add(p.n);
      renderBingos();
    });
    const dispensar = document.createElement("button");
    dispensar.className = "btn-mini";
    dispensar.textContent = "✖ Recusar";
    dispensar.title = "Não aceitar: o jogador é avisado e o jogo continua";
    dispensar.addEventListener("click", async () => {
      try {
        const r = await api("recusar", "POST", { n: p.n });
        abertos.delete(p.n);
        receberPedidos(r.pedidos);
      } catch (e) {}
    });
    const aceitar = document.createElement("button");
    aceitar.className = "btn-mini btn-aceitar";
    aceitar.textContent = fase === "linha" ? "✔ Aceitar (segue p/ cartela completa)" : "✔ Aceitar (fim do jogo)";
    aceitar.disabled = !st.ok;
    aceitar.addEventListener("click", async () => {
      if (!confirm(`Aceitar o BINGO da cartela #${fmt(p.n)}?` + (fase === "linha" ? " O jogo segue valendo CARTELA COMPLETA." : ""))) return;
      try {
        const r = await api("aceitar", "POST", { n: p.n });
        abertos.clear();
        aplicarFase(r.fase);
        aplicarVencedores(r.vencedores);
        receberPedidos(r.pedidos);
      } catch (e) {}
    });
    linha.append(num, info, ver, dispensar, aceitar);
    item.appendChild(linha);
    if (abertos.has(p.n)) item.appendChild(miniGrade(p));
    listaBingos.appendChild(item);
  });
}

function receberPedidos(lista) {
  pedidos = lista || [];
  const novos = pedidos.filter(p => !conhecidos.has(p.n));
  conhecidos = new Set(pedidos.map(p => p.n)); // se dispensado e pedir de novo, avisa de novo
  renderBingos();
  if (novos.length) alertar(novos);
}

async function checarBingos() {
  if (!senha) return;
  try {
    const r = await api("bingos");
    aplicarFase(r.fase);
    aplicarVencedores(r.vencedores);
    receberPedidos(r.pedidos);
  } catch (e) {}
}

/* ---- Conferir cartela pelo número ---- */
const modalConferir = document.getElementById("modalConferir");
const inputConferir = document.getElementById("inputConferir");
const resultadoConferir = document.getElementById("resultadoConferir");
const erroConferir = document.getElementById("erroConferir");

function abrirConferir() {
  modalConferir.hidden = false;
  inputConferir.select();
  inputConferir.focus();
}

async function conferirCartela() {
  const n = parseInt(inputConferir.value, 10);
  erroConferir.textContent = "";
  resultadoConferir.innerHTML = "";
  if (!(n > 0)) return (erroConferir.textContent = "Digite o número da cartela.");
  try {
    const r = await api("cartela&n=" + n);
    const st = statusPedido(r);
    const titulo = document.createElement("div");
    titulo.className = "bingo-item " + (st.ok ? "ok" : "nao");
    titulo.innerHTML = "";
    const b = document.createElement("b");
    b.textContent = `Cartela #${fmt(n)}: ${st.ok ? "✔" : "✖"} ${st.texto}`;
    titulo.appendChild(b);
    titulo.appendChild(miniGrade(r));
    resultadoConferir.appendChild(titulo);
  } catch (e) {
    if (e.message !== "não autorizado") erroConferir.textContent = e.message;
  }
}

document.getElementById("btnConferir").addEventListener("click", abrirConferir);
document.getElementById("btnBuscarCartela").addEventListener("click", conferirCartela);
document.getElementById("btnFecharConferir").addEventListener("click", () => (modalConferir.hidden = true));
modalConferir.addEventListener("mousedown", e => { if (e.target === modalConferir) modalConferir.hidden = true; });
inputConferir.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); conferirCartela(); } });

btnBingosDesempate.addEventListener("click", () => {
  const validos = pedidos.filter(p => statusPedido(p).ok);
  cartelas = [...new Set([...cartelas, ...validos.map(p => p.n)])].sort((a, b) => a - b);
  vencedora = null;
  document.querySelector(`input[name="modalidade"][value="${fase === "completa" ? "Cartela completa" : "Linha"}"]`).checked = true;
  renderChips();
  abrirDesempate();
});
document.getElementById("btnBingosLimpar").addEventListener("click", async () => {
  if (!confirm("Limpar todos os pedidos de BINGO da lista?")) return;
  try {
    const r = await api("limparBingos", "POST");
    abertos.clear();
    receberPedidos(r.pedidos);
  } catch (e) {}
});
setInterval(checarBingos, 3000);

/* ---------------- Atalhos ---------------- */
// Espaço = sortear · R = resetar · D = desempate · Q = QR Code · C = conferir cartela · Esc = fecha janelas
document.addEventListener("keydown", event => {
  if (algumModalAberto()) {
    if (event.key === "Escape") {
      fecharDesempate();
      modalQr.hidden = true;
      modalConferir.hidden = true;
    }
    return;
  }

  if (event.repeat) return;
  const tecla = event.key.toLowerCase();

  if (event.code === "Space") {
    event.preventDefault();
    sortear();
  } else if (tecla === "r") {
    resetar();
  } else if (tecla === "d") {
    event.preventDefault();
    abrirDesempate();
  } else if (tecla === "q") {
    abrirQr();
  } else if (tecla === "c") {
    event.preventDefault();
    abrirConferir();
  }
});

/* ---------------- Início ---------------- */
renderGrid();
renderChips();
if (senha) {
  carregarEstado().catch(() => mostrarLogin(""));
} else {
  mostrarLogin("");
}
