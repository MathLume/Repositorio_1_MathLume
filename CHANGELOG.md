# Versões do MathLume

Site: https://mathlume.vercel.app/HTML/tela-princ.html

## v1.5 — 30/11/2026 · tela inicial sem "Mini jogos disponíveis" (issue #97)

**Tela inicial** (`HTML/tela-princ.html` + `CSS/tela-princ.css`)
- Removida a seção **Mini jogos disponíveis**: o acesso ao jogo agora é pelo botão **Jogar** do cabeçalho.
- A primeira seção ("Aprenda, jogue, evolua.") ocupa a altura inteira da tela, com o texto e o carrossel centralizados.
- O botão **Começar Jornada →** (que levava à seção removida) agora funciona como o **Jogar**:
  com login abre o mini-game; sem login abre a janela de login e, depois de entrar, vai para o jogo.

## v1.4 — 30/11/2026 · prévia da loja e Lumes no banco (issue #96)

**Loja só para quem tem conta**
- Sem login, a loja vira uma **prévia**: dá para ver tudo, mas qualquer botão de compra
  (tema, bloco, explosão, booster ou pacote de Lumes) abre o aviso "Entre para comprar",
  com os botões **Entrar** e **Criar conta**.
- Esses botões abrem a janela de login/cadastro da tela inicial (`tela-princ.html?entrar=login|criar`)
  e, depois de entrar, levam a pessoa de volta para a loja (`&voltar=loja.html`).
- O bloqueio também vale no servidor: comprar sem login devolve 401.

**Saldo de Lumes no banco de dados**
- Nova coluna `usuarios.lumes` (criada sozinha ao ligar o servidor, sem apagar nada).
- **Contas novas começam com 250 Lumes** (antes eram 1000).
- Contas que já existiam recebem 1000 Lumes, o saldo inicial que tinham antes.
- Toda compra passa pelo servidor (`POST /api/loja/comprar`), que confere o preço em
  `Backend/precos-loja.js` e desconta o saldo. O preço enviado pelo navegador é ignorado.
- O saldo que ficava no `localStorage` do navegador deixa de ser usado.
- Itens comprados/equipados e boosters **continuam no navegador** (próxima tarefa).

**Painel do ADM**
- Nova coluna **Lumes** na lista de usuários, com campo de quantidade e botões **+** (adicionar)
  e **−** (retirar). O saldo nunca fica abaixo de 0.
- Rota `POST /api/admin/usuarios/:id/lumes` (só ADM).

**Compra de Lumes por PIX**
- Ao tentar comprar um pacote de Lumes, aparece a mensagem de que ainda não há plataforma
  de pagamento, com o PIX **62985566019**, o pacote escolhido e o botão **📋 Copiar PIX**.
  A pessoa manda o comprovante e um ADM libera os Lumes pelo painel.

**Arquivos alterados**
- Backend: `schema.sql`, `db.js`, `server.js`, `precos-loja.js` (novo)
- Frontend: `JS/mathlume-dados.js`, `JS/mathlume-api.js`, `HTML/loja.html`, `HTML/admin.html`,
  `HTML/tela-princ.html`, `HTML/personalizacao.html`, `CSS/loja.css`, `CSS/admin.css`
- Documentação: `CHANGELOG.md`, `MathLume/LEIA-ME.md`

**Ao publicar (merge)**
- Nada para rodar à mão: a coluna `lumes` é criada no Neon na primeira requisição depois do deploy.
- Depois do deploy, confira no Painel do ADM se a coluna Lumes aparece.

## v1.3 — 30/11/2026 · tela do mini-game fixa

**Problema:** em monitores maiores ou menores, a tela do mini-game rolava para cima e para baixo,
e era preciso rolar para achar o botão **Sair**. O jogo tinha altura mínima fixa (650px; 560px no Oceano),
e o menu tinha rolagem interna.

**Correção (vale para todos os temas: Espaço, Oceano, Halloween, Floresta e Cidade)**
- `CSS/minigamemat-tela-fixa.css` (novo, carregado depois do CSS do tema): a tela tem sempre a altura
  da janela e não rola mais; os espaços do painel ⚙ acompanham a altura da janela.
