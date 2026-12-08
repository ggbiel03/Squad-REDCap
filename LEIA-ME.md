# DADOS Bingo Online!

Os participantes escaneiam um QR Code, tocam em **Gerar minha cartela** e recebem uma cartela aleatória com **número próprio** (#01, #02…). Cada jogador **marca a própria cartela tocando nas fotos** (nada é marcado sozinho) e acompanha quem foi sorteado pelo "Último sorteado" e pela lista.

- **Marcação fixa**: só dá para marcar quem **já foi sorteado**, e depois de marcado **não desmarca** (nada de tirar sem querer).
- **Botão BINGO**: só libera quando as marcações formam o que vale **agora**: primeiro uma **linha** (horizontal, vertical ou diagonal; a casa livre conta) e, depois que você **aceitar** o bingo de linha no painel, a **cartela completa**. O servidor confere de novo. O botão "Valendo: …" no painel troca a fase manualmente; Resetar volta para linha. O jogador aperta **BINGO!** (com confirmação). O painel mostra **✔ Aceitar** (segue para cartela completa) e **✖ Recusar** (o jogo continua); o jogador recebe a resposta na tela e todos veem quando um bingo é aceito. Extras do painel: **🔍 Conferir cartela** (tecla **C**, qualquer nº) e lista de bingos aceitos. No painel do sorteador aparece, com alerta na tela e som, **"BINGO! Cartela #07"**, já **conferida** pelo servidor (✔ linha / ✔ cartela completa / ✖ ainda não confere), com opção de **ver a cartela** e **Dispensar**.
- Quando mais de uma cartela dá bingo junto, o botão **🏆 Desempate** do aviso já leva os números para o sorteio da vencedora.

| Endereço | Quem usa | O que é |
|---|---|---|
| `seusite.vercel.app/` | Jogadores | Gera e mostra a cartela |
| `seusite.vercel.app/host` | Você | Painel do sorteador (pede senha) |

## Publicar na Vercel (grátis, ~15 minutos)

1. **GitHub**: crie uma conta em github.com, clique em **New repository** (nome: `bingo`) e, na página do repositório, em **uploading an existing file**. Arraste TODO o conteúdo desta pasta (as pastas `api` e `public`, `package.json`, `vercel.json`…). Confirme em **Commit changes**.
2. **Vercel**: crie conta em vercel.com (entre com o GitHub). Clique em **Add New → Project**, escolha o repositório `bingo` e **Deploy** (não mude nada: Framework "Other").
3. **Banco de dados** (guarda cartelas e sorteios): no projeto, abra a aba **Storage → Create Database → Upstash (Redis)**, plano **Free**, e conecte ao projeto. A Vercel cria as variáveis de ambiente sozinha.
4. **Senha do painel**: **Settings → Environment Variables** → adicione `HOST_PASSWORD` com a senha que você quiser (marque Production, Preview e Development).
5. **Redeploy**: aba **Deployments →** `⋯` no último deploy **→ Redeploy**. (Necessário para as variáveis valerem.)
6. Abra `seusite.vercel.app/host`, entre com a senha e clique em **📱 QR Code** (atalho **Q**) para projetar na tela.

> Sem o passo 3 o site "funciona", mas guarda tudo só na memória e pode perder cartelas. Não pule.

## No dia do evento

- **Espaço** sorteia · **R** reseta o sorteio · **D** abre o desempate · **Q** abre o QR Code · **Esc** fecha janelas.
- **SORTEAR**: o sorteio é gravado no servidor e aparece para os jogadores em poucos segundos (os celulares consultam a cada 4 s). O painel mostra só quantas cartelas foram geradas; **não revela** quem já fez linha ou cartela completa.
- **🏆 Desempate**: escolha *Linha* ou *Cartela completa*, digite os números das cartelas que gritaram bingo juntas e clique **SORTEAR VENCEDORA**.
- **Resetar**: zera só o sorteio e os pedidos de BINGO. As cartelas dos jogadores continuam valendo, mas as **marcações de todos são limpas** (em poucos segundos). Útil para jogar linha e depois cartela completa na sequência.
- **Nova partida** (dentro do Desempate): apaga TODAS as cartelas e o sorteio e começa a numeração de novo. **Não precisa de QR Code novo**: o link é o mesmo. Quem estiver com a cartela antiga recebe, em poucos segundos, o aviso "Uma nova partida começou" e gera uma nova.
- Jogador fechou o navegador? A cartela e as marcações voltam sozinhas. Trocou de celular? Em **Já tenho uma cartela**, digita o número (as marcações precisam ser refeitas tocando de novo nas pessoas já sorteadas).

## Ajustes

- **Participantes**: edite `public/pessoas.js` e ponha a foto em `public/fotos/`. A cartela tem 24 pessoas + a Nazaré no centro; precisa haver pelo menos 24 pessoas.
- **Limite de cartelas**: padrão 150 (folga para até 100 pessoas). Para mudar, crie a variável `MAX_CARTELAS`.
- **Testar no computador** (sem Vercel): instale o Node.js, rode `npm install` e `npm run dev`, abra http://localhost:3000 (painel em /host, senha `teste`). Aqui os dados ficam só em memória.

## Como funciona (resumo técnico)

- `public/` = páginas estáticas (jogador `index.html`, painel `host.html`).
- `api/` = funções serverless: `cartela.js` (gera/consulta cartelas), `estado.js` (sorteados, público), `host.js` (sortear, resetar, zerar, listar/dispensar pedidos de bingo; exige senha), `bingo.js` (o jogador avisa que fez BINGO).
- O servidor faz o sorteio (aleatório criptográfico). As marcações de cada jogador ficam só no celular dele; a conferência do BINGO é feita no servidor comparando a cartela com os sorteados.
- Cada partida tem um identificador; ao zerar, ele muda e as cartelas antigas deixam de valer (evita duas pessoas com a mesma cartela #).
