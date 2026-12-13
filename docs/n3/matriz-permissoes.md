# Matriz de permissões — MathLume N3

Matriz oficial transcrita da atividade N3, aplicada à EP validada `usuarios`.

| Ação | Visitante | Operador | Administrador |
|---|---|---|---|
| Listar e ver | Sim | Sim | Sim |
| Criar | Não | Sim | Sim |
| Editar | Não | Apenas o próprio registro | Todos |
| Excluir e restaurar | Não | Não | Sim |
| Consultar auditoria | Não | Não | Sim |
| Gerenciar usuários e perfis | Não | Não | Sim |

## Mapeamento para permissões técnicas

| Código | Visitante | Operador | Administrador |
|---|---:|---:|---:|
| `usuarios:ler` | Sim | Sim | Sim |
| `pontuacoes:ler` | Sim | Sim | Sim |
| `usuarios:criar` | Não | Sim | Sim |
| `usuarios:alterar_proprio` | Não | Sim | Sim |
| `usuarios:alterar` | Não | Não | Sim |
| `usuarios:excluir` | Não | Não | Sim |
| `usuarios:restaurar` | Não | Não | Sim |
| `perfis:gerenciar` | Não | Não | Sim |
| `auditoria:ler` | Não | Não | Sim |
| `auditoria:exportar` | Não | Não | Sim |
| `pontuacoes:gerenciar` | Não | Não | Sim |
| `recuperacao:solicitar` | Sim | Sim | Sim |
| `recuperacao:redefinir` | Sim | Sim | Sim |

A migration `002_n3_matrix_up.sql` associa as permissões de leitura aos três perfis e as permissões de criação/edição própria ao Operador. O Administrador recebe o conjunto completo. A rota `PATCH /api/me` só aceita perfis com `usuarios:alterar_proprio`, e a rota administrativa de edição exige `perfis:gerenciar`.

## Rotas relacionadas

- `GET /api/usuarios` e `GET /api/usuarios/:id`: listar e visualizar dados públicos da EP, sem expor e-mail.
- `POST /api/usuarios`: criar usuário com perfil visitante; permitido ao Operador e Administrador.
- `PATCH /api/me`: editar apenas o próprio registro; permitido ao Operador e Administrador.
- `GET/POST/PATCH /api/admin/usuarios`: gerenciamento de usuários e perfis; somente Administrador.
- Exclusão lógica, restauração, consulta/exportação de auditoria e gestão da matriz: somente Administrador.

A recuperação de senha é funcionalidade da Variante B e permanece disponível para os três perfis autenticados/ativos, com resposta pública genérica para não revelar se uma conta existe.

**Exceção de onboarding:** `POST /api/cadastro` permanece como cadastro público inicial já existente na plataforma e sempre cria uma conta com perfil visitante, sem aceitar perfil enviado pelo cliente. Isso não concede a um visitante autenticado a permissão de criar registros; para isso, `POST /api/usuarios` exige `usuarios:criar` e retorna 403 para visitante.
