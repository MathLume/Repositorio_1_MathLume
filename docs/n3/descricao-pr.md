# Descrição sugerida da Pull Request N3

**Título:** N3 — implementar RBAC, auditoria e recuperação de senha (Variante B)

**Base:** `main`  
**Origem:** `n3/Mariazzy13cstos`  
**Estado desejado:** Draft / Open — não mesclar.

## Resumo

Implementa o módulo N3 do MathLume sobre a EP validada `usuarios`, com perfis, permissões, CRUD, exclusão lógica, restauração, trilha de auditoria e recuperação de senha da Variante B.

## Alterações principais

- Perfis relacionais: administrador, operador e visitante.
- Matriz oficial aplicada no backend:
  - Visitante: listar e visualizar.
  - Operador: listar, visualizar, criar e editar apenas o próprio registro.
  - Administrador: todas as ações.
- Cadastro e atualização com validação; senhas armazenadas com bcrypt (custo 12 sobre pré-hash SHA-256), com migração gradual de hashes legados; exclusão lógica revoga sessões e tokens; restauração preserva o histórico.
- Auditoria transacional para criação, alteração, exclusão, restauração, login e redefinição de senha.
- Consulta paginada, filtros por período/ator/ação e exportação CSV com mascaramento e proteção contra fórmulas.
- Variante B: token aleatório de 32 bytes, persistência somente do hash SHA-256, expiração em 30 minutos, uso único e invalidação de sessões.
- Migrations 001/002 com UP/DOWN, seed sintético executado por `seed-n3.js`, com 20 usuários e hashes bcryptjs, índices e consultas analíticas.

## Decisões técnicas

1. Manter `usuarios.papel` temporariamente por compatibilidade enquanto `usuarios.perfil_id` passa a ser a referência normalizada.
2. Gravar auditoria na mesma transação da operação sensível, para que falha de log reverta a alteração.
3. Persistir somente o hash do token de recuperação, com validade de 30 minutos e uso único.

Detalhes: `docs/n3/decisoes-tecnicas.md`.

## Validação

- Testes unitários, integração PostgreSQL e HTTP.
- Cobertura mínima de 70% para `db.js`, `validacoes.js` e `seguranca.js`.
- EXPLAIN antes/depois com 10 mil eventos.
- Verificação de migrations DOWN/UP.
- Gitleaks e `npm audit`.

## Riscos e limitações conhecidas

- O envio de e-mail de recuperação está simulado no ambiente acadêmico.
- A coluna legada `papel` será removida após migração dos consumidores.
- O seed é sintético, usa `seed-n3.js` e bcryptjs com custo 12, e não deve ser executado em produção.

## Checklist de revisão

- [x] CI verde no último commit (64 testes, cobertura, rollback, Gitleaks e npm audit).
- [ ] Conferir diff final e migrations.
- [x] Gitleaks não encontrou segredos no histórico; revisão humana do diff continua recomendada.
- [ ] PR permanece aberta e sem merge.
- [ ] Tag `n3-entrega` criada no último commit antes da entrega final.
