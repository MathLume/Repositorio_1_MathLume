# Rascunhos para autorrevisão da Pull Request #132

O PDF exige pelo menos três comentários de autorrevisão na própria PR. Cada comentário deve registrar uma decisão, a alternativa descartada e o motivo. Leia, confirme que representa suas decisões e publique cada comentário separadamente na conversa da PR.

## Comentário 1 — modelo de perfis e permissões

**Decisão:** manter perfis, permissões e a associação entre eles em tabelas relacionais próprias, com autorização verificada no backend.

**Alternativa descartada:** guardar a lista de permissões diretamente em cada usuário ou controlar acesso apenas escondendo opções na interface.

**Motivo:** a relação N:N evita duplicação, facilita manutenção da matriz e impede que uma chamada direta à API ignore as regras da interface.

## Comentário 2 — auditoria transacional

**Decisão:** gravar o evento de auditoria na mesma transação PostgreSQL da operação sensível.

**Alternativa descartada:** gravar a auditoria depois de confirmar a alteração principal, em uma operação independente.

**Motivo:** se a gravação da auditoria falhar, a transação também desfaz a alteração. Assim, não fica uma mudança sensível sem rastreabilidade.

## Comentário 3 — recuperação da Variante B

**Decisão:** gerar token aleatório, persistir somente o hash SHA-256, limitar a validade a 30 minutos e invalidar após o primeiro uso.

**Alternativa descartada:** armazenar o token em texto puro ou permitir que o mesmo token seja usado mais de uma vez.

**Motivo:** o hash reduz o impacto de uma exposição do banco, enquanto a expiração e o uso único limitam a janela de abuso. A troca de senha também invalida sessões anteriores e gera auditoria.
