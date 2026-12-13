-- N3 MathLume — migration UP 001
-- PostgreSQL / Neon. Executar somente na branch de testes antes de produção.
BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  versao VARCHAR(40) PRIMARY KEY,
  aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE perfis (
  id BIGSERIAL PRIMARY KEY,
  nome VARCHAR(20) NOT NULL UNIQUE,
  descricao TEXT NOT NULL,
  CONSTRAINT perfis_nome_check
    CHECK (nome IN ('administrador', 'operador', 'visitante'))
);

CREATE TABLE permissoes (
  id BIGSERIAL PRIMARY KEY,
  codigo VARCHAR(80) NOT NULL UNIQUE,
  descricao TEXT NOT NULL,
  CONSTRAINT permissoes_codigo_check
    CHECK (codigo ~ '^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$')
);

CREATE TABLE perfil_permissoes (
  perfil_id BIGINT NOT NULL REFERENCES perfis(id) ON DELETE CASCADE,
  permissao_id BIGINT NOT NULL REFERENCES permissoes(id) ON DELETE CASCADE,
  PRIMARY KEY (perfil_id, permissao_id)
);

INSERT INTO perfis (nome, descricao) VALUES
  ('administrador', 'Administra contas, permissões e auditoria.'),
  ('operador', 'Executa operações autorizadas conforme a matriz de permissões.'),
  ('visitante', 'Acesso de consulta limitado conforme a matriz de permissões.');

INSERT INTO permissoes (codigo, descricao) VALUES
  ('usuarios:ler', 'Consultar usuários.'),
  ('usuarios:criar', 'Criar usuários.'),
  ('usuarios:alterar', 'Alterar dados de usuários.'),
  ('usuarios:excluir', 'Realizar exclusão lógica de usuários.'),
  ('usuarios:restaurar', 'Restaurar usuários excluídos logicamente.'),
  ('perfis:gerenciar', 'Gerenciar perfis e suas permissões.'),
  ('auditoria:ler', 'Consultar eventos de auditoria.'),
  ('auditoria:exportar', 'Exportar eventos de auditoria.'),
  ('pontuacoes:ler', 'Consultar pontuações.'),
  ('pontuacoes:gerenciar', 'Gerenciar pontuações.'),
  ('recuperacao:solicitar', 'Solicitar recuperação de senha.'),
  ('recuperacao:redefinir', 'Redefinir senha com token válido.');

-- O administrador recebe todas as permissões; as permissões dos demais perfis
-- serão atribuídas conforme a matriz oficial da atividade, sem presumir regras.
INSERT INTO perfil_permissoes (perfil_id, permissao_id)
SELECT p.id, pe.id
  FROM perfis p
 CROSS JOIN permissoes pe
 WHERE p.nome = 'administrador';

-- Mantém a coluna papel durante a migração gradual para não quebrar a API existente.
ALTER TABLE usuarios
  ADD COLUMN perfil_id BIGINT REFERENCES perfis(id) ON DELETE RESTRICT,
  ADD COLUMN excluido_em TIMESTAMPTZ;

-- Conversão compatível dos papéis existentes. A aplicação passará a ler perfil_id.
UPDATE usuarios
   SET perfil_id = (
     SELECT p.id
       FROM perfis p
      WHERE p.nome = CASE WHEN usuarios.papel = 'admin'
                          THEN 'administrador'
                          ELSE 'visitante'
                     END
   );

ALTER TABLE usuarios ALTER COLUMN perfil_id SET NOT NULL;
CREATE INDEX usuarios_perfil_idx ON usuarios(perfil_id);
CREATE INDEX usuarios_excluido_idx ON usuarios(excluido_em) WHERE excluido_em IS NOT NULL;

CREATE TABLE auditoria (
  id BIGSERIAL PRIMARY KEY,
  ator_id VARCHAR(16) REFERENCES usuarios(id) ON DELETE SET NULL,
  acao VARCHAR(80) NOT NULL,
  entidade VARCHAR(80) NOT NULL,
  entidade_id VARCHAR(64),
  ocorrido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip INET,
  dados_antes JSONB,
  dados_depois JSONB,
  CONSTRAINT auditoria_acao_check CHECK (length(trim(acao)) > 0),
  CONSTRAINT auditoria_entidade_check CHECK (length(trim(entidade)) > 0),
  CONSTRAINT auditoria_antes_objeto_check
    CHECK (dados_antes IS NULL OR jsonb_typeof(dados_antes) = 'object'),
  CONSTRAINT auditoria_depois_objeto_check
    CHECK (dados_depois IS NULL OR jsonb_typeof(dados_depois) = 'object')
);

CREATE INDEX auditoria_periodo_idx ON auditoria(ocorrido_em DESC);
CREATE INDEX auditoria_ator_idx ON auditoria(ator_id, ocorrido_em DESC);
CREATE INDEX auditoria_acao_idx ON auditoria(acao, ocorrido_em DESC);
CREATE INDEX auditoria_entidade_idx ON auditoria(entidade, entidade_id);
CREATE INDEX auditoria_ator_acao_periodo_idx ON auditoria(ator_id, acao, ocorrido_em DESC);

INSERT INTO schema_migrations (versao) VALUES ('001_n3') ON CONFLICT (versao) DO NOTHING;

COMMIT;
