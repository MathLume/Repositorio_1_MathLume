# N3 — Parte A: diagnóstico técnico e arquitetura

**Aluno:** Alexandre Gustavo de Assunção da Silva — matrícula 6821
**Disciplina:** Projeto Integrador II — professor Arthur Mariano Neto
**Módulo:** Perfis, Permissões e Auditoria (backend do MathLume)
**Variante A:** bloqueio temporário de login (5 falhas em 10 min bloqueiam a conta por 15 min)
**Prazo:** 14/12/2026 às 14h

> **EP/EP2 (proposta, aguardando confirmação do professor):** EP = `usuarios`,
> EP2 = `pontuacoes`. O professor ainda não confirmou as entidades na issue
> guarda-chuva; esta entrega segue com a proposta registrada e documentada,
> sem tratar a proposta como confirmação.

## 1. Como o MathLume funciona hoje (antes da N3)

- **Frontend** estático em HTML/CSS/JS (`MathLume/Frontend/HTML`, `CSS`, `JS`),
  publicado no Vercel. O token de sessão fica no `localStorage`
  (`MathLume/Frontend/JS/mathlume-api.js`).
- **Backend** em Node.js sem framework (`MathLume/Backend/server.js`): as rotas
  ficam num array `rotas` e são casadas por expressão regular. Localmente o
  mesmo processo serve o Frontend; no Vercel, `api/index.js` expõe só a API.
- **Banco** PostgreSQL no Neon, acessado só por `MathLume/Backend/db.js`
  (driver `pg`, consultas parametrizadas). A estrutura está em
  `MathLume/Backend/schema.sql`, executado de forma idempotente a cada
  inicialização (`IF NOT EXISTS`), sem apagar dados existentes.
- **Autenticação:** senha com **scrypt + sal** (`hashSenha`/`confereSenha` em
  `db.js`), comparação em tempo constante (`crypto.timingSafeEqual`). A sessão
  é um token aleatório de 32 bytes; no banco guarda-se só o **SHA-256 do
  token**, com expiração de 30 dias (tabela `sessoes`).
- **Papéis antes da N3:** apenas `usuario` e `admin` (coluna `usuarios.papel`
  com `CHECK`). Não havia perfil `visitante` como papel, nem matriz de
  permissões por ação: a checagem era “logado ou não” e “admin ou não”.
- **Proteções existentes:** rate limit por IP no login/cadastro
  (`limitar()` em `server.js`), validação de entrada no servidor, preços da
  loja conferidos no servidor (`MathLume/Backend/precos-loja.js`), segredos
  só em variável de ambiente (`DATABASE_URL`).
- **O que faltava:** trilha de auditoria (quem alterou o quê), exclusão lógica
  com restauração, bloqueio de conta por falhas de login (havia só o limite
  por IP), consulta de auditoria com filtros/paginação/CSV e testes
  automatizados do backend.

## 2. Diagrama de arquitetura (com o módulo da N3)

```mermaid
flowchart LR
    subgraph Navegador
        FE[Frontend HTML/CSS/JS<br/>MathLume/Frontend]
    end
    subgraph Vercel
        CDN[CDN: arquivos estáticos]
        API[Função /api<br/>api/index.js]
    end
    subgraph Backend["Backend Node sem framework"]
        SRV[server.js<br/>rotas + 401/403]
        N3[n3.js<br/>matriz de permissões<br/>validação · bloqueio · CSV]
        DB[db.js<br/>SQL parametrizado]
    end
    subgraph Neon["PostgreSQL (Neon)"]
        USU[(usuarios<br/>EP)]
        PON[(pontuacoes<br/>EP2)]
        SES[(sessoes)]
        AUD[(auditoria)]
        PER[(perfis / permissoes<br/>perfil_permissoes)]
    end

    FE --> CDN
    FE -->|Bearer token| API --> SRV
    SRV --> N3
    SRV --> DB
    DB --> USU
    DB --> PON
    DB --> SES
    DB --> AUD
    DB --> PER
    SRV -.->|login: conta falhas<br/>5 em 10 min → bloqueia 15 min| USU
    SRV -.->|toda ação sensível<br/>gera registro| AUD
```

Onde cada peça da N3 entra:

- **Perfis/permissões:** coluna `usuarios.papel` (`admin`, `usuario`,
  `visitante`), tabelas `perfis`, `permissoes` e `perfil_permissoes` como
  modelo/seed, e a matriz executável em `MathLume/Backend/n3.js`, verificada
  no servidor a cada rota protegida (401 sem login, 403 sem permissão).
- **Auditoria:** tabela `auditoria`, alimentada por `db.js` a partir das rotas
  de `server.js`, com ator, ação, entidade, id, data/hora UTC, IP e
  valores antes/depois em JSON (sanitizados, sem senha/hash/token).
