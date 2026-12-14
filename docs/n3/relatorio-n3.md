# N3 — Relatório: Módulo de Perfis, Permissões e Auditoria

## Identificação

- **Aluno:** Alexandre Gustavo de Assunção da Silva — **matrícula 6821**
- **GitHub:** alexandregustavo870-afterthekeyB
- **Disciplina:** Projeto Integrador II — professor Arthur Mariano Neto
- **Projeto:** MathLume (jogo/site de matemática)
- **Issue guarda-chuva:** #131
- **Branch da entrega:** `n3/alexandregustavo870-afterthekeyB` (PR em rascunho, sem mesclar)
- **Prazo:** 14/12/2026 às 14h
- **Variante A:** bloqueio temporário de login (5 falhas em 10 min bloqueiam a conta por 15 min)
- **EP/EP2:** EP = `usuarios`, EP2 = `pontuacoes` — **proposta registrada na
  issue #131, ainda aguardando confirmação do professor** no momento desta
  entrega. O desenvolvimento seguiu com a proposta para não travar o prazo;
  se o professor indicar outras entidades, o ajuste é localizado no CRUD.

## Objetivo

Planejar, implementar, testar e documentar, no backend atual do MathLume,
o módulo de perfis, permissões e trilha de auditoria, preservando o
comportamento existente do site e do jogo (cadastro, login, loja, ranking,
carreira e painel ADM continuam funcionando).

## Arquitetura (resumo da Parte A)

Frontend HTML/CSS/JS no Vercel; API Node sem framework
(`MathLume/Backend/server.js`, rotas num array); PostgreSQL no Neon acessado
só por `db.js` com SQL parametrizado; senhas com scrypt+sal; sessões com
SHA-256 do token e expiração de 30 dias. A N3 adiciona a lógica pura em
`MathLume/Backend/n3.js` (matriz de permissões, validação, sanitização da
auditoria, CSV e regra de bloqueio), tabelas/colunas novas via migrations
reversíveis e `schema.sql` idempotente. Diagrama completo, dívidas técnicas,
correções e riscos em `docs/n3/parte-a-diagnostico.md`.

## Modelagem (resumo da Parte B)

- `usuarios.papel` passa a aceitar `admin`, `usuario`, `visitante`.
- `usuarios.deleted_at` (exclusão lógica), `falhas_login`,
  `falhas_janela_inicio` e `bloqueado_ate` (Variante A).
- Tabelas `perfis`, `permissoes`, `perfil_permissoes` com seed da matriz
  (16 pares) e tabela `auditoria` (ator, ação, entidade, id, IP, UTC,
  antes/depois em JSONB sanitizado).
- Cinco índices novos para consulta de auditoria/pontuações e excluídos.
- Migrations `db/migrations/001_n3_up.sql` / `001_n3_down.sql`, seed em
  `db/seed_n3.sql`, DER, consultas, EXPLAIN e ROLLBACK em
  `docs/n3/parte-b-modelagem.md`.

## Implementação

### RF1 — Autenticação
Cadastro e login mantêm o hash forte existente (**scrypt + sal**, comparação
em tempo constante) e a sessão com expiração (token aleatório, só o SHA-256
no banco, 30 dias). Documentado em vez de reescrito: trocar o algoritmo sem
necessidade só criaria risco de quebrar contas existentes.

### RF2 — Perfis e permissões no servidor
Três perfis e matriz por ação em `n3.js`, verificada em toda rota protegida:
sem login **401**, logado sem permissão **403**. `admin` faz tudo;
`usuario` lê/edita a si mesmo, registra e lista as próprias pontuações;
`visitante` só lê o próprio cadastro. Não-admin não altera papel, nem o
próprio. As tabelas `perfis/permissoes/perfil_permissoes` espelham a matriz.

### RF3 — CRUD da EP `usuarios`
`GET/POST /api/usuarios` (admin), `GET/PATCH /api/usuarios/:id` (admin ou o
próprio), `DELETE /api/usuarios/:id` (admin, exclusão lógica, não exclui a
si mesmo) e `POST /api/usuarios/:id/restaurar` (admin). Validação no
servidor (usuário, e-mail, senha, papel), conflitos de unicidade viram 409.
Conta excluída logicamente não loga, perde as sessões na hora e sai de
ranking/listagens; a rota antiga do painel ADM
(`DELETE /api/admin/usuarios/:id`) foi mantida e agora também é exclusão
lógica, para não quebrar o Frontend.

### EP2 — `pontuacoes`
`GET /api/pontuacoes`: `usuario` só as próprias (o servidor força o dono),
`admin` todas ou filtradas por `?usuarioId=`, `visitante` recebe 403.
Registrar pontuação (`POST /api/pontuacoes`) também exige a permissão
`pontuacoes:criar`, então visitante não pontua. Ranking público inalterado.

