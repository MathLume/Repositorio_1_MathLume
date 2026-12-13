-- N3 MathLume — migration DOWN 001
-- Reverte integralmente 001_n3_up.sql. Executar apenas quando solicitado.
BEGIN;

DROP TABLE IF EXISTS auditoria;
DROP INDEX IF EXISTS usuarios_excluido_idx;
DROP INDEX IF EXISTS usuarios_perfil_idx;
ALTER TABLE usuarios
  DROP COLUMN IF EXISTS excluido_em,
  DROP COLUMN IF EXISTS perfil_id;
DROP TABLE IF EXISTS perfil_permissoes;
DROP TABLE IF EXISTS permissoes;
DROP TABLE IF EXISTS perfis;

DELETE FROM schema_migrations WHERE versao = '001_n3';

COMMIT;
