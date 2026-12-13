# Script de fala — vídeo de demonstração N3 MathLume

**Duração-alvo:** 6min30s a 7min30s.  
**Formato exigido:** gravação da tela e voz da aluna; publicar como **não listado**.  
**Importante:** este roteiro foi montado a partir do PDF da atividade e dos arquivos atuais da branch. Faça a demonstração real; não diga que algo passou se não tiver conferido.

## Antes de gravar (não entra no tempo)

1. Use somente um banco local/de teste e carregue a massa com `npm run db:seed --prefix MathLume/Backend`. Não use produção/Neon de produção.
2. Abra o MathLume backend, um cliente HTTP (Thunder Client/Postman/Insomnia), o GitHub Actions e o relatório.
3. Deixe prontos os três usuários do seed:
   - Administrador: `n3_teste_1@example.test`
   - Operador: `n3_teste_2@example.test`
   - Visitante: `n3_teste_5@example.test`
   - A senha de demonstração está comentada no próprio `MathLume/Backend/db/seed.sql`; use-a somente no ambiente descartável. Não a mostre na gravação. O seed agora cria 20 usuários da EP.
4. Confirme a URL local da API (ex.: `http://localhost:3000`) e não deixe tokens Bearer visíveis no vídeo.
5. Se alguma etapa não estiver funcional no ambiente de teste, pare e corrija antes de gravar. Não substitua demonstração por afirmação verbal.

---

## 0:00–0:35 — Apresentação e objetivo

**Na tela:** repositório MathLume, branch pessoal e Pull Request #132. Não clicar em Merge.

**Fale:**

“Olá, meu nome é Maria Eduarda e esta é a demonstração da minha entrega individual da N3 de Projeto Integrador II, desenvolvida no projeto MathLume. O objetivo foi implementar um módulo de perfis, permissões e trilha de auditoria, mantendo a arquitetura que o projeto já utiliza. Meu trabalho está isolado na branch pessoal `n3/Mariazzy13cstos`, e a Pull Request está direcionada para a branch `main), sem realizar a mesclagem.”

## 0:35–1:10 — Arquitetura, banco e documentação

**Na tela:** README, diagrama/DER e estrutura das migrations.

**Fale:**

“A aplicação mantém o backend em Node.js e o banco relacional PostgreSQL. As requisições chegam à API e são tratadas no servidor; o acesso ao banco fica centralizado no módulo de persistência. A entidade principal escolhida foi usuários, e pontuações é uma entidade relacionada do MathLume. Para a N3, foram acrescentadas estruturas relacionais para perfis, permissões, associação entre eles e auditoria. As alterações do banco são versionadas em migrations, com scripts de subida e reversão.”

## 1:10–2:35 — Login dos três perfis e autorização 401/403

**Na tela:** cliente HTTP. Faça login separadamente com os três e-mails de teste. Para cada login, mostre o perfil retornado por `GET /api/me`. Oculte o valor do token.

**Fale:**

“A atividade exige três perfis: administrador, operador e visitante. Vou autenticar cada um no ambiente de teste e conferir o perfil que o servidor reconhece. A autorização não depende apenas de esconder botões na interface: cada rota protegida verifica a permissão no backend.”

**Demonstração:**
- Envie `POST /api/login` com o e-mail e a senha do usuário de teste; guarde o token apenas no campo de autenticação do cliente HTTP.
- Envie `GET /api/me` com `Authorization: Bearer [token]`; mostre o perfil correspondente.
- Repita para administrador, operador e visitante.
- Com o token de visitante, envie `POST /api/usuarios` com corpo `{}`. Como a rota exige a permissão `usuarios:criar`, mostre o status **403**.
- Se possível, faça também uma chamada protegida sem token e mostre **401**.

**Fale após o resultado:**

“O 401 indica que não há uma sessão válida. O 403 indica que a pessoa está autenticada, mas não tem autorização para aquela operação. Isso comprova que a verificação é feita no servidor.”

## 2:35–3:35 — Alteração e trilha de auditoria com antes/depois

**Na tela:** autentique como administrador; consulte `GET /api/admin/usuarios` para localizar o ID do usuário operador; depois use `PATCH /api/admin/usuarios/:id`.

**Fale:**

“Agora vou demonstrar uma alteração administrativa. A operação é feita pelo administrador e a aplicação registra o estado anterior e o estado posterior na trilha de auditoria. A gravação do evento ocorre na mesma transação da alteração, para que uma falha na auditoria também reverta a mudança principal.”

**Demonstração:**
1. Registre o nome atual do usuário operador.
2. Faça `PATCH /api/admin/usuarios/:id` com o objeto completo exigido pela API: `usuario`, `email` e `perfil`. Altere apenas o nome, mantendo e-mail e perfil.
3. Consulte `GET /api/admin/auditoria` e filtre por ação `usuario:alterar) e/ou pelo ator.
4. Mostre no evento `dados_antes` e `dados_depois`.
5. Se possível, restaure o nome original ao final, gerando mais um evento.

