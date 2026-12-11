-- Consultas N3 — PostgreSQL
-- 1) JOIN de quatro tabelas: eventos, ator, perfil e entidade registrada.
SELECT
  a.id,
  a.ocorrido_em,
  u.usuario AS ator,
  p.nome AS perfil,
  a.acao,
  a.entidade,
  a.entidade_id,
  a.dados_antes,
  a.dados_depois
FROM auditoria a
LEFT JOIN usuarios u ON u.id = a.ator_id
LEFT JOIN perfis p ON p.id = u.perfil_id
WHERE a.ocorrido_em >= $1::timestamptz
  AND a.ocorrido_em < $2::timestamptz
ORDER BY a.ocorrido_em DESC
LIMIT 20;

-- 2) GROUP BY / HAVING: ações com volume relevante por usuário.
SELECT
  a.ator_id,
  COALESCE(u.usuario, '[ator removido]') AS ator,
  a.acao,
  count(*) AS total_eventos
FROM auditoria a
LEFT JOIN usuarios u ON u.id = a.ator_id
GROUP BY a.ator_id, u.usuario, a.acao
HAVING count(*) >= 2
ORDER BY total_eventos DESC, ator, a.acao;

-- 3) CTE + função de janela: ranking de usuários por atividade auditada.
WITH atividade AS (
  SELECT
    a.ator_id,
    count(*) AS total_eventos,
    max(a.ocorrido_em) AS ultimo_evento
  FROM auditoria a
  WHERE a.ocorrido_em >= now() - interval '30 days'
  GROUP BY a.ator_id
),
classificacao AS (
  SELECT
    ator_id,
    total_eventos,
    ultimo_evento,
    ROW_NUMBER() OVER (
      ORDER BY total_eventos DESC, ultimo_evento DESC NULLS LAST
    ) AS posicao
  FROM atividade
)
SELECT c.posicao, u.usuario, c.total_eventos, c.ultimo_evento
FROM classificacao c
LEFT JOIN usuarios u ON u.id = c.ator_id
ORDER BY c.posicao;

-- 4) Plano de execução para consulta por período (registrar saída antes/depois).
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ator_id, acao, entidade, ocorrido_em
FROM auditoria
WHERE ocorrido_em >= now() - interval '7 days'
ORDER BY ocorrido_em DESC
LIMIT 100;

-- 5) Plano de execução para filtro combinado por usuário e ação.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, ocorrido_em, acao, entidade, entidade_id
FROM auditoria
WHERE ator_id = $1
  AND acao = $2
ORDER BY ocorrido_em DESC
LIMIT 100;
