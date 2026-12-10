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
