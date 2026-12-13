'use strict';
/* ==========================================================
   MathLume — banco de dados PostgreSQL (Neon)

   • A conexão vem da variável DATABASE_URL (no .env local ou
     no painel da hospedagem). Ela NUNCA vai para o GitHub.
   • As tabelas estão em schema.sql e são criadas sozinhas
     na primeira vez que o servidor liga.
   • Todo o acesso ao banco passa por aqui: o server.js só
     chama estas funções (todas assíncronas).
   ========================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { gerarTokenRecuperacao, hashToken } = require('./seguranca');

const URL_BANCO = process.env.DATABASE_URL;
if (!URL_BANCO) {
  console.error('\n❌ Falta a variável DATABASE_URL (a "connection string" do Neon).');
  console.error('   Local: copie .env.example para .env e cole a URL do Neon nela.');
  console.error('   Hospedagem: cadastre DATABASE_URL nas variáveis de ambiente do painel.\n');
  process.exit(1);
}
const local = /@(localhost|127\.0\.0\.1)(:|\/)/.test(URL_BANCO);

const pool = new Pool({
  connectionString: URL_BANCO,
  ssl: local ? false : true,      // o Neon exige SSL
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000  // o Neon "acorda" em ~1 s depois de parado
});
// O Neon desliga o banco ocioso e derruba conexões paradas: só registra, não derruba o site.
pool.on('error', (e) => console.warn('⚠️  Conexão com o banco caiu (vai reconectar sozinho):', e.message));

const q = async (sql, params) => (await pool.query(sql, params)).rows;
const um = async (sql, params) => (await q(sql, params))[0] || null;

const novoId = () => crypto.randomBytes(6).toString('hex'); // ex.: "a3f9c21b04e7"
const DATA = (col) => "to_char(" + col + " AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')";
const COLS_USUARIO = 'id, usuario, email, papel, perfil_id, ' + DATA('criado_em') + ' AS criado_em';

async function gravarAuditoria(evento, executor = pool) {
  const r = await executor.query(
    `INSERT INTO auditoria
      (ator_id, acao, entidade, entidade_id, ip, dados_antes, dados_depois)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
     RETURNING id, ocorrido_em`,
    [
      evento.atorId || null,
      evento.acao,
      evento.entidade,
      evento.entidadeId == null ? null : String(evento.entidadeId),
      evento.ip || null,
      evento.dadosAntes == null ? null : JSON.stringify(evento.dadosAntes),
      evento.dadosDepois == null ? null : JSON.stringify(evento.dadosDepois)
    ]
  );
  return r.rows[0];
}

/* ---------- inicialização ---------- */
async function iniciar() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  // Serializa a aplicação da migration para evitar duas instâncias Vercel
  // tentando criar as mesmas tabelas simultaneamente.
  const client = await pool.connect();
  const lockId = 2026121101;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [lockId]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      versao VARCHAR(40) PRIMARY KEY,
      aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    const migrations = [
      { versao: '001_n3', arquivo: '001_n3_up.sql' },
      { versao: '002_n3_matrix', arquivo: '002_n3_matrix_up.sql' }
    ];
    for (const item of migrations) {
      const aplicada = await client.query(
        'SELECT 1 FROM schema_migrations WHERE versao = $1',
        [item.versao]
      );
      if (!aplicada.rowCount) {
        const migration = fs.readFileSync(
          path.join(__dirname, 'db', 'migrations', item.arquivo),
          'utf8'
        );
        await client.query(migration);
      }
    }
  } catch (erro) {
    // Se a migration falhar dentro de BEGIN, libera a conexão sem transação abortada.
    await client.query('ROLLBACK').catch(() => {});
    throw erro;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [lockId]).catch(() => {});
    client.release();
  }
}
const fechar = () => pool.end();

