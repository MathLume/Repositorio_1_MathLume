# N3 — Parte B: modelagem e banco de dados

**Aluno:** Alexandre Gustavo de Assunção da Silva — matrícula 6821
**EP (proposta, aguardando confirmação do professor):** `usuarios` ·
**EP2:** `pontuacoes` · **Variante A:** bloqueio temporário de login

## 1. O que mudou no banco

Arquivos:

- `db/migrations/001_n3_up.sql` — sobe o módulo (transação, idempotente).
- `db/migrations/001_n3_down.sql` — desfaz o UP (reversível).
- `db/seed_n3.sql` — seed de exemplo para demonstração local.
- `MathLume/Backend/schema.sql` — mesmo conteúdo do UP em versão idempotente,
  executado pelo servidor na inicialização para bancos existentes ganharem
  as tabelas/colunas novas sem apagar dados.

Mudanças:

| Objeto | Mudança | Motivo |
|---|---|---|
| `usuarios.papel` | `CHECK` passa a aceitar `admin`, `usuario`, `visitante` | RF2: três perfis |
| `usuarios.deleted_at` | nova coluna `TIMESTAMPTZ` | RF3: exclusão lógica + restauração |
| `usuarios.falhas_login` | nova coluna `INTEGER DEFAULT 0` | Variante A: contador da janela |
| `usuarios.falhas_janela_inicio` | nova coluna `TIMESTAMPTZ` | Variante A: início da janela de 10 min |
| `usuarios.bloqueado_ate` | nova coluna `TIMESTAMPTZ` | Variante A: fim do bloqueio de 15 min |
| `perfis`, `permissoes`, `perfil_permissoes` | tabelas novas + seed da matriz | modelo de perfis/permissões |
| `auditoria` | tabela nova | RF4: trilha de auditoria |
| índices novos | ver seção 3 | RF5: consulta rápida com 10 mil registros |

A matriz executável fica em `MathLume/Backend/n3.js` (testável sem banco);
as tabelas `perfis/permissoes/perfil_permissoes` são o modelo relacional e o
seed espelha exatamente aquela matriz (16 pares perfil×permissão).

## 2. DER

```mermaid
erDiagram
    USUARIOS ||--o{ PONTUACOES : "possui (EP2)"
    USUARIOS ||--o{ SESSOES : "abre"
    USUARIOS ||--o{ AUDITORIA : "é ator de"
    PERFIS ||--o{ PERFIL_PERMISSOES : "tem"
    PERMISSOES ||--o{ PERFIL_PERMISSOES : "está em"

    USUARIOS {
        varchar id PK
        varchar usuario UK "lower(usuario) único"
        varchar email UK "lower(email) único"
        text senha_hash "scrypt + sal"
        varchar papel "admin|usuario|visitante"
        int lumes
        timestamptz criado_em
        timestamptz deleted_at "exclusão lógica (N3)"
        int falhas_login "Variante A"
        timestamptz falhas_janela_inicio "Variante A"
        timestamptz bloqueado_ate "Variante A"
    }
    PONTUACOES {
        varchar id PK
        varchar usuario_id FK
        int pontos
        int nivel
        int combo_max
        int acertos
        int erros
        int duracao_seg
        varchar modo
        varchar dificuldade
        boolean venceu
        timestamptz criado_em
    }
    SESSOES {
        char token_hash PK "SHA-256 do token"
        varchar usuario_id FK
        timestamptz expira_em
    }
    AUDITORIA {
        bigint id PK
        varchar ator_id FK "ON DELETE SET NULL"
        varchar ator_usuario "foto do nome"
        varchar acao
        varchar entidade
        varchar entidade_id
        varchar ip
        jsonb valores_antes
        jsonb valores_depois
        timestamptz criado_em
    }
    PERFIS {
        varchar nome PK
        text descricao
    }
    PERMISSOES {
        varchar codigo PK
        text descricao
    }
    PERFIL_PERMISSOES {
        varchar perfil PK,FK
        varchar permissao PK,FK
    }
```

Decisões de modelagem:

- **Exclusão lógica em vez de `DELETE`:** `deleted_at` preserva pontuações,
  auditoria e a possibilidade de restaurar. Conta excluída não loga, perde as
  sessões e sai do ranking e das listagens (salvo `incluirExcluidos=1` do admin).
  Nome/e-mail continuam reservados pelos índices únicos existentes.
