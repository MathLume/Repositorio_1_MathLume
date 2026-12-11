-- Consultas N3 — PostgreSQL
-- EP validada: usuarios. EP2: pontuacoes.
-- 1) JOIN de 4 tabelas: auditoria, ator, perfil do ator e usuário/EP afetado.
SELECT
  a.id,
  a.ocorrido_em AT TIME ZONE 'UTC' AS ocorrido_em_utc,
  ator.usuario AS ator,
  perfil.nome AS perfil_ator,
  afetado.usuario AS ep_afetada,
  a.acao,
  a.entidade,
  a.entidade_id,
  a.dados_antes,
  a.dados_depois
FROM auditoria a
LEFT JOIN usuarios ator ON ator.id = a.ator_id
LEFT JOIN perfis perfil ON perfil.id = ator.perfil_id
LEFT JOIN usuarios afetado
  ON a.entidade = 'usuarios'
 AND afetado.id = a.entidade_id
WHERE a.ocorrido_em >= $1::timestamptz
  AND a.ocorrido_em < $2::timestamptz
ORDER BY a.ocorrido_em DESC
LIMIT 20;

-- 2) GROUP BY / HAVING: usuários com mais de 2 alterações da EP no mesmo dia UTC.
SELECT
  a.ator_id,
  COALESCE(u.usuario, '[ator removido]') AS ator,
  (a.ocorrido_em AT TIME ZONE 'UTC')::date AS dia_utc,
  count(*) AS total_alteracoes
FROM auditoria a
LEFT JOIN usuarios u ON u.id = a.ator_id
WHERE a.entidade = 'usuarios'
  AND a.acao IN ('usuario:criar', 'usuario:alterar', 'usuario:excluir', 'usuario:restaurar')
GROUP BY a.ator_id, u.usuario, (a.ocorrido_em AT TIME ZONE 'UTC')::date
HAVING count(*) > 2
ORDER BY total_alteracoes DESC, dia_utc DESC, ator;

-- 3) CTE + função de janela: ranking dos perfis por volume de ações nos últimos 7 dias.
WITH atividade_perfil AS (
  SELECT
    p.id AS perfil_id,
    p.nome AS perfil,
    count(*) AS total_acoes,
    max(a.ocorrido_em) AS ultima_acao
  FROM auditoria a
  JOIN usuarios u ON u.id = a.ator_id
  JOIN perfis p ON p.id = u.perfil_id
  WHERE a.ocorrido_em >= now() - interval '7 days'
  GROUP BY p.id, p.nome
),
classificacao AS (
  SELECT
    perfil_id,
    perfil,
    total_acoes,
    ultima_acao,
    RANK() OVER (ORDER BY total_acoes DESC, ultima_acao DESC) AS posicao
  FROM atividade_perfil
)
SELECT posicao, perfil, total_acoes, ultima_acao
FROM classificacao
ORDER BY posicao, perfil;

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