/* ---------- senhas (bcrypt; compatibilidade temporária com scrypt legado) ---------- */
function prepararSenhaBcrypt(senha) {
  // Pré-hash SHA-256 com separador de aplicação evita o limite de 72 bytes do bcrypt.
  return crypto.createHash('sha256')
    .update('MathLume:bcrypt:v1:', 'utf8')
    .update(String(senha), 'utf8')
    .digest('base64');
}
function hashSenha(senha) {
  return bcrypt.hashSync(prepararSenhaBcrypt(senha), 12);
}
function confereSenha(senha, guardado) {
  const hash = String(guardado || '');
  if (/^\$2[aby]\$/.test(hash)) {
    try { return bcrypt.compareSync(prepararSenhaBcrypt(senha), hash); }
    catch (_) { return false; }
  }
  // Contas antigas continuam autenticando; o hash é migrado para bcrypt no login.
  const [sal, h] = hash.split(':');
  if (!sal || !h) return false;
  try {
    const calc = crypto.scryptSync(String(senha), sal, 64);
    const orig = Buffer.from(h, 'hex');
    return orig.length === calc.length && crypto.timingSafeEqual(orig, calc);
  } catch (_) { return false; }
}

async function migrarHashSenhaLegada(usuarioId, senha, hashAtual) {
  if (/^\$2[aby]\$/.test(String(hashAtual || ''))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const atualizado = await client.query(
      'UPDATE usuarios SET senha_hash = $1 WHERE id = $2 AND senha_hash = $3 RETURNING id',
      [hashSenha(senha), usuarioId, hashAtual]
    );
    if (!atualizado.rowCount) {
      await client.query('COMMIT');
      return false;
    }
    await gravarAuditoria({
      atorId: usuarioId,
      acao: 'senha:hash_migrado',
      entidade: 'usuarios',
      entidadeId: usuarioId,
      dadosAntes: { algoritmo: 'scrypt' },
      dadosDepois: { algoritmo: 'bcrypt', custo: 12, prehash: 'sha256' }
    }, client);
    await client.query('COMMIT');
    return true;
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => {});
    throw erro;
  } finally { client.release(); }
}

/* ---------- usuários ---------- */
class ErroUnico extends Error { constructor(campo) { super('UNIQUE ' + campo); this.campo = campo; } }

// Converte o erro de "valor repetido" do Postgres (código 23505) em ErroUnico.
function tratarUnico(e) {
  if (e && e.code === '23505') {
    const onde = (e.constraint || '') + ' ' + (e.detail || '');
    throw new ErroUnico(/email/i.test(onde) ? 'email' : 'usuario');
  }
  throw e;
}

// Com senha_hash (usado no login). Não devolva isto para o navegador.
const porEmail   = (email) => um('SELECT ' + COLS_USUARIO + ', senha_hash FROM usuarios WHERE lower(email) = lower($1) AND excluido_em IS NULL', [email]);
const porUsuario = (nome)  => um('SELECT ' + COLS_USUARIO + ' FROM usuarios WHERE lower(usuario) = lower($1)', [nome]);
const porId      = (id)    => um('SELECT ' + COLS_USUARIO + ' FROM usuarios WHERE id = $1 AND excluido_em IS NULL', [String(id)]);
const contaAdmins = async () => (await um("SELECT count(*)::int AS n FROM usuarios WHERE papel = 'admin' AND excluido_em IS NULL")).n;

async function criarUsuario({ usuario, email, senha, papel, atorId, ip }) {
  const perfil = papel === 'admin' || papel === 'administrador'
    ? 'administrador'
    : papel === 'operador' ? 'operador' : 'visitante';
  const papelLegado = perfil === 'administrador' ? 'admin' : 'usuario';
  const id = novoId();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const criado = await client.query(
      'INSERT INTO usuarios (id, usuario, email, senha_hash, papel, perfil_id) VALUES ($1, $2, $3, $4, $5, (SELECT id FROM perfis WHERE nome = $6)) RETURNING ' + COLS_USUARIO,
      [id, usuario, String(email).toLowerCase(), hashSenha(senha), papelLegado, perfil]
    );
    await gravarAuditoria({
      atorId: atorId || id,
      acao: 'usuario:criar',
      entidade: 'usuarios',
      entidadeId: id,
      ip,
      dadosDepois: { id, usuario, email: String(email).toLowerCase(), perfil }
    }, client);
    await client.query('COMMIT');
    return criado.rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e && e.code === '23505') tratarUnico(e);
    throw e;
  } finally { client.release(); }
}

