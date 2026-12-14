# Relatório N3 — Módulo de Perfis, Permissões e Trilha de Auditoria

Aluno: Joel Mendes Bezerra  
GitHub: JoelMBezerra  
Matrícula: 6771
Variante: A — bloqueio temporário de login  
Branch: `n3/JoelMBezerra`

## A. Diagnóstico técnico e arquitetura

### A.1 Entidades

A Entidade Principal (EP) escolhida é `pontuacoes`. Essa tabela armazena o resultado de cada partida realizada no MathLume, incluindo os pontos obtidos, o nível alcançado, o maior combo, a quantidade de acertos e erros, o modo de jogo, a dificuldade, a duração e a data em que a partida foi registrada. Esses dados são utilizados no ranking e no histórico de desempenho do jogador.

A entidade secundária (EP2) é `usuarios`, tabela que armazena as contas cadastradas no sistema. Cada registro de `pontuacoes` está associado a um usuário por meio do campo `usuario_id`. Dessa forma, um usuário pode ter várias pontuações registradas, mas cada pontuação pertence a apenas um usuário. O módulo de perfis, permissões e auditoria controlará quais usuários podem consultar, registrar, alterar ou excluir essas pontuações.

### A.2 Arquitetura atual

O MathLume possui um front-end em HTML, CSS e JavaScript puro, localizado em `MathLume/Frontend`. O cliente da API fica em `MathLume/Frontend/JS/mathlume-api.js`, guarda o token de sessão no navegador e envia esse token nas requisições autenticadas.

O back-end fica em `MathLume/Backend` e foi desenvolvido em Node.js sem framework. O arquivo `server.js` concentra o servidor HTTP, as rotas da API, as validações de entrada e a verificação de login e de administrador. O arquivo `db.js` concentra o acesso ao banco de dados, as consultas SQL, o hash de senha e o controle das sessões. O banco utilizado é PostgreSQL hospedado no Neon, acessado por meio da biblioteca `pg`.

Na publicação no Vercel, as chamadas para `/api/...` passam por `api/index.js`, que repassa a requisição para as rotas definidas em `MathLume/Backend/server.js`. Localmente, o próprio servidor também entrega os arquivos do front-end.

O novo módulo será inserido principalmente no back-end, entre as rotas da API e o acesso ao banco de dados. Antes de executar uma ação sobre `pontuacoes`, o servidor deverá identificar o usuário autenticado, verificar seu perfil e suas permissões e, quando a ação for permitida, registrar a operação na trilha de auditoria.

```mermaid
flowchart LR
    U[Usuário] --> F[Front-end HTML, CSS e JavaScript]
    F -->|HTTP e token Bearer| A[api/index.js no Vercel]
    A --> S[Backend Node.js sem framework]
    F -->|Execução local| S
    S --> M[Módulo N3: perfis, permissões e auditoria]
    M --> DB[(PostgreSQL no Neon)]
    S --> DB
```

Os perfis utilizados no módulo serão `admin`, `usuario` e `visitante`, correspondentes aos perfis de administrador, operador e visitante previstos no enunciado.
### A.3 Dívida técnica

