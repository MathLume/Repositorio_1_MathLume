-- Comparativo EXPLAIN antes/depois dos índices de auditoria.
-- Requer executar db/seed.sql antes, com pelo menos 10 mil eventos n3_benchmark.
-- A remoção dos índices fica dentro de transação e é revertida no ROLLBACK.

BEGIN;
DROP INDEX IF EXISTS auditoria_periodo_idx;
DROP INDEX IF EXISTS auditoria_ator_idx;
DROP INDEX IF EXISTS auditoria_acao_idx;
DROP INDEX IF EXISTS auditoria_entidade_idx;
DROP INDEX IF EXISTS auditoria_ator_acao_periodo_idx;

-- PLANO ANTES: sem os índices específicos de auditoria.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ocorrido_em, acao, entidade, entidade_id
FROM auditoria
WHERE ator_id = 'n3seed0000000001'
  AND acao = 'auditoria:benchmark'
  AND ocorrido_em >= now() - interval '1 day'
ORDER BY ocorrido_em DESC
LIMIT 20;

ROLLBACK;

-- PLANO DEPOIS: índices originais restaurados pelo ROLLBACK.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ocorrido_em, acao, entidade, entidade_id
FROM auditoria
WHERE ator_id = 'n3seed0000000001'
  AND acao = 'auditoria:benchmark'
  AND ocorrido_em >= now() - interval '1 day'
ORDER BY ocorrido_em DESC
LIMIT 20;

-- Comentar no relatório se o plano mudou de Seq Scan para Index Scan/Bitmap
-- e registrar Execution Time e buffers lidos em cada execução.