async function renomearUsuario(id, nome, atorId, ip) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const anterior = await client.query(
      'SELECT id, usuario, email, papel FROM usuarios WHERE id = $1 AND excluido_em IS NULL FOR UPDATE',
      [id]
    );
    if (!anterior.rowCount) { await client.query('COMMIT'); return null; }
    const atualizado = await client.query(
      'UPDATE usuarios SET usuario = $2 WHERE id = $1 RETURNING ' + COLS_USUARIO,
      [id, nome]
    );
    await gravarAuditoria({
      atorId, acao: 'usuario:alterar', entidade: 'usuarios', entidadeId: id, ip,
      dadosAntes: anterior.rows[0],
      dadosDepois: { id, usuario: atualizado.rows[0].usuario, email: atualizado.rows[0].email, papel: atualizado.rows[0].papel }
    }, client);
    await client.query('COMMIT');
    return atualizado.rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e && e.code === '23505') tratarUnico(e);
    throw e;
  } finally { client.release(); }
}

async function atualizarMeuUsuario(id, dados, atorId, ip) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const antes = await client.query(
      'SELECT id, usuario, email, papel, perfil_id FROM usuarios WHERE id = $1 AND excluido_em IS NULL FOR UPDATE',
      [id]
    );
    if (!antes.rowCount) { await client.query('COMMIT'); return null; }
    const atualizado = await client.query(
      'UPDATE usuarios SET usuario = $2, email = $3 WHERE id = $1 RETURNING ' + COLS_USUARIO,
      [id, dados.usuario, String(dados.email).toLowerCase()]
    );
    await gravarAuditoria({
      atorId,
      acao: 'usuario:alterar',
      entidade: 'usuarios',
      entidadeId: id,
      ip,
      dadosAntes: { id, usuario: antes.rows[0].usuario, email: antes.rows[0].email },
      dadosDepois: { id, usuario: atualizado.rows[0].usuario, email: atualizado.rows[0].email }
    }, client);
    await client.query('COMMIT');
    return atualizado.rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e && e.code === '23505') tratarUnico(e);
    throw e;
  } finally { client.release(); }
}

async function atualizarUsuarioAdmin(id, dados, atorId, ip) {
  const papelLegado = dados.perfil === 'administrador' ? 'admin' : 'usuario';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const antes = await client.query(
      'SELECT id, usuario, email, papel, perfil_id FROM usuarios WHERE id = $1 AND excluido_em IS NULL FOR UPDATE',
      [id]
    );
    if (!antes.rowCount) { await client.query('COMMIT'); return null; }
    const perfil = await client.query('SELECT id FROM perfis WHERE nome = $1', [dados.perfil]);
    if (!perfil.rowCount) throw new Error('Perfil informado não existe.');
    if (antes.rows[0].papel === 'admin' && papelLegado !== 'admin') {
      const totalAdmins = await client.query(
        "SELECT count(*)::int AS total FROM usuarios WHERE papel = 'admin' AND excluido_em IS NULL"
      );
      if (totalAdmins.rows[0].total <= 1) throw new Error('Não é permitido remover o último administrador.');
    }
    const atualizado = await client.query(
      'UPDATE usuarios SET usuario = $2, email = $3, papel = $4, perfil_id = $5 WHERE id = $1 RETURNING ' + COLS_USUARIO,
      [id, dados.usuario, String(dados.email).toLowerCase(), papelLegado, perfil.rows[0].id]
    );
    await gravarAuditoria({
      atorId,
      acao: 'usuario:alterar',
      entidade: 'usuarios',
      entidadeId: id,
      ip,
      dadosAntes: {
        id, usuario: antes.rows[0].usuario, email: antes.rows[0].email,
        papel: antes.rows[0].papel, perfil_id: antes.rows[0].perfil_id
      },
      dadosDepois: {
        id, usuario: atualizado.rows[0].usuario, email: atualizado.rows[0].email,
        papel: atualizado.rows[0].papel, perfil_id: atualizado.rows[0].perfil_id,
        perfil: dados.perfil
      }
    }, client);
    await client.query('COMMIT');
    return atualizado.rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e && e.code === '23505') tratarUnico(e);
    throw e;
  } finally { client.release(); }
}

async function promoverAdmin(id, senha) {
  const r = senha
    ? await pool.query("UPDATE usuarios SET papel = 'admin', perfil_id = (SELECT id FROM perfis WHERE nome = 'administrador'), senha_hash = $2 WHERE id = $1 AND excluido_em IS NULL", [id, hashSenha(senha)])
    : await pool.query("UPDATE usuarios SET papel = 'admin', perfil_id = (SELECT id FROM perfis WHERE nome = 'administrador') WHERE id = $1 AND excluido_em IS NULL", [id]);
  return r.rowCount > 0;
}

