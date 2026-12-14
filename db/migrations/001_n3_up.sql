-- Migration N3 (subida): perfis, permissoes, auditoria e bloqueio de login.
BEGIN;

CREATE TABLE perfis (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE CHECK (nome IN ('admin', 'usuario', 'visitante')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permissoes (
  id SERIAL PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL
);

CREATE TABLE perfil_permissoes (
  perfil_id INTEGER NOT NULL REFERENCES perfis(id) ON DELETE CASCADE,
  permissao_id INTEGER NOT NULL REFERENCES permissoes(id) ON DELETE CASCADE,
  PRIMARY KEY (perfil_id, permissao_id)
);

CREATE TABLE auditoria (
  id BIGSERIAL PRIMARY KEY,
  usuario_id VARCHAR(16) REFERENCES usuarios(id) ON DELETE SET NULL,
  tabela TEXT NOT NULL,
  registro_id VARCHAR(16),
  acao TEXT NOT NULL CHECK (acao IN ('criar', 'atualizar', 'excluir', 'restaurar', 'login_falha', 'login_bloqueio')),
  antes JSONB,
  depois JSONB,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bloqueios_login (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  falhas INTEGER NOT NULL DEFAULT 0 CHECK (falhas >= 0),
  primeira_falha_em TIMESTAMPTZ,
  bloqueado_ate TIMESTAMPTZ,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO perfis (nome) VALUES ('admin'), ('usuario'), ('visitante')
ON CONFLICT (nome) DO NOTHING;

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perfil_id INTEGER REFERENCES perfis(id);

UPDATE usuarios u
SET perfil_id = p.id
FROM perfis p
WHERE u.perfil_id IS NULL
  AND p.nome = CASE WHEN u.papel = 'admin' THEN 'admin' ELSE 'usuario' END;

ALTER TABLE pontuacoes ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_auditoria_criado_em ON auditoria (criado_em);
CREATE INDEX IF NOT EXISTS idx_auditoria_usuario_criado ON auditoria (usuario_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_auditoria_tabela_acao ON auditoria (tabela, acao);

COMMIT;