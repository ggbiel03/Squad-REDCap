// Funções do painel do sorteador (todas exigem o cabeçalho x-host-password).
//   GET  /api/host?acao=estado   -> sorteados + total de cartelas (também serve de "login")
//   GET  /api/host?acao=bingos   -> pedidos de BINGO pendentes (já conferidos contra os sorteados)
//   POST /api/host {acao:"sortear" | "resetar" | "zerar" | "dispensar" (n) | "limparBingos"}
const crypto = require("crypto");
const {
  store, TOTAL, K_SORTEADOS, K_CONTADOR, K_PARTIDA, K_RODADA, K_FASE, K_DECISOES, K_VENCEDORES, K_BINGOS, kCartela,
  lerSorteados, verificar, senhaValida, responder
} = require("./_lib");

async function totalCartelas() {
  return (await store.get(K_CONTADOR)) || 0;
}

const novaRodada = () => store.set(K_RODADA, crypto.randomBytes(6).toString("hex"));

async function decidir(n, tipo, fase) {
  const decisoes = ((await store.get(K_DECISOES)) || []).slice(-5);
  decisoes.push({ id: Date.now(), n, tipo, fase });
  await store.set(K_DECISOES, decisoes);
}

const lerFase = async () => ((await store.get(K_FASE)) === "completa" ? "completa" : "linha");

// Pedidos pendentes, do mais antigo para o mais novo, cada um já conferido no servidor.
async function listarBingos() {
  const pedidos = await store.hgetall(K_BINGOS);
  const numeros = Object.keys(pedidos).map(Number).sort((a, b) => pedidos[a] - pedidos[b]);
  if (!numeros.length) return [];
  const [sorteados, cartelas] = await Promise.all([lerSorteados(), store.mget(...numeros.map(kCartela))]);
  return numeros.map((n, i) => {
    const cartela = cartelas[i] || [];
    return { n, t: pedidos[n], cartela, ...(cartela.length ? verificar(cartela, sorteados) : { linha: false, completa: false }) };
  });
}

module.exports = async (req, res) => {
  try {
    if (!process.env.HOST_PASSWORD) {
      return responder(res, 500, { erro: "Configure a variável HOST_PASSWORD na Vercel." });
    }
    if (!senhaValida(req)) return responder(res, 401, { erro: "Senha incorreta." });

    if (req.method === "GET") {
      const acao = new URL(req.url, "http://x").searchParams.get("acao");

      if (acao === "estado") {
        return responder(res, 200, { sorteados: await lerSorteados(), total: TOTAL, cartelas: await totalCartelas(), fase: await lerFase() });
      }

      if (acao === "bingos") {
        return responder(res, 200, { pedidos: await listarBingos(), fase: await lerFase(), vencedores: (await store.get(K_VENCEDORES)) || [] });
      }

      if (acao === "cartela") { // conferir qualquer cartela pelo número (ex.: alguém gritou "bingo, cartela 12")
        const n = parseInt(new URL(req.url, "http://x").searchParams.get("n"), 10);
        const cartela = Number.isInteger(n) ? await store.get(kCartela(n)) : null;
        if (!cartela) return responder(res, 404, { erro: "Cartela não encontrada." });
        return responder(res, 200, { n, cartela, ...verificar(cartela, await lerSorteados()) });
      }

      return responder(res, 400, { erro: "Ação inválida." });
    }

    if (req.method === "POST") {
      const acao = (req.body && req.body.acao) || "";

      if (acao === "sortear") {
        const sorteados = await lerSorteados();
        const usados = new Set(sorteados);
        const livres = Array.from({ length: TOTAL }, (_, i) => i).filter(i => !usados.has(i));
        if (!livres.length) return responder(res, 409, { erro: "Todos já foram sorteados.", sorteados });
        const escolhido = livres[crypto.randomInt(livres.length)];
        sorteados.push(escolhido);
        await store.set(K_SORTEADOS, sorteados);
        return responder(res, 200, { escolhido, sorteados });
      }

      if (acao === "resetar") { // zera só o sorteio; as cartelas continuam valendo
        await store.set(K_SORTEADOS, []);
        await novaRodada(); // jogadores limpam as marcações (agora elas são fixas)
        await store.set(K_FASE, "linha");
        await store.del(K_BINGOS, K_DECISOES, K_VENCEDORES);
        return responder(res, 200, { sorteados: [] });
      }

      if (acao === "zerar") { // nova partida: apaga sorteio E todas as cartelas
        const n = await totalCartelas();
        const chaves = Array.from({ length: n }, (_, i) => kCartela(i + 1));
        for (let i = 0; i < chaves.length; i += 100) await store.del(...chaves.slice(i, i + 100));
        await store.del(K_CONTADOR, K_SORTEADOS, K_BINGOS, K_FASE, K_DECISOES, K_VENCEDORES);
        await novaRodada();
        await store.set(K_PARTIDA, crypto.randomBytes(6).toString("hex")); // invalida as cartelas antigas
        return responder(res, 200, { sorteados: [], cartelas: 0 });
      }

      if (acao === "recusar") { // BINGO não aceito: o jogo continua na mesma fase
        const n = parseInt(req.body.n, 10);
        if (Number.isInteger(n)) {
          await store.hdel(K_BINGOS, n);
          await decidir(n, "recusado", await lerFase());
        }
        return responder(res, 200, { pedidos: await listarBingos(), fase: await lerFase() });
      }

      if (acao === "aceitar") { // BINGO aceito: linha -> segue para a cartela completa
        const n = parseInt(req.body.n, 10);
        const faseAtual = await lerFase();
        const fase = "completa";
        const vencedores = (await store.get(K_VENCEDORES)) || [];
        if (Number.isInteger(n)) {
          vencedores.push({ n, fase: faseAtual, t: Date.now() });
          await store.set(K_VENCEDORES, vencedores);
          await decidir(n, "aceito", faseAtual);
        }
        await store.set(K_FASE, fase);
        await store.del(K_BINGOS);
        return responder(res, 200, { pedidos: [], fase, vencedores });
      }

      if (acao === "fase") { // troca manual (corrigir engano)
        const fase = req.body.fase === "completa" ? "completa" : "linha";
        await store.set(K_FASE, fase);
        return responder(res, 200, { pedidos: await listarBingos(), fase });
      }

      if (acao === "limparBingos") {
        await store.del(K_BINGOS);
        return responder(res, 200, { pedidos: [] });
      }
      return responder(res, 400, { erro: "Ação inválida." });
    }

    res.setHeader("Allow", "GET, POST");
    return responder(res, 405, { erro: "Método não permitido." });
  } catch (e) {
    console.error(e);
    return responder(res, 500, { erro: "Erro no servidor." });
  }
};