// Exclusão lógica: preserva pontuações e histórico para auditoria.
async function excluirUsuario(id, atorId, ip) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const antes = await client.query(
      'SELECT id, usuario, email, papel FROM usuarios WHERE id = $1 AND excluido_em IS NULL FOR UPDATE',
      [id]
    );
    if (!antes.rowCount) { await client.query('COMMIT'); return false; }
    await client.query('UPDATE usuarios SET excluido_em = now() WHERE id = $1', [id]);
    // Impede que sessões e tokens de recuperação voltem a funcionar após restauração.
    await client.query('DELETE FROM sessoes WHERE usuario_id = $1', [id]);
    await client.query('DELETE FROM recuperacao_senhas WHERE usuario_id = $1', [id]);
    await gravarAuditoria({
      atorId, acao: 'usuario:excluir', entidade: 'usuarios', entidadeId: id, ip,
      dadosAntes: antes.rows[0], dadosDepois: { id, excluido: true }
    }, client);
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

async function restaurarUsuario(id, atorId, ip) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const antes = await client.query(
      'SELECT id, usuario, email, papel FROM usuarios WHERE id = $1 AND excluido_em IS NOT NULL FOR UPDATE',
      [id]
    );
    if (!antes.rowCount) { await client.query('COMMIT'); return false; }
    await client.query('UPDATE usuarios SET excluido_em = NULL WHERE id = $1', [id]);
    await gravarAuditoria({
      atorId, acao: 'usuario:restaurar', entidade: 'usuarios', entidadeId: id, ip,
      dadosAntes: { id, excluido: true },
      dadosDepois: { ...antes.rows[0], excluido: false }
    }, client);
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

/* ---------- pontuações ---------- */
async function adicionarPontuacao(usuarioId, p) {
  const r = await um(
    `WITH nova AS (
       INSERT INTO pontuacoes (id, usuario_id, pontos, nivel, combo_max, acertos, modo, dificuldade, venceu, erros, duracao_seg)
       VALUES ($1, $2::varchar, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, pontos
     )
     SELECT nova.id, GREATEST(nova.pontos, COALESCE((SELECT max(pontos) FROM pontuacoes WHERE usuario_id = $2::varchar), 0))::int AS melhor
     FROM nova`,
    [novoId(), usuarioId, p.pontos, p.nivel, p.combo_max, p.acertos, p.modo, p.dificuldade, !!p.venceu,
     p.erros == null ? null : p.erros, p.duracao_seg == null ? null : p.duracao_seg]
  );
  return { id: r.id, melhor: r.melhor };
}

const zerarPontuacoesUsuario = (id) => pool.query('DELETE FROM pontuacoes WHERE usuario_id = $1', [id]);
const zerarTodasPontuacoes = () => pool.query('DELETE FROM pontuacoes');

/* Melhor pontuação de cada jogador (com filtros opcionais). */
function ranking(dificuldade, modo) {
  return q(
    `SELECT u.id, u.usuario,
            max(p.pontos)::int    AS pontos,
            max(p.nivel)::int     AS nivel,
            max(p.combo_max)::int AS combo,
            count(*)::int         AS partidas
       FROM pontuacoes p
       JOIN usuarios u ON u.id = p.usuario_id
      WHERE ($1::text IS NULL OR p.dificuldade = $1::text)
        AND ($2::text IS NULL OR p.modo = $2::text)
      GROUP BY u.id, u.usuario
      ORDER BY pontos DESC, partidas ASC, lower(u.usuario) ASC`,
    [dificuldade || null, modo || null]
  );
}

