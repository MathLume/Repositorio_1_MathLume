-- Migration N3 (descida): desfaz 001_n3_up.sql na ordem inversa.
BEGIN;

DROP INDEX IF EXISTS idx_auditoria_tabela_acao;
DROP INDEX IF EXISTS idx_auditoria_usuario_criado;
DROP INDEX IF EXISTS idx_auditoria_criado_em;

ALTER TABLE pontuacoes DROP COLUMN IF EXISTS excluido_em;
ALTER TABLE usuarios DROP COLUMN IF EXISTS perfil_id;

DROP TABLE IF EXISTS bloqueios_login;
DROP TABLE IF EXISTS auditoria;
DROP TABLE IF EXISTS perfil_permissoes;
DROP TABLE IF EXISTS permissoes;
DROP TABLE IF EXISTS perfis;

COMMIT;