# DER — MathLume N3

O diagrama representa as entidades existentes e as novas entidades do módulo N3.

```mermaid
erDiagram
  PERFIS ||--o{ USUARIOS : classifica
  PERFIS ||--o{ PERFIL_PERMISSOES : possui
  PERMISSOES ||--o{ PERFIL_PERMISSOES : concede
  USUARIOS ||--o{ PONTUACOES : registra
  USUARIOS ||--o{ SESSOES : autentica
  USUARIOS ||--o{ RECUPERACAO_SENHAS : solicita
  USUARIOS o|--o{ AUDITORIA : pratica

  USUARIOS {
    varchar id PK
    varchar usuario
    varchar email
    text senha_hash
    varchar papel
    bigint perfil_id FK
    timestamptz excluido_em
    timestamptz criado_em
  }
  PERFIS {
    bigint id PK
    varchar nome UK
    text descricao
  }
  PERMISSOES {
    bigint id PK
    varchar codigo UK
    text descricao
  }
  PERFIL_PERMISSOES {
    bigint perfil_id PK, FK
    bigint permissao_id PK, FK
  }
  PONTUACOES {
    varchar id PK
    varchar usuario_id FK
    integer pontos
    integer nivel
    integer combo_max
    integer acertos
    varchar modo
    varchar dificuldade
    boolean venceu
    timestamptz criado_em
  }
  AUDITORIA {
    bigint id PK
    varchar ator_id FK
    varchar acao
    varchar entidade
    varchar entidade_id
    timestamptz ocorrido_em
    inet ip
    jsonb dados_antes
    jsonb dados_depois
  }
  SESSOES {
    char token_hash PK
    varchar usuario_id FK
    timestamptz expira_em
  }
  RECUPERACAO_SENHAS {
    bigint id PK
    varchar usuario_id FK
    char token_hash UK
    timestamptz expira_em
    timestamptz utilizado_em
    timestamptz criado_em
  }
```

## Normalização e decisões

- `perfil_permissoes` resolve a relação N:N entre perfis e permissões, com chave primária composta.
- `auditoria` mantém os dados anteriores e posteriores em JSONB para registrar mudanças sem duplicar colunas de cada entidade.
- `pontuacoes`, `sessoes` e `recuperacao_senhas` mantêm suas relações por chaves estrangeiras para `usuarios`.
- A coluna legada `usuarios.papel` foi mantida temporariamente para compatibilidade com telas e rotas antigas. A nova referência normalizada é `usuarios.perfil_id`; a coluna legada deverá ser removida após a migração completa dos consumidores da API.
- Tokens de sessão e recuperação são armazenados apenas como hash. O token de recuperação em texto puro existe somente durante a resposta de geração e na simulação de entrega em ambiente de desenvolvimento.