/* ---------- tela de Carreira ---------- */
// Últimas partidas do jogador (mais nova primeiro). erros/duracao_seg vêm null nas partidas antigas.
function partidasDoUsuario(usuarioId, limite) {
  return q(
    `SELECT id, pontos, nivel, combo_max AS combo, acertos, erros, duracao_seg, modo, dificuldade, venceu,
            ${DATA('criado_em')} AS criado_em
       FROM pontuacoes
      WHERE usuario_id = $1
      ORDER BY criado_em DESC
      LIMIT $2`,
    [usuarioId, limite]
  );
}
// Totais de todas as partidas do jogador.
function resumoDoUsuario(usuarioId) {
  return um(
    `SELECT count(*)::int                         AS partidas,
            COALESCE(sum(pontos), 0)::int         AS pontos_total,
            COALESCE(max(pontos), 0)::int         AS melhor,
            COALESCE(max(nivel), 0)::int          AS nivel_max,
            COALESCE(max(combo_max), 0)::int      AS combo_max,
            COALESCE(sum(acertos), 0)::int        AS acertos,
            sum(erros)::int                       AS erros,
            sum(duracao_seg)::int                 AS duracao_seg,
            count(*) FILTER (WHERE venceu)::int   AS vitorias
       FROM pontuacoes
      WHERE usuario_id = $1`,
    [usuarioId]
  );
}

/* ---------- Lumes (moeda do jogo) ---------- */
async function saldoLumes(usuarioId) {
  const r = await um('SELECT lumes FROM usuarios WHERE id = $1', [usuarioId]);
  return r ? r.lumes : null;
}
// Desconta numa única operação: só desconta se houver saldo (evita saldo negativo
// mesmo com dois cliques ao mesmo tempo). Devolve o novo saldo, ou null se faltar saldo.
async function gastarLumes(usuarioId, valor) {
  const r = await um('UPDATE usuarios SET lumes = lumes - $2 WHERE id = $1 AND lumes >= $2 RETURNING lumes', [usuarioId, valor]);
  return r ? r.lumes : null;
}
// Ajuste do ADM: quantidade positiva adiciona, negativa retira (o saldo nunca fica abaixo de 0).
// Devolve o novo saldo, ou null se o usuário não existir.
async function ajustarLumes(usuarioId, quantidade) {
  const r = await um('UPDATE usuarios SET lumes = GREATEST(0, lumes + $2) WHERE id = $1 RETURNING lumes', [usuarioId, quantidade]);
  return r ? r.lumes : null;
}

function listarUsuariosPublico() {
  return q(
    `SELECT u.id, u.usuario, p.nome AS perfil, u.lumes,
            ${DATA('u.criado_em')} AS criado_em
       FROM usuarios u
       JOIN perfis p ON p.id = u.perfil_id
      WHERE u.excluido_em IS NULL
      ORDER BY u.usuario
      LIMIT 100`
  );
}

async function usuarioPublicoPorId(id) {
  return um(
    `SELECT u.id, u.usuario, p.nome AS perfil, u.lumes,
            ${DATA('u.criado_em')} AS criado_em
       FROM usuarios u
       JOIN perfis p ON p.id = u.perfil_id
      WHERE u.id = $1 AND u.excluido_em IS NULL`,
    [String(id)]
  );
}

function listarUsuariosAdmin() {
  return q(
    `SELECT u.id, u.usuario, u.email, u.papel, u.perfil_id,
            (SELECT nome FROM perfis WHERE id = u.perfil_id) AS perfil,
            (u.excluido_em IS NOT NULL) AS excluido,
            u.lumes, ${DATA('u.criado_em')} AS criado_em,
            count(p.id)::int AS partidas, COALESCE(max(p.pontos), 0)::int AS melhor
       FROM usuarios u
       LEFT JOIN pontuacoes p ON p.usuario_id = u.id
      GROUP BY u.id
      ORDER BY u.criado_em`
  );
}

/* ---------- sessões (login por token, 30 dias) ---------- */
const DIAS_SESSAO = 30;
const sha = hashToken;

async function criarSessao(usuarioId) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query(
    "INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))",
    [sha(token), usuarioId, DIAS_SESSAO]
  );
  return token;
}
function usuarioDaSessao(token) {
  if (!token) return null;
  return um(
    'SELECT u.id, u.usuario, u.email, u.papel, u.perfil_id, ' + DATA('u.criado_em') + ' AS criado_em' +
    ' FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = $1 AND s.expira_em > now() AND u.excluido_em IS NULL',
    [sha(token)]
  );
}
const encerrarSessao = (token) => pool.query('DELETE FROM sessoes WHERE token_hash = $1', [sha(token)]);

