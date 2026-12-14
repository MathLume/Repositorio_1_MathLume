-- ==========================================================
-- N3 (Parte B) — migration DOWN: desfaz 001_n3_up.sql
-- ATENÇÃO: apaga a trilha de auditoria e o modelo de
-- perfis/permissões, e contas 'visitante' voltam a 'usuario'
-- (para a restrição antiga caber). Use só para demonstrar a
-- reversão (ex.: numa branch do Neon), nunca em produção
-- sem backup.
-- ==========================================================

BEGIN;

DROP INDEX IF EXISTS usuarios_deleted_idx;
DROP INDEX IF EXISTS pontuacoes_usuario_criado_idx;
DROP INDEX IF EXISTS auditoria_acao_criado_idx;
DROP INDEX IF EXISTS auditoria_ator_criado_idx;
DROP INDEX IF EXISTS auditoria_criado_idx;

DROP TABLE IF EXISTS auditoria;
DROP TABLE IF EXISTS perfil_permissoes;
DROP TABLE IF EXISTS permissoes;
DROP TABLE IF EXISTS perfis;

ALTER TABLE usuarios DROP COLUMN IF EXISTS bloqueado_ate;
ALTER TABLE usuarios DROP COLUMN IF EXISTS falhas_janela_inicio;
ALTER TABLE usuarios DROP COLUMN IF EXISTS falhas_login;
ALTER TABLE usuarios DROP COLUMN IF EXISTS deleted_at;

UPDATE usuarios SET papel = 'usuario' WHERE papel = 'visitante';
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_n3_check;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'usuarios'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%papel%'
  ) THEN
    ALTER TABLE usuarios
      ADD CONSTRAINT usuarios_papel_check
      CHECK (papel IN ('usuario', 'admin'));
  END IF;
END $$;

COMMIT;
