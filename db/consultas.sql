-- Consultas N3 (Parte B). Rodar depois de 001_n3_up.sql e seed.sql.

-- 1) JOIN de 3 tabelas: jogador, perfil e partidas.
SELECT u.usuario, p.nome AS perfil, pt.pontos, pt.modo, pt.dificuldade
FROM usuarios u
JOIN perfis p ON p.id = u.perfil_id
JOIN pontuacoes pt ON pt.usuario_id = u.id
WHERE pt.excluido_em IS NULL
ORDER BY pt.pontos DESC
LIMIT 20;

-- 2) GROUP BY + HAVING: jogadores com mais de 1 partida.
SELECT u.usuario, count(*) AS partidas, max(pt.pontos) AS recorde
FROM usuarios u
JOIN pontuacoes pt ON pt.usuario_id = u.id
WHERE pt.excluido_em IS NULL
GROUP BY u.usuario
HAVING count(*) > 1
ORDER BY recorde DESC;

-- 3) CTE + ROW_NUMBER: melhor partida de cada jogador.
WITH ranking AS (
  SELECT u.usuario, pt.pontos, pt.modo, pt.dificuldade,
         ROW_NUMBER() OVER (PARTITION BY u.id ORDER BY pt.pontos DESC) AS posicao
  FROM usuarios u
  JOIN pontuacoes pt ON pt.usuario_id = u.id
  WHERE pt.excluido_em IS NULL
)
SELECT usuario, pontos, modo, dificuldade
FROM ranking
WHERE posicao = 1
ORDER BY pontos DESC;

-- EXPLAIN dos 3 indices de auditoria (1 frase por indice no relatorio).
EXPLAIN (ANALYZE)
SELECT * FROM auditoria
WHERE criado_em >= now() - interval '7 days'
ORDER BY criado_em DESC;

EXPLAIN (ANALYZE)
SELECT * FROM auditoria
WHERE usuario_id = 'seed-u02'
ORDER BY criado_em DESC;

EXPLAIN (ANALYZE)
SELECT * FROM auditoria
WHERE tabela = 'pontuacoes' AND acao = 'criar';

-- Prova de ROLLBACK: muda, registra na auditoria e desfaz tudo.
-- Rodar o bloco inteiro de uma vez; o ultimo SELECT tem que mostrar
-- o mesmo pontos do primeiro.
SELECT id, pontos FROM pontuacoes WHERE id = 'seed-p01';

BEGIN;
UPDATE pontuacoes SET pontos = pontos + 999 WHERE id = 'seed-p01';
INSERT INTO auditoria (usuario_id, tabela, registro_id, acao, antes, depois)
VALUES ('seed-u02', 'pontuacoes', 'seed-p01', 'atualizar',
        '{"pontos": "antes"}'::jsonb, '{"pontos": "antes + 999"}'::jsonb);
SELECT id, pontos FROM pontuacoes WHERE id = 'seed-p01';
ROLLBACK;

SELECT id, pontos FROM pontuacoes WHERE id = 'seed-p01';
