-- N3 MathLume / PostgreSQL. EP: pontuacoes (partidas); EP2: usuarios.
BEGIN;
CREATE TABLE IF NOT EXISTS n3_profiles (
 id BIGSERIAL PRIMARY KEY, nome VARCHAR(20) NOT NULL UNIQUE,
 descricao VARCHAR(200) NOT NULL,
 CONSTRAINT n3_profile_name_ck CHECK (nome IN ('Administrador','Operador','Visitante'))
);
CREATE TABLE IF NOT EXISTS n3_permissions (
 id BIGSERIAL PRIMARY KEY, codigo VARCHAR(60) NOT NULL UNIQUE,
 descricao VARCHAR(200) NOT NULL
);
CREATE TABLE IF NOT EXISTS n3_profile_permissions (
 profile_id BIGINT NOT NULL REFERENCES n3_profiles(id) ON DELETE CASCADE,
 permission_id BIGINT NOT NULL REFERENCES n3_permissions(id) ON DELETE CASCADE,
 PRIMARY KEY(profile_id,permission_id)
);
CREATE TABLE IF NOT EXISTS n3_user_profiles (
 user_id VARCHAR(16) PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
 profile_id BIGINT NOT NULL REFERENCES n3_profiles(id)
);
CREATE TABLE IF NOT EXISTS n3_audit (
 id BIGSERIAL PRIMARY KEY,
 actor_user_id VARCHAR(16) REFERENCES usuarios(id) ON DELETE SET NULL,
 action VARCHAR(40) NOT NULL,
 entity_type VARCHAR(40) NOT NULL,
 entity_id VARCHAR(64),
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 ip_address VARCHAR(64),
 before_data JSONB,
 after_data JSONB,
 CONSTRAINT n3_audit_action_ck CHECK(action IN ('create','update','delete','restore','login','failed_login','login_lock','manual_unlock','password_change','version_restore'))
);
ALTER TABLE pontuacoes ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS n3_login_attempts (
 id BIGSERIAL PRIMARY KEY, email_key CHAR(64) NOT NULL, success BOOLEAN NOT NULL,
 ip_address VARCHAR(64), occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS n3_login_locks (
 email_key CHAR(64) PRIMARY KEY, locked_until TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS n3_password_reset_tokens (
 id BIGSERIAL PRIMARY KEY, user_id VARCHAR(16) NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
 token_hash CHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL,
 used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CONSTRAINT n3_reset_used_ck CHECK(used_at IS NULL OR used_at >= created_at)
);
CREATE TABLE IF NOT EXISTS n3_ep_versions (
 entity_id VARCHAR(16) NOT NULL REFERENCES pontuacoes(id) ON DELETE CASCADE,
 version_number INTEGER NOT NULL CHECK(version_number > 0),
 data JSONB NOT NULL, created_by VARCHAR(16) REFERENCES usuarios(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(entity_id,version_number)
);
INSERT INTO n3_profiles(nome,descricao) VALUES
 ('Administrador','Acesso total e gestão de usuários, perfis e auditoria'),
 ('Operador','Cria registros e edita somente os próprios registros'),
 ('Visitante','Consulta registros sem alterar dados')
ON CONFLICT(nome) DO NOTHING;
INSERT INTO n3_permissions(codigo,descricao) VALUES
 ('ep.read','Listar e visualizar partidas'),('ep.create','Criar partidas'),
 ('ep.update.own','Editar partidas próprias'),('ep.update.all','Editar qualquer partida'),
 ('ep.delete','Excluir logicamente e restaurar'),('audit.read','Consultar auditoria'),
 ('users.manage','Gerenciar usuários e perfis')
ON CONFLICT(codigo) DO NOTHING;
INSERT INTO n3_profile_permissions(profile_id,permission_id)
SELECT p.id,x.id FROM n3_profiles p CROSS JOIN n3_permissions x
WHERE (p.nome='Administrador')
 OR (p.nome='Operador' AND x.codigo IN ('ep.read','ep.create','ep.update.own'))
 OR (p.nome='Visitante' AND x.codigo='ep.read')
ON CONFLICT DO NOTHING;
INSERT INTO n3_user_profiles(user_id,profile_id)
SELECT u.id,p.id FROM usuarios u JOIN n3_profiles p ON p.nome=CASE WHEN u.papel='admin' THEN 'Administrador' ELSE 'Operador' END
ON CONFLICT(user_id) DO NOTHING;
CREATE INDEX IF NOT EXISTS n3_audit_period_idx ON n3_audit(occurred_at DESC);
CREATE INDEX IF NOT EXISTS n3_audit_actor_idx ON n3_audit(actor_user_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS n3_audit_action_idx ON n3_audit(action,occurred_at DESC);
CREATE INDEX IF NOT EXISTS n3_attempt_email_time_idx ON n3_login_attempts(email_key,occurred_at DESC);
CREATE INDEX IF NOT EXISTS n3_versions_entity_idx ON n3_ep_versions(entity_id,version_number DESC);
COMMIT;
