-- N3 MathLume — dados sintéticos para testes locais / branch Neon n3-testes.
-- NÃO executar no banco de produção. Senha de todos os usuários: TesteN3!2026
-- pgcrypto gera hashes bcrypt para os usuários sintéticos; use somente em banco descartável.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO usuarios (id, usuario, email, senha_hash, papel, perfil_id)
SELECT
  'n3seed' || lpad(g.n::text, 10, '0'),
  'n3_teste_' || g.n,
  'n3_teste_' || g.n || '@example.test',
  crypt('TesteN3!2026', gen_salt('bf', 10)),
  CASE WHEN g.n = 1 THEN 'admin' ELSE 'usuario' END,
  (SELECT id FROM perfis WHERE nome =
    CASE WHEN g.n = 1 THEN 'administrador'
         WHEN g.n BETWEEN 2 AND 4 THEN 'operador'
         ELSE 'visitante' END)
FROM generate_series(1, 20) AS g(n)
ON CONFLICT (id) DO UPDATE SET senha_hash = EXCLUDED.senha_hash;

INSERT INTO pontuacoes
  (id, usuario_id, pontos, nivel, combo_max, acertos, modo, dificuldade, venceu, erros, duracao_seg, criado_em)
SELECT
  'n3score' || lpad(g.n::text, 9, '0'),
  'n3seed' || lpad(((g.n - 1) % 20 + 1)::text, 10, '0'),
  (g.n * 37) % (((g.n % 15) + 3) * 60 + 1),
  (g.n % 12) + 1,
  (g.n % ((g.n % 15) + 4)),
  (g.n % 15) + 3,
  CASE WHEN g.n % 2 = 0 THEN 'finito' ELSE 'infinito' END,
  CASE WHEN g.n % 3 = 0 THEN 'dificil'
       WHEN g.n % 3 = 1 THEN 'facil' ELSE 'medio' END,
  (g.n % 4 = 0),
  g.n % 5,
  45 + (g.n * 13),
  now() - (g.n || ' hours')::interval
FROM generate_series(1, 20) AS g(n)
ON CONFLICT (id) DO NOTHING;

-- IDs fixos tornam a carga repetível; os eventos são identificados como dados de teste.
INSERT INTO auditoria
  (id, ator_id, acao, entidade, entidade_id, ocorrido_em, ip, dados_antes, dados_depois)
SELECT
  900000 + g.n,
  'n3seed' || lpad(((g.n - 1) % 10 + 1)::text, 10, '0'),
  CASE WHEN g.n % 3 = 0 THEN 'usuario:alterar'
       WHEN g.n % 3 = 1 THEN 'login:sucesso'
       ELSE 'pontuacao:criar' END,
  'n3_seed',
  'registro-' || g.n,
  now() - (g.n || ' minutes')::interval,
  ('192.0.2.' || ((g.n - 1) % 254 + 1))::inet,
  jsonb_build_object('estado', 'anterior', 'sequencia', g.n),
  jsonb_build_object('estado', 'novo', 'sequencia', g.n)
FROM generate_series(1, 30) AS g(n)
ON CONFLICT (id) DO NOTHING;

-- Massa adicional para avaliar a consulta com 10 mil eventos de auditoria.
INSERT INTO auditoria
  (id, ator_id, acao, entidade, entidade_id, ocorrido_em, ip, dados_antes, dados_depois)
SELECT
  910000 + g.n,
  'n3seed' || lpad(((g.n - 1) % 10 + 1)::text, 10, '0'),
  'auditoria:benchmark',
  'n3_benchmark',
  'benchmark-' || g.n,
  now() - (g.n || ' seconds')::interval,
  ('198.51.100.' || ((g.n - 1) % 254 + 1))::inet,
  jsonb_build_object('sequencia', g.n),
  jsonb_build_object('processado', true)
FROM generate_series(1, 10000) AS g(n)
ON CONFLICT (id) DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('auditoria', 'id'),
  GREATEST(COALESCE((SELECT max(id) FROM auditoria), 1), 1),
  true
);

COMMIT;
