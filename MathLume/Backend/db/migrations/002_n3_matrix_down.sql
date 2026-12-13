-- N3 MathLume — migration DOWN 002: remove a matriz oficial de permissões.
BEGIN;

DELETE FROM perfil_permissoes
WHERE perfil_id IN (SELECT id FROM perfis WHERE nome IN ('visitante', 'operador'))
  AND permissao_id IN (
    SELECT id FROM permissoes
    WHERE codigo IN ('usuarios:ler', 'pontuacoes:ler', 'usuarios:criar', 'usuarios:alterar_proprio', 'recuperacao:solicitar', 'recuperacao:redefinir')
  );

DELETE FROM permissoes WHERE codigo = 'usuarios:alterar_proprio';
DELETE FROM schema_migrations WHERE versao = '002_n3_matrix';

COMMIT;
