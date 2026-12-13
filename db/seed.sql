-- Seed N3: perfis/permissoes, usuarios, pontuacoes e auditoria de exemplo.
BEGIN;

INSERT INTO perfis (nome) VALUES ('admin'), ('usuario'), ('visitante')
ON CONFLICT (nome) DO NOTHING;

INSERT INTO permissoes (codigo, descricao) VALUES
  ('ler_pontuacoes', 'Ver pontuacoes e ranking'),
  ('criar_pontuacao', 'Registrar uma partida'),
  ('editar_pontuacao', 'Editar uma partida'),
  ('excluir_pontuacao', 'Excluir logicamente uma partida'),
  ('restaurar_pontuacao', 'Restaurar partida excluida'),
  ('ver_auditoria', 'Consultar a trilha de auditoria'),
  ('gerenciar_perfis', 'Gerenciar perfis e permissoes')
ON CONFLICT (codigo) DO NOTHING;

-- Matriz: admin pode tudo; usuario le/cria/edita; visitante so le.
INSERT INTO perfil_permissoes (perfil_id, permissao_id)
SELECT p.id, pm.id
FROM perfis p
JOIN permissoes pm ON
  p.nome = 'admin'
  OR (p.nome = 'usuario' AND pm.codigo IN ('ler_pontuacoes', 'criar_pontuacao', 'editar_pontuacao'))
  OR (p.nome = 'visitante' AND pm.codigo = 'ler_pontuacoes')
ON CONFLICT DO NOTHING;

INSERT INTO usuarios (id, usuario, email, senha_hash, papel, perfil_id)
SELECT v.id, v.usuario, v.email, 'hash-de-exemplo-seed-sem-login', v.papel, p.id
FROM (VALUES
  ('seed-u01', 'seed_admin',     'seed_admin@exemplo.local',     'admin',   'admin'),
  ('seed-u02', 'seed_ana',       'seed_ana@exemplo.local',       'usuario', 'usuario'),
  ('seed-u03', 'seed_bruno',     'seed_bruno@exemplo.local',     'usuario', 'usuario'),
  ('seed-u04', 'seed_carla',     'seed_carla@exemplo.local',     'usuario', 'usuario'),
  ('seed-u05', 'seed_diego',     'seed_diego@exemplo.local',     'usuario', 'usuario'),
  ('seed-u06', 'seed_elisa',     'seed_elisa@exemplo.local',     'usuario', 'usuario'),
  ('seed-u07', 'seed_fabio',     'seed_fabio@exemplo.local',     'usuario', 'usuario'),
  ('seed-u08', 'seed_gabi',      'seed_gabi@exemplo.local',      'usuario', 'usuario'),
  ('seed-u09', 'seed_heitor',    'seed_heitor@exemplo.local',    'usuario', 'usuario'),
  ('seed-u10', 'seed_ines',      'seed_ines@exemplo.local',      'usuario', 'usuario'),
  ('seed-u11', 'seed_joao',      'seed_joao@exemplo.local',      'usuario', 'usuario'),
  ('seed-u12', 'seed_visitante', 'seed_visitante@exemplo.local', 'usuario', 'visitante')
) AS v(id, usuario, email, papel, perfil)
JOIN perfis p ON p.nome = v.perfil
ON CONFLICT DO NOTHING;

-- 24 partidas ligadas aos usuarios seed-u02..seed-u11.
INSERT INTO pontuacoes
  (id, usuario_id, pontos, nivel, combo_max, acertos, erros,
   modo, dificuldade, venceu, duracao_seg, criado_em)
SELECT
  'seed-p' || lpad(g::text, 2, '0'),
  'seed-u' || lpad(((g - 1) % 10 + 2)::text, 2, '0'),
  100 + (g * 37) % 900,
  1 + g % 10,
  g % 12,
  5 + g % 20,
  g % 7,
  CASE WHEN g % 2 = 0 THEN 'finito' ELSE 'infinito' END,
  (ARRAY['facil', 'medio', 'dificil'])[1 + (g - 1) % 3],
  g % 3 <> 0,
  60 + g * 5,
  now() - (g || ' hours')::interval
FROM generate_series(1, 24) AS g
WHERE NOT EXISTS (SELECT 1 FROM pontuacoes WHERE id LIKE 'seed-p%');

-- 36 registros de auditoria coerentes com as partidas acima.
INSERT INTO auditoria
  (usuario_id, tabela, registro_id, acao, antes, depois, criado_em)
SELECT
  'seed-u' || lpad(((g - 1) % 10 + 2)::text, 2, '0'),
  'pontuacoes',
  'seed-p' || lpad(((g - 1) % 24 + 1)::text, 2, '0'),
  (ARRAY['criar', 'atualizar', 'excluir', 'restaurar'])[1 + (g - 1) % 4],
  jsonb_build_object('pontos', 100 + g),
  jsonb_build_object('pontos', 100 + g + 10),
  now() - (g || ' hours')::interval
FROM generate_series(1, 36) AS g
WHERE NOT EXISTS (
  SELECT 1 FROM auditoria WHERE tabela = 'pontuacoes' AND registro_id LIKE 'seed-p%'
);

COMMIT;

-- Conferencia (esperado: 12 usuarios seed, 24 pontuacoes seed, 36 auditorias seed):
SELECT
  (SELECT count(*) FROM usuarios WHERE id LIKE 'seed-u%') AS usuarios_seed,
  (SELECT count(*) FROM pontuacoes WHERE id LIKE 'seed-p%') AS pontuacoes_seed,
  (SELECT count(*) FROM auditoria WHERE registro_id LIKE 'seed-p%') AS auditoria_seed;
