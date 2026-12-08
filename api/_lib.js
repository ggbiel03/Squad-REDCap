// Código compartilhado pelas funções da API.
// Arquivos que começam com "_" não viram rotas na Vercel.
const crypto = require("crypto");
const PESSOAS = require("../public/pessoas.js");

const TOTAL = PESSOAS.length;
const MAX_CARTELAS = parseInt(process.env.MAX_CARTELAS || "150", 10);
const CENTRO = 12; // posição da casa livre numa grade 5x5

/* ---------- Armazenamento: Upstash Redis (produção) ou memória (teste local) ---------- */
const URL_REDIS = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN_REDIS = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

let store;
if (URL_REDIS && TOKEN_REDIS) {
  const { Redis } = require("@upstash/redis");
  const redis = new Redis({ url: URL_REDIS, token: TOKEN_REDIS });
  store = {
    tipo: "redis",
    get: k => redis.get(k),
    set: (k, v) => redis.set(k, v),
    del: (...ks) => (ks.length ? redis.del(...ks) : 0),
    incr: k => redis.incr(k),
    mget: (...ks) => (ks.length ? redis.mget(...ks) : []),
    // Hash (pedidos de bingo): cada campo é gravado de forma atômica, então dois
    // jogadores gritando BINGO ao mesmo tempo nunca se sobrescrevem.
    hsetnx: (k, f, v) => redis.hsetnx(k, String(f), v),
    hgetall: async k => (await redis.hgetall(k)) || {},
    hdel: (k, ...fs) => (fs.length ? redis.hdel(k, ...fs.map(String)) : 0)
  };
} else {
  // Só para desenvolvimento: some quando o servidor reinicia (e não é compartilhado entre instâncias).
  const mem = (global.__bingoMem = global.__bingoMem || new Map());
  store = {
    tipo: "memoria",
    get: async k => (mem.has(k) ? JSON.parse(mem.get(k)) : null),
    set: async (k, v) => { mem.set(k, JSON.stringify(v)); },
    del: async (...ks) => { ks.forEach(k => mem.delete(k)); },
    incr: async k => {
      const n = (mem.has(k) ? JSON.parse(mem.get(k)) : 0) + 1;
      mem.set(k, JSON.stringify(n));
      return n;
    },
    mget: async (...ks) => ks.map(k => (mem.has(k) ? JSON.parse(mem.get(k)) : null)),
    hsetnx: async (k, f, v) => {
      const h = mem.has(k) ? JSON.parse(mem.get(k)) : {};
      if (String(f) in h) return 0;
      h[String(f)] = v;
      mem.set(k, JSON.stringify(h));
      return 1;
    },
    hgetall: async k => (mem.has(k) ? JSON.parse(mem.get(k)) : {}),
    hdel: async (k, ...fs) => {
      const h = mem.has(k) ? JSON.parse(mem.get(k)) : {};
      fs.forEach(f => delete h[String(f)]);
      mem.set(k, JSON.stringify(h));
    }
  };
}

const K_SORTEADOS = "bingo:sorteados";
const K_CONTADOR = "bingo:contador";
const K_PARTIDA = "bingo:partida"; // muda a cada "nova partida": invalida cartelas antigas
const K_RODADA = "bingo:rodada"; // muda a cada "resetar": os jogadores limpam as marcações
const K_FASE = "bingo:fase"; // "linha" (padrão) ou "completa": o que vale como BINGO agora
const K_DECISOES = "bingo:decisoes"; // últimas decisões do sorteador (aceito/recusado), para avisar os jogadores
const K_VENCEDORES = "bingo:vencedores"; // bingos aceitos (histórico do painel)
const K_BINGOS = "bingo:pedidos"; // hash: nº da cartela -> hora em que pediu BINGO
const kCartela = n => `bingo:cartela:${n}`;

async function lerSorteados() {
  return (await store.get(K_SORTEADOS)) || [];
}

async function lerPartida() {
  return String((await store.get(K_PARTIDA)) || "0");
}

// Uma única leitura ao banco (mget) devolve tudo que o jogador precisa.
async function lerEstado() {
  const [sorteados, partida, rodada, fase, decisoes] = await store.mget(K_SORTEADOS, K_PARTIDA, K_RODADA, K_FASE, K_DECISOES);
  return {
    sorteados: sorteados || [], partida: String(partida || "0"), rodada: String(rodada || "0"),
    fase: fase === "completa" ? "completa" : "linha", decisoes: decisoes || []
  };
}

/* Confere uma cartela contra os sorteados (a verdade está no servidor, não no celular).
   Linha = qualquer linha, coluna ou diagonal completa. A casa livre (-1) conta como marcada. */
function verificar(cartela, sorteados) {
  const feito = new Set(sorteados);
  const ok = pos => cartela[pos] === -1 || feito.has(cartela[pos]);
  const linhas = [];
  for (let i = 0; i < 5; i++) {
    linhas.push([0, 1, 2, 3, 4].map(c => i * 5 + c)); // linha i
    linhas.push([0, 1, 2, 3, 4].map(r => r * 5 + i)); // coluna i
  }
  linhas.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]); // diagonais
  const linha = linhas.some(l => l.every(ok));
  const completa = cartela.every((_, pos) => ok(pos));
  return { linha, completa };
}

/* ---------- Cartelas ---------- */
function gerarCartela() {
  // Embaralha (Fisher-Yates com gerador criptográfico) e pega 24 pessoas.
  const idx = Array.from({ length: TOTAL }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const cartela = idx.slice(0, 24);
  cartela.splice(CENTRO, 0, -1); // -1 = casa livre
  return cartela;
}

/* ---------- Segurança do painel ---------- */
function hash(s) {
  return crypto.createHash("sha256").update(String(s)).digest();
}

function senhaValida(req) {
  const senha = process.env.HOST_PASSWORD;
  if (!senha) return false;
  const enviada = req.headers["x-host-password"] || "";
  return crypto.timingSafeEqual(hash(senha), hash(enviada));
}

function responder(res, status, corpo, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.end(JSON.stringify(corpo));
}

module.exports = {
  PESSOAS, TOTAL, MAX_CARTELAS, store,
  K_SORTEADOS, K_CONTADOR, K_PARTIDA, K_RODADA, K_FASE, K_DECISOES, K_VENCEDORES, K_BINGOS, kCartela,
  lerSorteados, lerPartida, lerEstado, verificar, gerarCartela, senhaValida, responder
};