- **Bloqueio (Variante A):** colunas de controle em `usuarios`
  (`falhas_login`, `falhas_janela_inicio`, `bloqueado_ate`) e regra pura em
  `n3.js`, aplicada na rota de login junto ao rate limit por IP que já existia.

## 3. EP e EP2 justificadas (proposta)

### EP = `usuarios`
É a entidade central do módulo: perfis, permissões, bloqueio de login e
auditoria giram em torno da conta. O CRUD da EP (RF3) é gerenciar usuários
com validação no servidor, exclusão lógica (`deleted_at`) e restauração —
sem apagar o histórico. Usuário comum só acessa/edita a si mesmo e não muda
o próprio papel; admin gerencia todos; ninguém exclui a própria conta.

### EP2 = `pontuacoes`
É a entidade relacionada: cada pontuação pertence a um usuário
(`pontuacoes.usuario_id`). Ela demonstra a matriz de permissões de forma
concreta: `usuario` lista só as próprias pontuações, `admin` lista todas
(com filtro por usuário) e `visitante` não tem acesso. O ranking público
existente continua funcionando como antes.

## 4. Dívidas técnicas (5+)

1. **Itens comprados/equipados e boosters no `localStorage`** —
   `MathLume/Frontend/JS/mathlume-dados.js` (comentários `TODO(banco de
   dados)`): o saldo de Lumes já está no servidor, mas o inventário é por
   navegador; trocar de aparelho perde os itens e o cliente pode adulterar.
2. **Pontuação gerada no cliente é forjável** — o jogo roda no navegador e
   envia o resultado para `POST /api/pontuacoes` (`server.js`): há checagem
   de consistência (teto por acerto), mas um jogador técnico ainda pode
   forjar valores dentro do teto. O próprio `MathLume/LEIA-ME.md` registra
   esse limite conhecido.
3. **Preços da loja duplicados** — os mesmos preços vivem em
   `MathLume/Frontend/JS/mathlume-dados.js` e em
   `MathLume/Backend/precos-loja.js`; mudar um preço exige editar os dois
   arquivos, com risco de divergência visual (o servidor cobra o dele).
4. **Sem recuperação de senha para usuários comuns** — existe token de
   recuperação só para administradores (`criarTokenRecuperacao`/
   `redefinirSenhaAdmin` em `db.js`, tabela `recuperacao_senhas`); o jogador
   que esquece a senha depende de um ADM excluir a conta.
5. **Só dois papéis e nenhuma auditoria (antes da N3)** — `usuarios.papel`
   aceitava só `usuario`/`admin`, a autorização era binária e nenhuma ação
   administrativa (excluir usuário, ajustar Lumes, zerar pontuações) deixava
   registro de quem fez, quando e com quais valores.
6. **Token de sessão no `localStorage`** —
   `MathLume/Frontend/JS/mathlume-api.js`: qualquer XSS na página lê o token.
   Mitigação parcial atual: no banco guarda-se só o hash do token e a sessão
   expira em 30 dias; a evolução seria cookie `HttpOnly`, o que exige mudar
   Frontend e API juntos (fora do escopo desta N3).

## 5. Duas correções feitas nesta N3

1. **Três perfis com matriz de permissões no servidor** (`admin`, `usuario`,
   `visitante`): cada ação (listar/criar/editar/excluir/restaurar usuários,
   listar pontuações, consultar/exportar auditoria) é autorizada em
   `server.js` com base em `n3.js` — 401 sem login, 403 sem permissão —
   em vez de depender de esconder botão na tela.
2. **Trilha de auditoria + bloqueio temporário de login (Variante A):** toda
   criação/alteração/exclusão/restauração de usuário, login, falha de login
   e bloqueio gera registro auditável; 5 falhas em 10 min bloqueiam a conta
   por 15 min, com mensagem genérica e desbloqueio automático.

## 6. Três riscos e mitigações

1. **Quebrar o login/fluxo atual ao mexer em papéis e sessão.**
   Mitigação: preservar rotas e respostas existentes, `schema.sql` apenas
   aditivo/idempotente, conta excluída logicamente é a única que perde sessão,
   e testes automatizados da lógica nova sem depender do banco.
2. **EP/EP2 confirmadas tarde (ou diferentes) pelo professor.**
   Mitigação: proposta registrada na issue guarda-chuva e neste documento;
   a modelagem (Parte B) isola o CRUD na EP, então trocar a entidade depois
   é ajuste localizado, não reescrita do módulo.
3. **Prazo curto e critério de 15 commits em pelo menos 4 dias.**
   Mitigação: commits atômicos em Conventional Commits desde o início, um
   por entrega (ver Parte F), e a dúvida sobre os 4 dias registrada ao
   professor na issue guarda-chuva — sem fabricar datas de commit.
