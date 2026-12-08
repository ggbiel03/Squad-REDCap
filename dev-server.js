// Servidor local para testar SEM Vercel:  npm run dev  ->  http://localhost:3000
// Usa o banco em memória (a menos que UPSTASH_REDIS_REST_URL/TOKEN estejam definidos).
// Senha do painel local: defina HOST_PASSWORD (padrão aqui: "teste").
process.env.HOST_PASSWORD = process.env.HOST_PASSWORD || "teste";
const http = require("http");
const fs = require("fs");
const path = require("path");

const PUBLIC = path.join(__dirname, "public");
const PORT = process.env.PORT || 3000;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".json": "application/json" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const nome = url.pathname.slice(5).replace(/[^a-z]/gi, "");
    const arquivo = path.join(__dirname, "api", nome + ".js");
    if (nome.startsWith("_") || !fs.existsSync(arquivo)) { res.statusCode = 404; return res.end("{}"); }
    let corpo = "";
    for await (const c of req) corpo += c;
    try { req.body = corpo ? JSON.parse(corpo) : {}; } catch { req.body = {}; }
    return require(arquivo)(req, res);
  }
  let p = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!path.extname(p)) p += ".html"; // equivale ao cleanUrls da Vercel
  const alvo = path.normalize(path.join(PUBLIC, p));
  if (!alvo.startsWith(PUBLIC) || !fs.existsSync(alvo)) { res.statusCode = 404; return res.end("Não encontrado"); }
  res.setHeader("Content-Type", TIPOS[path.extname(alvo)] || "application/octet-stream");
  fs.createReadStream(alvo).pipe(res);
}).listen(PORT, () => console.log(`Bingo rodando em http://localhost:${PORT}  (painel: /host, senha: ${process.env.HOST_PASSWORD})`));