### RF4 — Trilha de auditoria
Registra criação, alteração, exclusão, restauração, login, falha de login,
bloqueio, logout, ajuste de Lumes e zerar pontuações, com ator (id + nome),
ação, entidade, id da entidade, data/hora (UTC), IP e valores antes/depois
em JSON. Senha, hash, token e segredos são removidos por
`sanitizarAuditoria` antes de gravar e nunca são devolvidos pela API.

### RF5 — Consulta e exportação de auditoria
`GET /api/auditoria` só para admin, com filtros por período (`de`/`ate`),
ator (`ator`, id ou nome) e ação, paginação fixa de **20 itens**.
`GET /api/auditoria/exportar.csv` só para admin, mesmos filtros, CSV com
escape de separador/aspas/quebra de linha e neutralização de injeção de
fórmula. O script `MathLume/Backend/db/gerar_carga.js` gera 10 mil
registros fictícios e mede a consulta (com `--limpar` para remover a carga).

### Variante A — Bloqueio temporário de login
Falhas contadas por conta numa janela de 10 min (transação com
`SELECT ... FOR UPDATE`); na 5ª falha a conta bloqueia por 15 min; durante
o bloqueio, mesmo a senha certa é recusada com a **mesma mensagem genérica**
(`E-mail ou senha incorretos.`), que também é a resposta para conta
inexistente ou excluída. Desbloqueio automático ao fim dos 15 min; sucesso
antes do limite limpa o contador. Falha e bloqueio são auditados. O rate
limit por IP que já existia continua ativo em paralelo.

## Segurança e LGPD (resumo da Parte D)

Tabela STRIDE, três ataques simulados executados de verdade (escalada de
privilégio → 401/403; injeção SQL no login → 401 genérico; força bruta →
bloqueio com senha certa recusada), inventário de dados pessoais, auditoria
de segredos (nenhum segredo rastreado; só placeholder no `.env.example`) e
auditoria de dependências em `docs/n3/parte-d-seguranca-lgpd.md`.
`npm audit` não pôde ser concluído no ambiente de desenvolvimento
(registro bloqueou o endpoint), então nenhum resultado dele é declarado.

## Testes e cobertura (Parte E) — números reais desta execução

- **22 testes automatizados** com `node:test`
  (`MathLume/Backend/test/n3.test.js`), sem banco e sem rede:
  matriz de permissões, acesso ao próprio usuário, validação da EP,
  sanitização da auditoria, filtros/paginação, CSV e regra de bloqueio
  (janela, limite, desbloqueio, limpeza após sucesso). **22 passaram, 0 falharam.**
- **Cobertura do código novo** (`n3.js`, cobertura nativa do Node):
  **99,61% das linhas, 88,33% dos branches, 100% das funções**
  (única linha descoberta é um ramo defensivo de profundidade da sanitização).
  Comandos: `npm test` e `npm run test:coverage` em `MathLume/Backend`.
- **CI:** `.github/workflows/n3-ci.yml` roda sintaxe, testes e cobertura em
  push de branch `n3/**` e em PR para `main`, sem segredos.
- **Validação do SQL:** migrations, `schema.sql` (duas vezes, idempotência),
  seed, `down`/`up` e ROLLBACK executados num PostgreSQL embutido (PGlite)
  fora do repositório; `EXPLAIN` confirmou uso do índice de auditoria.
- **Validação de ponta a ponta:** servidor local ligado a esse PostgreSQL
  embutido, exercitando cadastro, login de admin/usuário/visitante,
  401/403 da matriz, CRUD com exclusão lógica e restauração, sessão de conta
  excluída invalidada, pontuações, injeção SQL, bloqueio na 5ª falha com
  senha certa recusada, consulta e CSV de auditoria e ranking público.
- **Desempenho da consulta de auditoria:** com 10 mil registros gerados pelo
  script de carga nesse PostgreSQL embutido local, a consulta paginada
  filtrada teve **mediana de 9,8 ms** (5 medições, página de 20) — abaixo
  dos 500 ms do critério. **Limitação honesta:** isso não é o Neon de
  produção; a medição contra o Neon depende de `DATABASE_URL` e deve ser
  repetida na demonstração com `node db/gerar_carga.js` numa branch de teste.

## Processo (resumo da Parte F)

Mais de 15 commits atômicos em Conventional Commits, um por entrega, na
ordem do trabalho (lista e três decisões técnicas em
`docs/n3/parte-f-processo.md`). Os commits ficaram concentrados no fim de
semana da entrega porque a formalização começou em 12/12 para entregar em
14/12 às 14h; o critério de distribuição em 4 dias foi perguntado ao
professor na issue #131 e as datas são as reais.

## Limitações reais

1. **EP/EP2 ainda não confirmadas pelo professor.** Entrega feita com a
   proposta `usuarios`/`pontuacoes` registrada; pode exigir ajuste.
2. **Medição de desempenho não feita no Neon de produção** (sem acesso à
   `DATABASE_URL` neste ambiente); o script está pronto e a medição local
   em PostgreSQL embutido ficou em 9,8 ms de mediana.
3. **`npm audit` sem resultado** neste ambiente (endpoint bloqueado pelo
   registro configurado); nenhuma afirmação sobre vulnerabilidades é feita.
