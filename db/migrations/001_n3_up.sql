-- ==========================================================
-- N3 (Parte B) — migration UP: Perfis, Permissões e Auditoria
-- EP (proposta): usuarios · EP2: pontuacoes · Variante A.
-- Reversível com 001_n3_down.sql. Idempotente: pode rodar de
-- novo sem apagar dados (o schema.sql do servidor faz o mesmo
-- na inicialização).
-- ==========================================================

BEGIN;

-- 1) Três perfis: admin, usuario, visitante -------------------
-- A tabela antiga só aceitava ('usuario','admin'). Troca a
-- restrição apenas se ela ainda não conhecer 'visitante'.
DO $$
DECLARE
  c record;
  ja_tem_visitante boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'usuarios'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%visitante%'
  ) INTO ja_tem_visitante;

  IF NOT ja_tem_visitante THEN
    FOR c IN
      SELECT conname FROM pg_constraint
       WHERE conrelid = 'usuarios'::regclass
         AND contype = 'c'
         AND pg_get_constraintdef(oid) LIKE '%papel%'
    LOOP
      EXECUTE format('ALTER TABLE usuarios DROP CONSTRAINT %I', c.conname);
    END LOOP;
    ALTER TABLE usuarios
      ADD CONSTRAINT usuarios_papel_n3_check
      CHECK (papel IN ('admin', 'usuario', 'visitante'));
  END IF;
END $$;

-- 2) Exclusão lógica (RF3) e bloqueio de login (Variante A) ----
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS deleted_at           TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS falhas_login         INTEGER NOT NULL DEFAULT 0 CHECK (falhas_login >= 0);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS falhas_janela_inicio TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bloqueado_ate        TIMESTAMPTZ;

-- 3) Modelo de perfis e permissões (seed da matriz do n3.js) ---
CREATE TABLE IF NOT EXISTS perfis (
  nome      VARCHAR(20) PRIMARY KEY,
  descricao TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS permissoes (
  codigo    VARCHAR(40) PRIMARY KEY,
  descricao TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS perfil_permissoes (
  perfil    VARCHAR(20) NOT NULL REFERENCES perfis (nome) ON DELETE CASCADE,
  permissao VARCHAR(40) NOT NULL REFERENCES permissoes (codigo) ON DELETE CASCADE,
  PRIMARY KEY (perfil, permissao)
);

INSERT INTO perfis (nome, descricao) VALUES
  ('admin',     'Administra usuários, papéis, pontuações e consulta/exporta a auditoria'),
  ('usuario',   'Joga, vê/edita a si mesmo e lista as próprias pontuações'),
  ('visitante', 'Acesso mínimo: só lê o próprio cadastro; sem pontuações nem auditoria')
ON CONFLICT (nome) DO UPDATE SET descricao = EXCLUDED.descricao;

INSERT INTO permissoes (codigo, descricao) VALUES
  ('usuarios:listar',          'Listar usuários'),
  ('usuarios:criar',           'Criar usuário'),
  ('usuarios:ler',             'Ler um usuário'),
  ('usuarios:editar',          'Editar um usuário'),
  ('usuarios:excluir',         'Excluir logicamente um usuário'),
  ('usuarios:restaurar',       'Restaurar um usuário excluído'),
  ('usuarios:gerenciar_papeis','Alterar o papel de um usuário'),
  ('pontuacoes:listar',        'Listar pontuações'),
  ('pontuacoes:criar',         'Registrar pontuação de partida'),
  ('auditoria:consultar',      'Consultar a trilha de auditoria'),
  ('auditoria:exportar',       'Exportar a auditoria em CSV')
ON CONFLICT (codigo) DO UPDATE SET descricao = EXCLUDED.descricao;

INSERT INTO perfil_permissoes (perfil, permissao) VALUES
  ('admin', 'usuarios:listar'), ('admin', 'usuarios:criar'),
  ('admin', 'usuarios:ler'), ('admin', 'usuarios:editar'),
  ('admin', 'usuarios:excluir'), ('admin', 'usuarios:restaurar'),
  ('admin', 'usuarios:gerenciar_papeis'),
  ('admin', 'pontuacoes:listar'), ('admin', 'pontuacoes:criar'),
  ('admin', 'auditoria:consultar'), ('admin', 'auditoria:exportar'),
  ('usuario', 'usuarios:ler'), ('usuario', 'usuarios:editar'),
  ('usuario', 'pontuacoes:listar'), ('usuario', 'pontuacoes:criar'),
  ('visitante', 'usuarios:ler')
ON CONFLICT DO NOTHING;

-- 4) Trilha de auditoria (RF4) ---------------------------------
-- ator_id vira NULL se a conta for apagada de verdade um dia;
-- ator_usuario é a foto do nome no momento da ação. Senha, hash
-- e token NUNCA são gravados (sanitização em n3.js).
CREATE TABLE IF NOT EXISTS auditoria (
  id             BIGSERIAL PRIMARY KEY,
  ator_id        VARCHAR(16) REFERENCES usuarios (id) ON DELETE SET NULL,
  ator_usuario   VARCHAR(24),
  acao           VARCHAR(40) NOT NULL,
  entidade       VARCHAR(40) NOT NULL,
  entidade_id    VARCHAR(64),
  ip             VARCHAR(64),
  valores_antes  JSONB,
  valores_depois JSONB,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5) Índices novos (consultas da Parte B usam EXPLAIN neles) ---
CREATE INDEX IF NOT EXISTS auditoria_criado_idx
  ON auditoria (criado_em DESC, id DESC);
CREATE INDEX IF NOT EXISTS auditoria_ator_criado_idx
  ON auditoria (ator_id, criado_em DESC, id DESC);
CREATE INDEX IF NOT EXISTS auditoria_acao_criado_idx
  ON auditoria (acao, criado_em DESC, id DESC);
CREATE INDEX IF NOT EXISTS pontuacoes_usuario_criado_idx
  ON pontuacoes (usuario_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS usuarios_deleted_idx
  ON usuarios (deleted_at) WHERE deleted_at IS NOT NULL;

COMMIT;
