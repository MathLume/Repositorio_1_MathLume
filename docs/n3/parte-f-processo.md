# N3 — Parte F: processo e organização no GitHub

**Aluno:** Alexandre Gustavo de Assunção da Silva — matrícula 6821
**Issue guarda-chuva:** #131 · **Branch da entrega:** `n3/alexandregustavo870-afterthekeyB`
**PR:** aberto em rascunho (draft) a partir da branch da N3 para `main`, **sem mesclar**.

## Organização

- Uma issue guarda-chuva (#131) com identificação, variante A, EP/EP2 como
  proposta aguardando confirmação do professor e critérios gerais.
- Sub-issues por parte (A, B, C, C²/Variante A, D, E, F, G/H), com label `n3`.
- Todo o código na branch da N3; nada de commit direto na `main`.
- Commits atômicos em Conventional Commits, um por entrega, na ordem em que
  o trabalho foi feito (diagnóstico → lógica → banco → rotas → testes/CI →
  carga → documentos). A lista abaixo é a sequência real; os commits de
  documentação finais (esta Parte F e o relatório) vêm depois dela no
  histórico — conferir com `git log --oneline` na branch.

## Commits (sequência principal)

```
769ee3d docs(n3): diagnóstico técnico e arquitetura (Parte A)
2c3fb97 feat(n3): matriz de permissões, validação, auditoria e regra de bloqueio
ad2b8a5 feat(db): migrations reversíveis de perfis, permissões e auditoria (Parte B)
77d106b feat(db): seed de exemplo da N3
c4a118a feat(db): schema idempotente do módulo N3 na inicialização
6bec54c feat(db): acesso a dados de usuários, auditoria, bloqueio e pontuações
434a396 feat(auth): bloqueio temporário de login e auditoria de acesso (Variante A)
f42e78c feat(n3): CRUD de usuários, pontuações e consulta/exportação de auditoria
3d71c9a test(n3): 22 testes de permissões, bloqueio, auditoria e CSV (Parte E)
8d95636 chore(n3): scripts de teste e cobertura nativa do Node
a3f12a4 ci(n3): pipeline de testes da branch da N3 (Parte E)
a67f3d0 feat(db): script de carga de 10 mil registros e medição da auditoria
d7d6edc fix(db): índices de auditoria cobrem a ordenação da consulta paginada
3842386 docs(n3): modelagem, DER, índices, consultas e rollback (Parte B)
d85c42a docs(n3): STRIDE, ataques simulados, LGPD e auditorias (Parte D)
cded075 docs(n3): seção do módulo e novas rotas no LEIA-ME
```

Sobre o critério “15 commits em pelo menos 4 dias”: são mais de 15 commits
atômicos, mas concentrados no fim de semana da entrega, porque a
formalização das issues começou em 12/12 para entrega em 14/12 às 14h.
A dúvida foi registrada ao professor na issue #131; as datas dos commits
são as reais, sem fabricação.

## Três decisões técnicas (para comentar no PR)

1. **Lógica pura separada (`MathLume/Backend/n3.js`).** Matriz de
   permissões, validação, sanitização da auditoria, CSV e a regra de
   bloqueio vivem sem banco e sem rede. Isso permite 22 testes com
   `node:test` rodando em qualquer lugar (inclusive CI sem segredos) e
   cobertura medida só do código novo. O `db.js` continua sendo o único
   lugar que fala SQL, e o `server.js` só traduz regra em 401/403/404/409.

2. **Exclusão lógica em vez de apagar a linha.** `deleted_at` preserva
   pontuações e a trilha de auditoria, permite restaurar e evita quebrar
   chaves estrangeiras. O custo é ter que filtrar `deleted_at IS NULL` em
   login, sessão, ranking e listagens — feito em `db.js` e coberto na
   demonstração (conta excluída perde a sessão na hora). Nome/e-mail
   continuam reservados pelos índices únicos, o que é uma limitação
   consciente registrada no relatório.

3. **Bloqueio por conta + mensagem genérica, sem trocar o hash.**
   O scrypt+sal e a sessão com hash já eram sólidos, então a Variante A
   soma o contador por conta (transação com `FOR UPDATE`) ao rate limit
   por IP existente, em vez de reescrever a autenticação. A resposta é
   sempre `E-mail ou senha incorretos.` — conta inexistente, excluída,
   bloqueada ou senha errada são indistinguíveis para quem ataca; o
   motivo real fica só na auditoria, visível para o admin.

## Checklist da entrega

- [ ] Branch `n3/alexandregustavo870-afterthekeyB` publicada com estes commits
- [ ] PR em rascunho para `main`, sem mesclar, descrição com links das issues
- [ ] CI `n3-ci` verde no PR
- [ ] Tag `n3-entrega` criada no commit final
- [ ] Mensagem de entrega enviada antes de 14/12/2026 às 14h
- [ ] Vídeo de 5–8 min gravado a partir do roteiro do relatório