async function temPermissao(usuarioId, codigo) {
  return !!(await um(
    `SELECT 1
       FROM usuarios u
       JOIN perfil_permissoes pp ON pp.perfil_id = u.perfil_id
       JOIN permissoes pe ON pe.id = pp.permissao_id
      WHERE u.id = $1
        AND u.excluido_em IS NULL
        AND pe.codigo = $2`,
    [usuarioId, codigo]
  ));
}

async function listarPerfisPermissoes() {
  return q(
    `SELECT p.id, p.nome, p.descricao,
            COALESCE(array_agg(pe.codigo ORDER BY pe.codigo)
              FILTER (WHERE pe.codigo IS NOT NULL), ARRAY[]::varchar[]) AS permissoes
       FROM perfis p
       LEFT JOIN perfil_permissoes pp ON pp.perfil_id = p.id
       LEFT JOIN permissoes pe ON pe.id = pp.permissao_id
      GROUP BY p.id
      ORDER BY p.id`
  );
}

async function definirPermissoesPerfil(perfilId, codigos, atorId, ip) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const perfil = await client.query(
      'SELECT id, nome FROM perfis WHERE id = $1 FOR UPDATE',
      [perfilId]
    );
    if (!perfil.rowCount) { await client.query('COMMIT'); return null; }
    if (perfil.rows[0].nome === 'administrador') {
      throw new Error('As permissões do administrador são protegidas.');
    }
    const existentes = await client.query(
      'SELECT codigo FROM permissoes WHERE codigo = ANY($1::varchar[])',
      [codigos]
    );
    if (existentes.rowCount !== codigos.length) {
      throw new Error('Uma ou mais permissões informadas não existem.');
    }
    const antes = await client.query(
      `SELECT pe.codigo FROM perfil_permissoes pp
        JOIN permissoes pe ON pe.id = pp.permissao_id
       WHERE pp.perfil_id = $1 ORDER BY pe.codigo`,
      [perfilId]
    );
    await client.query('DELETE FROM perfil_permissoes WHERE perfil_id = $1', [perfilId]);
    if (codigos.length) {
      await client.query(
        `INSERT INTO perfil_permissoes (perfil_id, permissao_id)
         SELECT $1, id FROM permissoes WHERE codigo = ANY($2::varchar[])`,
        [perfilId, codigos]
      );
    }
    await gravarAuditoria({
      atorId,
      acao: 'perfil:permissoes_alterar',
      entidade: 'perfis',
      entidadeId: perfilId,
      ip,
      dadosAntes: { permissoes: antes.rows.map((r) => r.codigo) },
      dadosDepois: { permissoes: [...codigos].sort() }
    }, client);
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

async function listarAuditoria(filtros = {}) {
  const condicoes = [];
  const params = [];
  const adicionar = (sql, valor) => {
    params.push(valor);
    condicoes.push(sql.replace('?', '$' + params.length));
  };
  if (filtros.inicio) adicionar('a.ocorrido_em >= ?::timestamptz', filtros.inicio);
  if (filtros.fim) adicionar('a.ocorrido_em <= ?::timestamptz', filtros.fim);
  if (filtros.atorId) adicionar('a.ator_id = ?', filtros.atorId);
  if (filtros.acao) adicionar('a.acao = ?', filtros.acao);
  const where = condicoes.length ? 'WHERE ' + condicoes.join(' AND ') : '';
  const paginaInformada = Number(filtros.pagina);
  const pagina = Number.isSafeInteger(paginaInformada) && paginaInformada > 0 ? paginaInformada : 1;
  const limiteMaximo = filtros.exportar ? 10000 : 100;
  const limite = Math.min(limiteMaximo, Math.max(1, Number(filtros.limite) || 20));
  const offset = (pagina - 1) * limite;
  const count = await um('SELECT count(*)::int AS total FROM auditoria a ' + where, params);
  const itens = await q(
    'SELECT a.id, a.ator_id, u.usuario AS ator, p.nome AS perfil, ' +
    'a.acao, a.entidade, a.entidade_id, a.ocorrido_em, a.ip, a.dados_antes, a.dados_depois ' +
    'FROM auditoria a LEFT JOIN usuarios u ON u.id = a.ator_id ' +
    'LEFT JOIN perfis p ON p.id = u.perfil_id ' + where +
    ' ORDER BY a.ocorrido_em DESC, a.id DESC LIMIT $' + (params.length + 1) +
    ' OFFSET $' + (params.length + 2),
    [...params, limite, offset]
  );
  return { itens, total: count.total, pagina, limite };
}
const limparSessoesExpiradas = () => pool.query('DELETE FROM sessoes WHERE expira_em <= now()');

