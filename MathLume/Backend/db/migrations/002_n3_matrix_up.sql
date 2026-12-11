-- N3 MathLume — migration UP 002: matriz oficial de permissões.
BEGIN;

INSERT INTO permissoes (codigo, descricao)
VALUES ('usuarios:alterar_proprio', 'Editar somente o próprio registro de usuário.')
ON CONFLICT (codigo) DO NOTHING;

-- O administrador também pode editar o próprio registro.
INSERT INTO perfil_permissoes (perfil_id, permissao_id)
SELECT p.id, pe.id
FROM perfis p
JOIN permissoes pe ON pe.codigo = 'usuarios:alterar_proprio'
WHERE p.nome = 'administrador'
ON CONFLICT DO NOTHING;

-- Visitante: somente listar e visualizar a EP (e consultar pontuações públicas).
INSERT INTO perfil_permissoes (perfil_id, permissao_id)
SELECT p.id, pe.id
FROM perfis p
JOIN permissoes pe ON pe.codigo IN ('usuarios:ler', 'pontuacoes:ler', 'recuperacao:solicitar', 'recuperacao:redefinir')
WHERE p.nome = 'visitante'
ON CONFLICT DO NOTHING;

-- Operador: listar/ver, criar e editar apenas o próprio registro.
INSERT INTO perfil_permissoes (perfil_id, permissao_id)
SELECT p.id, pe.id
FROM perfis p
JOIN permissoes pe ON pe.codigo IN (
  'usuarios:ler', 'pontuacoes:ler', 'usuarios:criar', 'usuarios:alterar_proprio', 'recuperacao:solicitar', 'recuperacao:redefinir'
)
WHERE p.nome = 'operador'
ON CONFLICT DO NOTHING;

INSERT INTO schema_migrations (versao) VALUES ('002_n3_matrix')
ON CONFLICT (versao) DO NOTHING;

COMMIT;
