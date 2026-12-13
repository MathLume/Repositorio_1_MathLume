# Decisões técnicas N3

Este registro resume as decisões que devem constar na descrição da Pull Request.

## 1. RBAC relacional com compatibilidade temporária

**Decisão:** adicionar `perfis`, `permissoes` e `perfil_permissoes`, relacionando `usuarios.perfil_id`, sem remover imediatamente a coluna legada `usuarios.papel`.

**Motivo:** a API e telas existentes ainda consultam `papel`. A manutenção temporária evita uma quebra ampla durante a entrega; o DER documenta a redundância transitória e a remoção futura após migração dos consumidores.

## 2. Auditoria na mesma transação da operação

**Decisão:** criação, alteração, exclusão lógica, restauração e redefinição de senha gravam o evento de auditoria na mesma transação PostgreSQL da mudança principal.

**Motivo:** se a auditoria falhar, a operação também sofre rollback. Isso evita alterações sensíveis sem rastreabilidade. O teste de integração força erro no campo IP para demonstrar o rollback.

## 3. Recuperação por token de uso único com hash

**Decisão:** gerar token com 32 bytes aleatórios, persistir apenas SHA-256, expirar em 30 minutos, invalidar após uso e encerrar sessões anteriores.

**Motivo:** o banco não armazena o segredo recuperável; o bloqueio da linha e a atualização de `utilizado_em` na mesma transação impedem reutilização concorrente. O envio de e-mail permanece simulado no ambiente acadêmico e não registra o token em produção.

## Decisões complementares

- Exclusão de usuário é lógica; sessões e tokens de recuperação são revogados imediatamente.
- A exportação CSV exige permissão própria, mascara e-mail/IP, redige campos secretos e neutraliza fórmulas.
- Migrations são versionadas, executadas sob advisory lock e verificadas com UP/DOWN no CI.