4. **Auditoria é “melhor esforço” após a ação:** se gravar a auditoria
   falhar, o erro vai para o log e a ação já concluída não é desfeita.
   O ideal seria ação + auditoria na mesma transação em todas as rotas.
5. **Nome/e-mail de conta excluída logicamente continuam reservados**
   pelos índices únicos; reutilizar exigiria liberar ou restaurar a conta.
6. **Token de sessão no `localStorage`** (dívida pré-existente, Parte A):
   mitigado por hash no banco e expiração, mas cookie `HttpOnly` seria o
   passo seguinte e exige mudar Frontend e API juntos.
7. **Sem tela nova no Frontend:** o módulo é de backend; a demonstração é
   por API (curl/Postman) e pelo painel ADM existente. Criar telas de
   perfis/auditoria ficou fora do prazo.
8. **Recuperação de senha continua só para administradores** (não era a
   variante desta entrega) e itens/boosters seguem no `localStorage`.

## Declaração de uso de IA

Esta entrega foi produzida com **assistência de inteligência artificial**
(Beatriz/Muse), autorizada pelo aluno em 13/12/2026: a IA pesquisou o
repositório e as issues, propôs o plano, escreveu o código, os testes e a
documentação, e executou as validações descritas. O aluno definiu o módulo
e a variante, criou a issue guarda-chuva #131, informou nome/matrícula e é
responsável por revisar, publicar (branch/PR/tag), gravar o vídeo e defender
o trabalho na arguição. Nenhum resultado de teste, cobertura ou medição foi
inventado: os números acima vêm das execuções registradas neste relatório,
e o que não pôde ser executado está declarado nas limitações.

## Roteiro de demonstração para o vídeo (5–8 min)

1. **(0:00–0:40) Abertura:** nome, matrícula, módulo, Variante A, EP/EP2 como
   proposta aguardando confirmação e onde está tudo (branch, PR draft, docs).
2. **(0:40–1:30) Parte A/B:** diagrama de arquitetura, DER e as tabelas novas
   (`auditoria`, perfis/permissões, colunas de bloqueio e `deleted_at`).
3. **(1:30–3:00) Permissões ao vivo:** sem login 401; como `usuario`,
   listar usuários 403 e tentar virar admin 403; como `visitante`,
   pontuações 403; como `admin`, listar/criar/editar usuários.
4. **(3:00–4:00) Exclusão lógica:** admin exclui um usuário de teste, a
   sessão dele passa a dar 401, ele some do ranking e é restaurado.
5. **(4:00–5:00) Variante A:** errar a senha 5 vezes, mostrar que a senha
   certa também é recusada com mensagem genérica e o registro de bloqueio
   na auditoria.
6. **(5:00–6:00) Auditoria:** consulta filtrada por ação/ator com paginação
   de 20 e exportação CSV aberta na planilha.
7. **(6:00–7:00) Testes/CI:** `npm test` (22 verdes), cobertura e o pipeline
   `n3-ci` no PR; mencionar a carga de 10 mil registros e a medição.
8. **(7:00–8:00) Fechamento:** limitações honestas, declaração de uso de IA
   e próximos passos (cookie HttpOnly, telas, expurgo da auditoria).

## Perguntas prováveis de arguição (respostas curtas)

- **Por que verificar permissão no servidor e não só esconder o botão?**
  Porque o cliente é controlável por quem ataca: esconder botão não impede
  chamar a API direto. A matriz em `n3.js` decide no servidor (401/403).
- **Por que exclusão lógica e não apagar a linha?** Preserva pontuações e
  auditoria, permite restaurar e evita quebrar referências; a conta perde
  login/sessão/ranking na hora via `deleted_at`.
- **Como o bloqueio não vaza se a conta existe?** A resposta é idêntica
  para conta inexistente, excluída, bloqueada ou senha errada; o motivo
  real fica só na auditoria do admin.
- **O que acontece com falhas simultâneas?** A contagem roda numa transação
  com `SELECT ... FOR UPDATE`, então as falhas são serializadas e nenhuma
  se perde; na 5ª dentro da janela, bloqueia por 15 min.
- **Por que a auditoria não guarda a senha/hash?** Porque trilha de
  auditoria é para responsabilização, não para guardar segredo:
  `sanitizarAuditoria` remove essas chaves antes de gravar.
- **Como você sabe que a consulta de auditoria é rápida?** Índices por
  data, ator e ação cobrindo a ordenação da paginação, `EXPLAIN` conferido
  e carga de 10 mil registros medida (9,8 ms de mediana local; repetir no
  Neon na demonstração).
- **E se o professor confirmar outras EP/EP2?** O CRUD está isolado na EP e
  a listagem relacionada na EP2; trocar a entidade é ajuste localizado em
  rotas/`db.js`, mantendo perfis, auditoria e bloqueio.
- **Qual a maior limitação?** A auditoria grava depois da ação (melhor
  esforço) e não há tela nova; o próximo passo seria transação única
  ação+auditoria e telas de perfis/auditoria.
