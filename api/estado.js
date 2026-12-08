// GET /api/estado -> sorteados (em ordem), partida e rodada. Público.
// O cache de 2s no CDN faz com que centenas de celulares gerem poucas leituras no banco.
const { lerEstado, TOTAL, responder } = require("./_lib");

module.exports = async (req, res) => {
  try {
    const e = await lerEstado();
    return responder(res, 200, { ...e, total: TOTAL }, "public, max-age=0, s-maxage=2");
  } catch (e) {
    console.error(e);
    return responder(res, 500, { erro: "Erro no servidor." });
  }
};