| Problema | Evidência | Severidade | Esforço estimado |
|---|---|---|---|
| As senhas utilizam `scrypt`, enquanto o enunciado exige bcrypt ou Argon2. | [`db.js`, linhas 49 a 61](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/db.js#L49-L61) | Alta | 2 horas |
| O login possui limite de tentativas por IP em memória, mas não possui bloqueio temporário por conta, registro de falhas na auditoria nem desbloqueio pelo `admin`. | [`server.js`, linhas 52 a 59](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L52-L59) e [`server.js`, linhas 148 a 155](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L148-L155) | Alta | 3 horas |
| O CORS permite requisições de qualquer origem com `Access-Control-Allow-Origin: *`. | [`server.js`, linha 281](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L281) | Média | 1 hora |
| O token de sessão fica armazenado no `localStorage` do navegador, podendo ser lido por um script malicioso executado na página. | [`mathlume-api.js`, linhas 1 a 5](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Frontend/JS/mathlume-api.js#L1-L5) e [`mathlume-api.js`, linhas 19 a 28](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Frontend/JS/mathlume-api.js#L19-L28) | Alta | 3 horas |
| A exclusão de usuários e pontuações é física. Como `pontuacoes.usuario_id` utiliza `ON DELETE CASCADE`, excluir um usuário também apaga suas partidas e seu histórico. | [`schema.sql`, linhas 26 a 28](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/schema.sql#L26-L28) e [`db.js`, linhas 102 a 105](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/db.js#L102-L105) | Alta | 3 horas |
| O sistema possui somente os papéis `usuario` e `admin`, gravados diretamente em `usuarios.papel`. Ainda não existem o perfil `visitante`, tabelas de perfis e permissões nem trilha de auditoria. | [`schema.sql`, linhas 8 a 15](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/schema.sql#L8-L15) | Alta | 4 horas |
| Quando um administrador inicial é criado com senha gerada automaticamente, a senha é exibida no log do servidor. | [`server.js`, linhas 25 a 37](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L25-L37) | Média | 1 hora |

### A.4 Correções

As duas correções escolhidas para esta etapa são:

- [x] Restringir o CORS para as origens permitidas do MathLume e do ambiente local de desenvolvimento. Commit: [7ef835c](https://github.com/MathLume/Repositorio_1_MathLume/commit/7ef835c24f0ad5c7d9eb9f7d508d2d898ac217fd).
- [x] Não exibir a senha gerada do administrador inicial no log do servidor. Commit: [fb071c7](https://github.com/MathLume/Repositorio_1_MathLume/commit/fb071c75f9e6924ce8f0b1c4b14eef1ec3f0b623).

### A.5 Riscos do módulo

1. **Usuários existentes sem perfil definido:** contas antigas podem ficar sem acesso ou receber permissões incorretas durante a migração. Como mitigação, os usuários atuais serão associados a um perfil padrão compatível com seu papel atual, e as contas administrativas existentes serão mantidas como `admin`.

2. **Perda ou inconsistência de dados durante a migração:** alterações nas tabelas de usuários e pontuações podem afetar partidas e sessões existentes. Como mitigação, as mudanças serão feitas por migrations versionadas, com script de reversão, e a alteração da EP será gravada na mesma transação que o registro de auditoria.

3. **Queda de desempenho por causa da auditoria:** registrar todas as ações pode aumentar o tempo das consultas, principalmente na consulta filtrada da trilha. Como mitigação, serão criados índices para período, usuário e tipo de ação, e o desempenho será medido com uma carga de 10 mil registros.
## B. Modelagem e banco de dados

### B.1 DER

```mermaid
erDiagram
    PERFIS ||--o{ USUARIOS : "tem"
    PERFIS ||--o{ PERFIL_PERMISSOES : "libera"
    PERMISSOES ||--o{ PERFIL_PERMISSOES : "compoe"
    USUARIOS ||--o{ PONTUACOES : "dono (EP2 para EP)"
    USUARIOS ||--o{ AUDITORIA : "autor"
    PONTUACOES ||--o{ AUDITORIA : "acao registrada"
    PERFIS { int id PK string nome UK }
    PERMISSOES { int id PK string codigo UK string descricao }
    PERFIL_PERMISSOES { int perfil_id FK int permissao_id FK }
    USUARIOS { string id PK string usuario UK string email UK string senha_hash int perfil_id FK }
    PONTUACOES { string id PK string usuario_id FK int pontos timestamptz excluido_em }
    AUDITORIA { bigint id PK string usuario_id FK string tabela string registro_id string acao jsonb antes jsonb depois timestamptz criado_em }
    BLOQUEIOS_LOGIN { int id PK string email UK int falhas timestamptz primeira_falha_em timestamptz bloqueado_ate }
```

O modelo está na 3ª Forma Normal: perfil e permissão ficam em tabelas próprias, sem repetir o nome do perfil em cada usuário, e a auditoria guarda os valores antes/depois em JSONB só no registro histórico, sem duplicar os dados vivos das tabelas.
## Parte C — Implementação (resumo)

A matriz de permissões fica em `MathLume/Backend/permissoes.js`, com os perfis `admin`, `usuario` e `visitante` e a função `pode(perfil, codigo)`. No servidor, `exigePermissao` responde 401 para quem não está logado e 403 para quem está logado sem permissão; a rota de criar pontuação já usa essa verificação. A variante A fica em `MathLume/Backend/bloqueio-login.js` e está ligada à rota de login: as falhas são guardadas por e-mail, cinco falhas em 10 minutos bloqueiam a conta por 15 minutos com resposta 429, e um login bem-sucedido limpa as falhas. As consultas ao banco usam parâmetros, os segredos ficam em variáveis de ambiente e a sessão tem expiração. CRUD completo, auditoria automática, consulta de auditoria com paginação/CSV e visitante logado de ponta a ponta ficaram como limitações conhecidas.

## Parte D — Segurança e LGPD (resumo)

| Ameaça (STRIDE) | Exemplo no módulo | Mitigação |
|---|---|---|
| Spoofing | Login com senha de outro | Senha com hash e sal, sessão com expiração e bloqueio temporário da variante A |
| Tampering | Editar pontuação de outro jogador | Permissão verificada no servidor, com respostas 401 e 403 |
| Repudiation | Negar que excluiu um registro | Estrutura de auditoria com antes/depois prevista no banco |
| Information disclosure | Senha do admin no log e CORS aberto | Correções da Parte A, com os commits referenciados na A.4 |
| Denial of service | Força bruta no login | Limite por IP e bloqueio da conta após 5 falhas em 10 minutos, por 15 minutos |
| Elevation of privilege | Visitante criando pontuação | Matriz de permissões por perfil verificada no servidor |

LGPD: os dados pessoais tratados são nome de usuário, e-mail e pontuações, usados para autenticação e ranking. O acesso é restrito por perfil, as senhas são guardadas somente como hash e a estrutura de auditoria foi prevista para registrar quem fez o quê, garantindo rastreabilidade.

## Parte E — Testes e CI

Os testes com `node:test` em `MathLume/Backend/testes/n3.test.js` cobrem a matriz de permissões e a regra de bloqueio da variante A, incluindo a 5ª falha como caso de borda. Na execução local, os 8 testes passaram. O pipeline `.github/workflows/n3-ci.yml` roda esses testes a cada pull request e ficou verde no PR #133.

## Parte F — Processo

Branch `n3/JoelMBezerra`, commits atômicos em dias diferentes, issue mãe #112 com 8 issues filhas vinculadas e PR #133 em rascunho, sem mesclagem. Decisões de projeto: (1) perfis nomeados `admin`, `usuario` e `visitante`; (2) exclusão lógica com `excluido_em` em vez de apagar a linha; (3) regra de bloqueio como função pura testável, ligada à rota de login.

## Limitações conhecidas

- A sessão atual devolve `papel` (`admin`/`usuario`), não o perfil da tabela nova; o visitante logado ainda não existe de ponta a ponta e a matriz de permissões ainda não está aplicada em todas as rotas protegidas.
- O bloqueio da variante A está ligado à rota de login e guarda as falhas em memória; se o servidor reiniciar, o contador zera. O registro de cada falha/bloqueio na auditoria e o desbloqueio manual pelo admin ainda não foram implementados.
- As migrations, o seed e as consultas foram criados como arquivos; a execução completa no banco próprio, com EXPLAIN e prova de ROLLBACK, ainda precisa ser demonstrada.
- A auditoria automática completa das operações, a consulta de auditoria filtrável com paginação e CSV e o CRUD completo ainda não foram implementados.
- Foram entregues 8 testes automatizados, abaixo dos 15 testes e da cobertura de 70% previstos no enunciado, e sem selo de cobertura no README.
- EP `pontuacoes`, EP2 `usuarios` e variante A aguardando validação do professor no momento da entrega.

## Declaração de uso de IA

Utilizei a ferramenta Muse, por meio da assistente Verity, como apoio para estruturar o relatório, localizar e compreender problemas no código, planejar os commits e preparar rascunhos de documentação e código. Revisei e adaptei as sugestões antes de utilizá-las. Eu mesmo escrevi os arquivos finais no repositório, executei os testes, fiz os commits e dei push. Sou responsável por todo o código e texto entregues.
