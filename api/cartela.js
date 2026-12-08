// POST /api/cartela        -> gera uma cartela nova com o próximo número
// GET  /api/cartela?n=12   -> devolve a cartela já existente de número 12
const { store, K_CONTADOR, kCartela, MAX_CARTELAS, gerarCartela, lerPartida, responder } = require("./_lib");

module.exports = async (req, res) => {
  try {
    if (req.method === "POST") {
      const numero = await store.incr(K_CONTADOR); // atômico: nunca repete número
      if (numero > MAX_CARTELAS) {
        return responder(res, 409, { erro: "Limite de cartelas atingido. Fale com a organização." });
      }
      const cartela = gerarCartela();
      await store.set(kCartela(numero), cartela);
      return responder(res, 201, { numero, cartela, partida: await lerPartida() });
    }

    if (req.method === "GET") {
      const params = new URL(req.url, "http://x").searchParams;
      const numero = parseInt(params.get("n"), 10);
      const partida = await lerPartida();
      // Se o aparelho informa a partida e ela não é a atual, a cartela é de uma partida antiga.
      if (params.get("p") !== null && params.get("p") !== partida) {
        return responder(res, 404, { erro: "Cartela de uma partida anterior." });
      }
      if (!Number.isInteger(numero) || numero < 1) {
        return responder(res, 400, { erro: "Número de cartela inválido." });
      }
      const cartela = await store.get(kCartela(numero));
      if (!cartela) return responder(res, 404, { erro: "Cartela não encontrada." });
      return responder(res, 200, { numero, cartela, partida });
    }

    res.setHeader("Allow", "GET, POST");
    return responder(res, 405, { erro: "Método não permitido." });
  } catch (e) {
    console.error(e);
    return responder(res, 500, { erro: "Erro no servidor." });
  }
};
