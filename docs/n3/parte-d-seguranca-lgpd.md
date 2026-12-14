# N3 — Parte D: segurança, STRIDE e LGPD

**Aluno:** Alexandre Gustavo de Assunção da Silva — matrícula 6821
**Módulo:** Perfis, Permissões e Auditoria · **Variante A:** bloqueio de login

## 1. Tabela STRIDE do módulo

| Ameaça | Exemplo neste módulo | Mitigação implementada | Evidência |
|---|---|---|---|
| **S**poofing (falsificação de identidade) | Tentar logar na conta de outro jogador | Senha scrypt+sal, sessão por token aleatório guardado só como SHA-256, expiração de 30 dias, bloqueio após 5 falhas/10 min (Variante A) | `db.js` (`hashSenha`, `criarSessao`), `server.js` (login), testes de bloqueio |
| **T**ampering (adulteração) | Jogador editar o papel ou os Lumes pelo cliente | Autorização e preços sempre no servidor; `papel` só muda por admin; SQL parametrizado; saldo com `CHECK (lumes >= 0)` e débito atômico | `n3.js` (matriz), `server.js` (403), `precos-loja.js`, `gastarLumes` |
| **R**epudiation (repúdio) | Admin excluir usuário e negar depois | Trilha de auditoria com ator, ação, entidade, IP, UTC e antes/depois; exclusão lógica preserva histórico | tabela `auditoria`, `registrarAuditoria` |
| **I**nformation disclosure (vazamento) | Descobrir se um e-mail tem conta; ler auditoria alheia | Mensagem de login genérica idêntica para conta inexistente/excluída/bloqueada/senha errada; auditoria e CSV só para admin; senha/hash/token nunca auditados nem devolvidos | `MENSAGEM_LOGIN_GENERICA`, `sanitizarAuditoria`, rotas `/api/auditoria*` |
| **D**enial of service (negação de serviço) | Força bruta de login; flood de cadastro/pontuação | Rate limit por IP (existente) + bloqueio por conta (Variante A); limites por usuário em pontuação/loja; corpo de requisição limitado a 100 KB | `limitar()` em `server.js`, `estadoAposFalha` |
| **E**levation of privilege (escalada) | `usuario` chamar rota de admin ou virar admin editando o perfil | Matriz de permissões verificada no servidor em toda rota protegida (401/403); não-admin não altera `papel`, nem o próprio | `exigePermissao`, `podeAcessarUsuario`, testes da matriz |

Risco residual conhecido: o token de sessão fica no `localStorage` do
navegador (dívida registrada na Parte A). Um XSS futuro poderia lê-lo;
a evolução recomendada é cookie `HttpOnly` + `SameSite`, fora do escopo
desta entrega porque exige mudar Frontend e API juntos.

## 2. Três ataques simulados

Executados de verdade contra o servidor local ligado a um PostgreSQL
embutido (PGlite), com contas de teste `jogador1`, `visita1` e `admin`:

### Ataque 1 — escalada de privilégio
- `GET /api/usuarios` sem login → **401**.
- `GET /api/usuarios` logado como `usuario` → **403**.
- `PATCH /api/usuarios/<outro-id>` como `usuario` → **403**.
- `PATCH /api/usuarios/<meu-id>` com `{"papel":"admin"}` → **403**.
- `GET /api/pontuacoes` e `POST /api/pontuacoes` como `visitante` → **403**.
- `GET /api/auditoria` como `usuario` → **403**; como `admin` → 200 paginado.

Resultado: a matriz é respeitada no servidor, não só na tela.

### Ataque 2 — injeção SQL no login
- `POST /api/login` com e-mail `jogador1@x.com' OR 1=1 --` e senha qualquer
  → **401** com a mensagem genérica `E-mail ou senha incorretos.`
- Todas as consultas usam parâmetros (`$1`, `$2`, …) em `db.js`; a única
  montagem dinâmica é a lista de colunas de `atualizarUsuario`, restrita a
  uma lista branca fixa (`usuario`, `email`, `papel`) com valores sempre
  parametrizados.

Resultado: a injeção vira só um e-mail que não existe.

### Ataque 3 — força bruta na conta (Variante A)
- 5 logins seguidos com senha errada na conta `jogador1` → cinco **401**.
- 6ª tentativa, agora com a **senha certa**, dentro do bloqueio →
  **401** com a mesma mensagem genérica (não revela o bloqueio).
- A auditoria registrou as `falha_login`, um `bloqueio` com
  `bloqueado_ate` 15 min à frente e a tentativa durante o bloqueio.
