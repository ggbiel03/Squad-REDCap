// POST /api/bingo {n, p} -> o jogador da cartela n gritou BINGO. Aparece no painel do sorteador.
// É idempotente: apertar duas vezes não cria dois pedidos (o painel guarda o primeiro horário).
const { store, K_BINGOS, kCartela, lerEstado, verificar, responder } = require("./_lib");

module.exports = async (req, res) => {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return responder(res, 405, { erro: "Método não permitido." });
    }
    const corpo = req.body || {};
    const numero = parseInt(corpo.n, 10);
    if (!Number.isInteger(numero) || numero < 1) return responder(res, 400, { erro: "Número de cartela inválido." });

    const [estado, cartela] = await Promise.all([lerEstado(), store.get(kCartela(numero))]);
    if (String(corpo.p) !== estado.partida) {
      return responder(res, 409, { erro: "Essa cartela é de uma partida anterior." });
    }
    if (!cartela) return responder(res, 404, { erro: "Cartela não encontrada." });

    // Só vale se as casas MARCADAS pelo jogador (e que já foram sorteadas) formam uma linha
    // (fase "linha") ou a cartela completa (fase "completa").
    const sorteadas = new Set(estado.sorteados);
    const marcas = Array.isArray(corpo.m) ? corpo.m : [];
    const marcadas = marcas.map(Number).filter(p => Number.isInteger(p) && p >= 0 && p < 25)
      .map(p => cartela[p]).filter(idx => idx >= 0 && sorteadas.has(idx));
    const v = verificar(cartela, marcadas);
    if (!(estado.fase === "completa" ? v.completa : v.linha)) {
      return responder(res, 422, {
        erro: estado.fase === "completa"
          ? "Sua cartela ainda não está completa."
          : "Sua cartela ainda não tem uma linha completa (horizontal, vertical ou diagonal)."
      });
    }

    const novo = await store.hsetnx(K_BINGOS, numero, Date.now());
    return responder(res, 200, { ok: true, jaEnviado: !novo });
  } catch (e) {
    console.error(e);
    return responder(res, 500, { erro: "Erro no servidor." });
  }
};
