// POST /api/bingo {n, p} -> o jogador da cartela n gritou BINGO. Aparece no painel do sorteador.
// É idempotente: apertar duas vezes não cria dois pedidos (o painel guarda o primeiro horário).
const { store, K_BINGOS, kCartela, lerPartida, responder } = require("./_lib");

module.exports = async (req, res) => {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return responder(res, 405, { erro: "Método não permitido." });
    }
    const corpo = req.body || {};
    const numero = parseInt(corpo.n, 10);
    if (!Number.isInteger(numero) || numero < 1) return responder(res, 400, { erro: "Número de cartela inválido." });

    const partida = await lerPartida();
    if (String(corpo.p) !== partida) {
      return responder(res, 409, { erro: "Essa cartela é de uma partida anterior." });
    }
    if (!(await store.get(kCartela(numero)))) return responder(res, 404, { erro: "Cartela não encontrada." });

    const novo = await store.hsetnx(K_BINGOS, numero, Date.now());
    return responder(res, 200, { ok: true, jaEnviado: !novo });
  } catch (e) {
    console.error(e);
    return responder(res, 500, { erro: "Erro no servidor." });
  }
};