**Fale:**

“Aqui é possível identificar quem realizou a ação, qual entidade foi alterada e comparar os dados antes e depois. Isso dá rastreabilidade às operações sensíveis.”

## 3:35–4:35 — Variante B: recuperação de senha

**Na tela:** use um usuário sintético. Mostre a solicitação e o resultado da redefinição; não exiba o token em texto puro nem o hash completo.

**Fale:**

“Minha matrícula termina em cinco, então minha variante é a B. Ela exige recuperação de senha por token de uso único. O token tem validade de 30 minutos, é armazenado no banco somente como hash SHA-256, é invalidado depois do uso e a troca de senha gera um evento de auditoria. O envio de e-mail está simulado no ambiente acadêmico.”

**Demonstração:**
1. Envie `POST /api/recuperacao` com o e-mail do usuário de teste.
2. No ambiente local de desenvolvimento, obtenha o token temporário pelo mecanismo de simulação, mas mantenha-o oculto da gravação.
3. Envie `POST /api/recuperacao/redefinir` com o token e uma senha de teste válida (12 a 100 caracteres).
4. Mostre a resposta de sucesso.
5. Tente reutilizar o mesmo token e mostre a rejeição.
6. Se o ambiente estiver preparado, mostre na tabela de recuperação apenas que existe hash, a data de expiração e o campo de uso; não mostre o token nem valores sensíveis.

**Fale:**

“O primeiro uso é aceito e a tentativa de reutilização é recusada. Os testes também cobrem token expirado e persistência somente do hash.”

## 4:35–5:15 — Consulta e exportação CSV

**Na tela:** como administrador, abra `GET /api/admin/auditoria` com filtros de período, usuário e ação; depois acesse `GET /api/admin/auditoria/exportar`.

**Fale:**

“A consulta de auditoria permite filtrar por período, usuário e ação, com paginação. A exportação CSV é restrita à permissão administrativa e aplica mascaramento de dados pessoais, como e-mail e IP. Assim, a auditoria continua útil sem expor desnecessariamente informações pessoais.”

**Demonstração:** baixe e abra o CSV; mostre as colunas e o mascaramento, sem exibir dados reais.

## 5:15–6:20 — Testes, banco e pipeline

**Na tela:** terminal e GitHub Actions no commit mais recente da branch.

**Fale:**

“A validação inclui testes unitários e de integração, banco PostgreSQL de teste, migrations, massa sintética, comparação de planos de execução e verificação de rollback. A pipeline automatiza essas etapas, verifica a cobertura, executa a auditoria de dependências e procura segredos no histórico do Git.”

**Demonstração:**
- Mostre a execução real de `npm test --prefix MathLume/Backend`.
- Mostre `npm run test:coverage --prefix MathLume/Backend`.
- Abra o workflow N3 CI no GitHub e mostre o resultado do commit atual. Só diga “todos os checks passaram” se estiver verde no último commit.

## 6:20–7:00 — Limitações e encerramento

**Na tela:** seção “Limitações conhecidas” do relatório e, por fim, PR aberta sem merge.

**Fale:**

“Como limitações conhecidas, o envio de e-mail de recuperação está simulado para o ambiente acadêmico, e a coluna legada de papel permanece temporariamente para compatibilidade enquanto a migração para perfil_id é concluída. Os dados do seed são sintéticos e destinados somente a testes. Esta foi a demonstração do módulo N3 do MathLume. Obrigada.”

---

## Checklist de gravação e publicação

- [ ] Login demonstrado para administrador, operador e visitante.
- [ ] Uma chamada sem autenticação mostrou 401.
- [ ] Uma ação proibida mostrou 403.
- [ ] Alteração real apareceu na auditoria com dados antes/depois.
- [ ] Variante B: token válido, validade de 30 minutos e tentativa de reuso recusada.
- [ ] Consulta de auditoria e exportação CSV demonstradas.
- [ ] Testes e cobertura executados.
- [ ] Pipeline verde no commit final.
- [ ] Tela e voz da aluna presentes; duração entre 5 e 8 minutos.
- [ ] Vídeo publicado como **não listado** e link copiado.
- [ ] Nenhuma senha, token, chave ou connection string aparece no vídeo.
- [ ] PR permanece aberta e sem merge; tag `n3-entrega` aponta para o último commit enviado.

## Observações importantes para não perder ponto

1. O PDF pede pelo menos 20 registros da EP. Neste repositório, a EP foi definida como `usuarios`, mas o seed atual tem 10 usuários e 20 pontuações. As pontuações não substituem usuários. Corrija a massa de teste antes de afirmar atendimento integral.
2. O PDF pede bcrypt ou Argon2 no RF1. O código atual utiliza `crypto.bcrypt`. Isso precisa ser corrigido ou esclarecido formalmente com o professor antes de declarar o RF1 plenamente conforme.
3. O roteiro não substitui a demonstração real: se uma chamada, login ou check falhar, corrija o ambiente e grave novamente.
