-- ==========================================================
-- N3 — seed de exemplo (opcional, para demonstração local)
-- Rode DEPOIS de 001_n3_up.sql, numa branch de teste do Neon.
-- Não cria conta com senha conhecida: o usuário visitante de
-- exemplo nasce excluído logicamente só para demonstrar a
-- restauração, e os registros de auditoria são fictícios.
-- ==========================================================

BEGIN;

-- Garante o modelo de perfis/permissões mesmo se o seed rodar
-- sozinho depois do schema.sql do servidor.
INSERT INTO perfis (nome, descricao) VALUES
  ('admin', 'Administra usuários, papéis, pontuações e auditoria'),
  ('usuario', 'Joga e gerencia a si mesmo'),
  ('visitante', 'Acesso mínimo')
ON CONFLICT (nome) DO NOTHING;

-- Usuário de exemplo já excluído logicamente (para testar
-- GET /api/usuarios?incluirExcluidos=1 e a restauração).
-- senha_hash fictício no formato sal:hash; não corresponde a
-- nenhuma senha conhecida e a conta não consegue logar.
INSERT INTO usuarios (id, usuario, email, senha_hash, papel, deleted_at)
VALUES ('n3exemplo00001', 'visitante.exemplo', 'visitante.exemplo@mathlume.local',
        'seed:0000000000000000000000000000000000000000000000000000000000000000',
        'visitante', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO auditoria (ator_id, ator_usuario, acao, entidade, entidade_id, ip, valores_antes, valores_depois)
VALUES
  (NULL, 'seed', 'criacao', 'usuarios', 'n3exemplo00001', '127.0.0.1', NULL,
   '{"usuario":"visitante.exemplo","papel":"visitante"}'::jsonb),
  (NULL, 'seed', 'exclusao', 'usuarios', 'n3exemplo00001', '127.0.0.1',
   '{"deleted_at":null}'::jsonb, '{"deleted_at":"seed"}'::jsonb);

COMMIT;
