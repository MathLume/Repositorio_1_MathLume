-- ==========================================================
-- MathLume — estrutura do banco (PostgreSQL / Neon)
-- O servidor roda este arquivo sozinho ao ligar (tudo é
-- "IF NOT EXISTS", então rodar de novo não apaga nada).
-- Se quiser, cole no "SQL Editor" do Neon para criar na mão.
-- ==========================================================

CREATE TABLE IF NOT EXISTS usuarios (
  id          VARCHAR(16)  PRIMARY KEY,
  usuario     VARCHAR(24)  NOT NULL,
  email       VARCHAR(120) NOT NULL,
  senha_hash  TEXT         NOT NULL,                -- scrypt + sal (nunca a senha em texto)
  papel       VARCHAR(10)  NOT NULL DEFAULT 'usuario' CHECK (papel IN ('usuario', 'admin')),
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
-- Nome e e-mail não se repetem, sem diferenciar maiúsculas ("Yasser" = "yasser").
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_usuario_unico ON usuarios (lower(usuario));
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email_unico   ON usuarios (lower(email));
-- Saldo de Lumes (moeda do jogo), guardado no servidor.
-- 1) Na primeira vez, a coluna é criada e as contas que JÁ EXISTEM recebem 1000
--    (o saldo inicial antigo). 2) Depois o padrão passa a ser 250: só contas NOVAS
--    nascem com 250. Rodar de novo não muda o saldo de ninguém.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS lumes INTEGER NOT NULL DEFAULT 1000 CHECK (lumes >= 0);
ALTER TABLE usuarios ALTER COLUMN lumes SET DEFAULT 250;

CREATE TABLE IF NOT EXISTS pontuacoes (
  id           VARCHAR(16) PRIMARY KEY,
  usuario_id   VARCHAR(16) NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  pontos       INTEGER     NOT NULL CHECK (pontos >= 0),
  nivel        INTEGER     NOT NULL DEFAULT 1 CHECK (nivel >= 0),
  combo_max    INTEGER     NOT NULL DEFAULT 0 CHECK (combo_max >= 0),
  acertos      INTEGER     NOT NULL DEFAULT 0 CHECK (acertos >= 0),
  modo         VARCHAR(10) NOT NULL CHECK (modo IN ('finito', 'infinito')),
  dificuldade  VARCHAR(10) NOT NULL CHECK (dificuldade IN ('facil', 'medio', 'dificil')),
  venceu       BOOLEAN     NOT NULL DEFAULT false,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pontuacoes_usuario_idx ON pontuacoes (usuario_id);
CREATE INDEX IF NOT EXISTS pontuacoes_filtro_idx  ON pontuacoes (dificuldade, modo);
-- Tela de Carreira: erros e duração de cada partida (ficam vazios nas partidas antigas)
ALTER TABLE pontuacoes ADD COLUMN IF NOT EXISTS erros       INTEGER CHECK (erros >= 0);
ALTER TABLE pontuacoes ADD COLUMN IF NOT EXISTS duracao_seg INTEGER CHECK (duracao_seg >= 0);

-- Logins abertos (guardamos só o SHA-256 do token, não o token).
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash  CHAR(64)    PRIMARY KEY,
  usuario_id  VARCHAR(16) NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira_em   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_expira_idx ON sessoes (expira_em);
-- Tokens de recuperação de senha dos administradores
CREATE TABLE IF NOT EXISTS recuperacao_senhas (
    id BIGSERIAL PRIMARY KEY,
    usuario_id VARCHAR(16) NOT NULL
        REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expira_em TIMESTAMPTZ NOT NULL,
    utilizado_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recuperacao_senhas_usuario_idx
ON recuperacao_senhas (usuario_id);

-- ==========================================================
-- N3 — Perfis, Permissões e Auditoria (Parte B/C)
-- Mesmo conteúdo de db/migrations/001_n3_up.sql, em versão
-- idempotente para o servidor criar o que falta ao ligar,
-- sem apagar nem alterar dados de bancos existentes.
-- ==========================================================

-- Três perfis: admin, usuario, visitante (antes só usuario/admin).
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

-- Exclusão lógica (RF3) e bloqueio temporário de login (Variante A).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS deleted_at           TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS falhas_login         INTEGER NOT NULL DEFAULT 0 CHECK (falhas_login >= 0);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS falhas_janela_inicio TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bloqueado_ate        TIMESTAMPTZ;

-- Modelo de perfis e permissões (a matriz executável fica em n3.js;
-- estas tabelas são o modelo/seed e devem espelhar aquela matriz).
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

-- Trilha de auditoria (RF4). Senha/hash/token nunca são gravados.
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