- **Auditoria desacoplada:** `ator_id` com `ON DELETE SET NULL` e
  `ator_usuario` como foto do nome: mesmo se uma conta for apagada de verdade
  um dia, a trilha continua legível. `valores_antes/depois` em `JSONB`
  sanitizados (sem senha/hash/token).
- **Bloqueio na própria conta:** contador + janela + fim do bloqueio em
  `usuarios`, atualizados numa transação com `SELECT ... FOR UPDATE`
  (`registrarFalhaLogin` em `db.js`), para falhas simultâneas não se perderem.

## 3. Índices novos e EXPLAIN

Índices criados (além dos que já existiam):

```sql
CREATE INDEX auditoria_criado_idx       ON auditoria (criado_em DESC, id DESC);
CREATE INDEX auditoria_ator_criado_idx  ON auditoria (ator_id, criado_em DESC, id DESC);
CREATE INDEX auditoria_acao_criado_idx  ON auditoria (acao, criado_em DESC, id DESC);
CREATE INDEX pontuacoes_usuario_criado_idx ON pontuacoes (usuario_id, criado_em DESC);
CREATE INDEX usuarios_deleted_idx ON usuarios (deleted_at) WHERE deleted_at IS NOT NULL;
```

Consultas de conferência (rodar no SQL Editor do Neon ou via `psql`):

```sql
EXPLAIN SELECT * FROM auditoria
 WHERE acao = 'login' ORDER BY criado_em DESC, id DESC LIMIT 20;
-- esperado: Index Scan usando auditoria_acao_criado_idx

EXPLAIN SELECT * FROM auditoria
 WHERE ator_id = '<id-do-usuario>' ORDER BY criado_em DESC, id DESC LIMIT 20;
-- esperado: Index Scan usando auditoria_ator_criado_idx

EXPLAIN SELECT * FROM pontuacoes
 WHERE usuario_id = '<id-do-usuario>' ORDER BY criado_em DESC LIMIT 50;
-- esperado: Index Scan usando pontuacoes_usuario_criado_idx
```

Validação feita nesta entrega: as migrations e o `schema.sql` foram
executados de verdade num PostgreSQL embutido (PGlite, fora do repositório):
`schema.sql` duas vezes seguidas (idempotência), seed, `down` (visitante
volta a `usuario`), `up` duas vezes e `EXPLAIN` confirmando
`Index Scan using auditoria_acao_criado_idx`. A medição de desempenho no
Neon de produção depende de `DATABASE_URL` e fica para a demonstração
(ver Parte E/relatório); localmente, com 10 mil registros gerados pelo
script de carga, a consulta paginada filtrada teve mediana de 9,8 ms.

## 4. Três consultas de exemplo

```sql
-- 1) Últimas ações de um ator (página de 20 da consulta de auditoria)
SELECT id, criado_em, ator_usuario, acao, entidade, entidade_id
  FROM auditoria
 WHERE ator_id = $1
 ORDER BY criado_em DESC, id DESC
 LIMIT 20 OFFSET 0;

-- 2) Falhas e bloqueios de login nas últimas 24 h
SELECT date_trunc('hour', criado_em) AS hora, acao, count(*) AS total
  FROM auditoria
 WHERE acao IN ('falha_login', 'bloqueio')
   AND criado_em >= now() - interval '24 hours'
 GROUP BY hora, acao
 ORDER BY hora DESC;

-- 3) Matriz de permissões a partir do modelo relacional
SELECT pp.perfil, pp.permissao
  FROM perfil_permissoes pp
 ORDER BY pp.perfil, pp.permissao;
```

## 5. ROLLBACK demonstrado

Duas reversões diferentes:

1. **Transação abortada** (nada fica gravado):

```sql
BEGIN;
INSERT INTO auditoria (acao, entidade) VALUES ('login', 'usuarios');
ROLLBACK;
-- SELECT seguinte não encontra o registro inserido acima.
```

2. **Migration reversível:** `db/migrations/001_n3_down.sql` desfaz o UP
   inteiro (índices, `auditoria`, modelo de perfis/permissões, colunas novas
   e a restrição de papel, convertendo `visitante` de volta para `usuario`).
   Foi executado na validação local e o `up` foi reaplicado em seguida sem
   erro. **Cuidado:** o DOWN apaga a trilha de auditoria — usar só em branch
   de teste do Neon, nunca em produção sem backup.

## 6. Seed

`db/seed_n3.sql` (opcional, demonstração): garante perfis/permissões, cria um
usuário `visitante.exemplo` já excluído logicamente (para demonstrar
listagem com excluídos e restauração) e dois registros de auditoria
fictícios. Não cria conta com senha conhecida.