- O desbloqueio automático e a limpeza do contador após sucesso são
  cobertos pelos testes unitários da regra (`estadoAposFalha`,
  `estaBloqueado`, `estadoAposSucesso`).

Resultado: força bruta por conta fica limitada a 5 tentativas a cada
janela, além do rate limit por IP que já existia.

## 3. Inventário LGPD (dados pessoais tratados)

| Dado | Onde fica | Finalidade | Quem acessa | Observações |
|---|---|---|---|---|
| Nome de usuário | `usuarios.usuario` | Identificar o jogador (ranking, carreira) | Público no ranking; admin na listagem | Sem nome real obrigatório |
| E-mail | `usuarios.email` | Login e contato da conta | O próprio usuário e admin | Único, comparado sem diferenciar maiúsculas |
| Hash da senha | `usuarios.senha_hash` | Autenticação | Ninguém (só verificação) | scrypt+sal; nunca sai da API nem entra na auditoria |
| Papel e saldo de Lumes | `usuarios.papel`, `usuarios.lumes` | Permissões e moeda do jogo | O próprio e admin | Alterações auditadas |
| Pontuações e partidas | `pontuacoes` | Ranking, carreira, histórico | Dono, admin; melhor pontuação é pública no ranking | Excluídas da listagem se a conta for excluída |
| Token de sessão (hash) | `sessoes.token_hash` | Manter login por 30 dias | Sistema | Só o SHA-256; sessões encerradas na exclusão lógica |
| IP e ações | `auditoria.ip`, `auditoria.*` | Segurança e responsabilização | Só admin | Antes/depois sanitizados, sem segredos |
| Falhas/bloqueio de login | `usuarios.falhas_*`, `bloqueado_ate`, auditoria | Proteger a conta (Variante A) | Sistema e admin (via auditoria) | Mensagem ao usuário é genérica |

Base e direitos, de forma prática para um projeto acadêmico:

- **Finalidade:** operar o jogo (conta, ranking, loja) e proteger as contas.
- **Minimização:** não se pede CPF, endereço nem data de nascimento; a
  auditoria guarda o mínimo para responsabilização e nunca guarda segredos.
- **Acesso/correção:** o jogador vê e edita o próprio cadastro
  (`/api/me`, `PATCH /api/usuarios/:id`); admin corrige cadastros.
- **Exclusão:** exclusão lógica com restauração pelo admin; a exclusão
  definitiva (apagar a linha e o histórico) é decisão administrativa
  posterior, porque a auditoria precisa ser preservada por um período.
- **Retenção sugerida:** auditoria e contas excluídas logicamente por um
  período definido (ex.: duração do semestre + prazo de revisão de nota),
  depois expurgo manual documentado. Não há expurgo automático nesta entrega.
- **Compartilhamento:** hospedagem no Vercel e banco no Neon são operadores
  de infraestrutura; nenhum dado é vendido ou usado para publicidade.

## 4. Auditoria de dependências

Dependências de produção do backend (`MathLume/Backend/package.json`):
`pg` e `nodemailer` (com suas transitivas no `package-lock.json`).
Nenhuma dependência nova foi adicionada pela N3 — testes e cobertura usam
recursos nativos do Node (`node:test` e cobertura experimental), então a
superfície de risco não cresceu.

`npm audit` foi tentado neste ambiente, mas o registro de pacotes
configurado aqui bloqueou o endpoint de auditoria
(`403 Forbidden ... policy_denied`). Portanto, **não há resultado de
`npm audit` para declarar**; a recomendação é rodar `npm audit` no
computador do aluno/CI com acesso ao registro público e tratar o que
aparecer. Declarar “zero vulnerabilidades” sem ter rodado seria inventar.

## 5. Auditoria de segredos

Verificação feita nos arquivos rastreados pelo Git (só contagem, sem
expor valores):

- Nenhum `.env`, `node_modules`, `.pem` ou `.key` rastreado
  (`.gitignore` da raiz e do Backend cobrem `.env` e `node_modules/`).
- Busca por padrões de connection string com senha, chave privada,
  `AKIA…` (AWS) e `ghp_…` (GitHub): único acerto foi o **exemplo**
  em `MathLume/Backend/.env.example`, com host `ep-xxxxx-pooler…`
  (placeholder, sem credencial real).
- Segredos reais (`DATABASE_URL`, `ADMIN_SENHA`) vivem só em variável de
  ambiente (`.env` local ignorado pelo Git ou painel da hospedagem).
- A trilha de auditoria passa por `sanitizarAuditoria`, que remove
  chaves de senha/hash/token/segredo antes de gravar.
