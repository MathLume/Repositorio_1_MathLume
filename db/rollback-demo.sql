-- Prova de ROLLBACK: execute em banco descartável que tenha ao menos uma partida.
-- A falha no INSERT da auditoria aborta o sub-bloco; o UPDATE também é desfeito.
BEGIN;
CREATE OR REPLACE FUNCTION n3_fail_audit_demo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'falha simulada na auditoria'; END; $$;
DROP TRIGGER IF EXISTS n3_fail_audit_demo_trg ON n3_audit;
CREATE TRIGGER n3_fail_audit_demo_trg BEFORE INSERT ON n3_audit
FOR EACH ROW EXECUTE FUNCTION n3_fail_audit_demo();
DO $$
DECLARE alvo VARCHAR(16); valor_antes INTEGER; valor_depois INTEGER;
BEGIN
  SELECT id,pontos INTO alvo,valor_antes FROM pontuacoes ORDER BY criado_em LIMIT 1;
  IF alvo IS NULL THEN RAISE EXCEPTION 'Insira ao menos uma partida antes da demonstração.'; END IF;
  BEGIN
    UPDATE pontuacoes SET pontos=pontos+1 WHERE id=alvo;
    INSERT INTO n3_audit(action,entity_type,entity_id) VALUES('update','pontuacoes',alvo);
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Falha simulada capturada: %', SQLERRM;
  END;
  SELECT pontos INTO valor_depois FROM pontuacoes WHERE id=alvo;
  IF valor_depois <> valor_antes THEN
    RAISE EXCEPTION 'ROLLBACK falhou: valor antes %, depois %',valor_antes,valor_depois;
  END IF;
  RAISE NOTICE 'ROLLBACK comprovado: valor permaneceu %',valor_depois;
END $$;
DROP TRIGGER n3_fail_audit_demo_trg ON n3_audit;
DROP FUNCTION n3_fail_audit_demo();
COMMIT;