- `JS/tela-fixa.js` (novo): se o menu, a tela de resultado ou o painel ⚙ não couberem na janela,
  o conteúdo é reduzido na mesma proporção até caber, sem amassar nem cortar botões. Recalcula
  quando a janela muda de tamanho ou quando algo aparece (ex.: "Tem certeza que deseja sair?").
  Em janelas minúsculas (menos de 40% de escala) a rolagem volta só como plano B.
- `HTML/minigamemat.html`: inclui os dois arquivos.
- Testado nos 5 temas em 1920×1080, 2560×1440, 1366×768, 1280×600, 1024×500, 390×664 e 360×560:
  menu, confirmação de saída, partida, resultado e painel ⚙ — botão Sair sempre visível e clicável.

## v1.2 — 18/11/2026 · tela de Carreira

**Cabeçalho**
- Novo link **Carreira** na barra de cima (entre Ranking e Loja), com ícone próprio `assets/icones/icone-carreira.svg`.
- A barra se ajusta ao espaço: em telas médias, ou quando está cheia (saldo de Lumes / Admin),
  os links mostram só o ícone (o nome aparece ao passar o mouse); abaixo de 900px vira o menu ☰.
- No menu do usuário da tela inicial: "📊 Minha carreira".

**Tela de Carreira** (`HTML/TelaDeCarreira.html` + `CSS/TelaDeCarreira.css`)
- Design novo com o cabeçalho do site; arquivos renomeados para minúsculas (`.HTML`/`.CSS` não carregavam no Vercel).
- Mostra dados reais do banco: melhor pontuação, liga (Bronze → Diamante), posição no ranking,
  partidas, acertos, erros, tempo total e o histórico das últimas 50 partidas.
- Aba Ranking com o top 3, do 4º ao 10º e a sua posição; `TelaDeCarreira.html#ranking` abre direto nela.

**Backend**
- Rota `GET /api/me/carreira` (precisa de login).
- Tabela `pontuacoes` ganha `erros` e `duracao_seg` (criadas sozinhas ao ligar o servidor;
  partidas antigas mostram "—"). O mini-game passa a enviar os erros e a duração de cada partida.

## v1.1 — 18/11/2026 · organização e telas atualizadas

Novo commit por cima da v1.0. Nenhum commit anterior foi alterado: todo o histórico
(e a autoria de cada colaborador) continua no `git log`.

**Telas que agora aparecem no site**
- ⚙️ Engrenagem com o design novo (Arthur): ícones próprios, formas animadas e gráfico f(x)
  no topo do painel — `JS/cabecalho.js`, `CSS/cabecalho.css`, `JS/curvatura.js`, ícones `som`, `sobre`, `curvatura`.
- 🏙️ Mini-game com o tema Cidade vivo (André): prédios, lojas, carros e sons — `HTML/minigamemat.html` + `JS/cidade.js`.
  Corrige a v1.0, em que o tema Cidade aparecia sem cidade.
- 🛍️ Seção "Loja" da tela principal (Carlos), com itens, preços e saldo reais;
  CSS da seção criado em `CSS/tela-princ.css` (classes `lj-*`).

**Limpeza**
- Removida a cópia inteira `Repositorio_1_MathLume-main/` (o que era novo nela foi juntado em `MathLume/`).
- Removido o submódulo vazio `Repositorio_1_MathLume`.
- `minigamemat (1).html` virou o `minigamemat.html`; `tela-princ.html` da raiz foi para `MathLume/Frontend/HTML/`.
- Áudios mais leves (15 MB → 7 MB): músicas em 128 kbps e efeitos `.wav` convertidos para `.mp3`.

**Estrutura**
```
MathLume/
├── Backend/    servidor, banco (Neon) e scripts
└── Frontend/   HTML/  CSS/  JS/  assets/
api/index.js    função do Vercel (usa o Backend)
vercel.json     publica MathLume/Frontend
```

## v1.0 — 17/11/2026 · versão publicada

Commit `7c76d87` (PR #86). Para ver os arquivos dessa versão: `git checkout v1.0`.