/* ---------- recuperação de senha administrativa ---------- */

// Gera token aleatório e guarda somente seu hash.
async function criarTokenRecuperacao(usuarioId, ip) {
  const token = gerarTokenRecuperacao();
  const tokenHash = sha(token);
  const usuario = await porId(usuarioId);
  if (!usuario) throw new Error('Conta não encontrada.');
  if (!(await temPermissao(usuarioId, 'recuperacao:solicitar'))) throw new Error('Perfil sem permissão para recuperação.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM recuperacao_senhas WHERE usuario_id = $1', [usuarioId]);
    await client.query(
      `INSERT INTO recuperacao_senhas
        (usuario_id, token_hash, expira_em)
       VALUES ($1, $2, now() + interval '30 minutes')`,
      [usuarioId, tokenHash]
    );
    await gravarAuditoria({
      atorId: usuarioId,
      acao: 'senha:solicitar',
      entidade: 'usuarios',
      entidadeId: usuarioId,
      ip,
      dadosDepois: { solicitacao: 'registrada', validade_minutos: 30 }
    }, client);
    await client.query('COMMIT');
    return token;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

// Valida o token e atualiza a senha em uma única transação.
async function redefinirSenhaAdmin(token, novaSenha, ip) {
  const tokenHash = sha(token);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const resultado = await client.query(
      `SELECT r.id, r.usuario_id
         FROM recuperacao_senhas r
         JOIN usuarios u ON u.id = r.usuario_id
        WHERE r.token_hash = $1
          AND r.expira_em > now()
          AND r.utilizado_em IS NULL
          AND u.excluido_em IS NULL
          AND EXISTS (
            SELECT 1 FROM perfil_permissoes pp
            JOIN permissoes pe ON pe.id = pp.permissao_id
            WHERE pp.perfil_id = u.perfil_id
              AND pe.codigo = 'recuperacao:redefinir'
          )
        FOR UPDATE OF r`,
      [tokenHash]
    );

    if (!resultado.rowCount) {
      throw new Error('Link inválido ou expirado. Solicite outro.');
    }

    const usuarioId = resultado.rows[0].usuario_id;

    await client.query(
      'UPDATE usuarios SET senha_hash = $1 WHERE id = $2',
      [hashSenha(novaSenha), usuarioId]
    );

    await client.query(
      'UPDATE recuperacao_senhas SET utilizado_em = now() WHERE id = $1',
      [resultado.rows[0].id]
    );

    // Encerra todas as sessões anteriores da conta.
    await client.query(
      'DELETE FROM sessoes WHERE usuario_id = $1',
      [usuarioId]
    );

    await gravarAuditoria({
      atorId: usuarioId,
      acao: 'senha:redefinir',
      entidade: 'usuarios',
      entidadeId: usuarioId,
      ip,
      dadosAntes: { senha: 'alterada' },
      dadosDepois: { senha: 'alterada' }
    }, client);

    await client.query('COMMIT');
    return true;

  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;

  } finally {
    client.release();
  }
}

module.exports = {
  partidasDoUsuario, resumoDoUsuario,
  iniciar,
  fechar,
  pool,
  hashSenha,
  confereSenha,
  migrarHashSenhaLegada,
  ErroUnico,
  porEmail,
  porUsuario,
  porId,
  contaAdmins,
  criarUsuario,
  renomearUsuario,
  atualizarMeuUsuario,
  atualizarUsuarioAdmin,
  promoverAdmin,
  excluirUsuario,
  restaurarUsuario,
  temPermissao,
  gravarAuditoria,
  listarAuditoria,
  listarPerfisPermissoes,
  definirPermissoesPerfil,
  adicionarPontuacao,
  zerarPontuacoesUsuario,
  zerarTodasPontuacoes,
  ranking,
  listarUsuariosPublico,
  usuarioPublicoPorId,
  listarUsuariosAdmin,
  saldoLumes,
  gastarLumes,
  ajustarLumes,
  criarSessao,
  usuarioDaSessao,
  encerrarSessao,
  limparSessoesExpiradas,
  criarTokenRecuperacao,
  redefinirSenhaAdmin
};
