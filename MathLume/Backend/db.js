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
const { Pool } = require('pg');
const n3 = require('./n3'); // regras puras da N3 (matriz, bloqueio, sanitização)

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
const COLS_USUARIO = 'id, usuario, email, papel, lumes, ' + DATA('criado_em') + ' AS criado_em, ' + DATA('deleted_at') + ' AS deleted_at';

/* ---------- inicialização ---------- */
async function iniciar() {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
}
const fechar = () => pool.end();

/* ---------- senhas (scrypt + sal, nativo do Node) ---------- */
function hashSenha(senha) {
  const sal = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(senha, sal, 64).toString('hex');
  return sal + ':' + h;
}
function confereSenha(senha, guardado) {
  const [sal, h] = String(guardado).split(':');
  if (!sal || !h) return false;
  const calc = crypto.scryptSync(senha, sal, 64);
  const orig = Buffer.from(h, 'hex');
  return orig.length === calc.length && crypto.timingSafeEqual(orig, calc);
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
const porEmail   = (email) => um(
  'SELECT ' + COLS_USUARIO + ', senha_hash, falhas_login, falhas_janela_inicio, bloqueado_ate' +
  ' FROM usuarios WHERE lower(email) = lower($1)', [email]);
const porUsuario = (nome)  => um('SELECT ' + COLS_USUARIO + ' FROM usuarios WHERE lower(usuario) = lower($1)', [nome]);
const porId      = (id)    => um('SELECT ' + COLS_USUARIO + ' FROM usuarios WHERE id = $1', [String(id)]);
const contaAdmins = async () => (await um("SELECT count(*)::int AS n FROM usuarios WHERE papel = 'admin' AND deleted_at IS NULL")).n;

async function criarUsuario({ usuario, email, senha, papel }) {
  try {
    return await um(
      'INSERT INTO usuarios (id, usuario, email, senha_hash, papel) VALUES ($1, $2, $3, $4, $5) RETURNING ' + COLS_USUARIO,
      [novoId(), usuario, String(email).toLowerCase(), hashSenha(senha), n3.papelValido(papel) ? papel : 'usuario']
    );
  } catch (e) { tratarUnico(e); }
}

async function renomearUsuario(id, nome) {
  try { return await um('UPDATE usuarios SET usuario = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING ' + COLS_USUARIO, [id, nome]); }
  catch (e) { tratarUnico(e); }
}

async function promoverAdmin(id, senha) {
  const r = senha
    ? await pool.query("UPDATE usuarios SET papel = 'admin', senha_hash = $2 WHERE id = $1 AND deleted_at IS NULL", [id, hashSenha(senha)])
    : await pool.query("UPDATE usuarios SET papel = 'admin' WHERE id = $1 AND deleted_at IS NULL", [id]);
  return r.rowCount > 0;
}

/* N3 (RF3): exclusão lógica. A linha fica (com deleted_at), as sessões
   são encerradas e a conta não loga mais; dá para restaurar depois.
   Pontuações e auditoria são preservadas. */
async function excluirUsuario(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      'UPDATE usuarios SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (r.rowCount) await client.query('DELETE FROM sessoes WHERE usuario_id = $1', [id]);
    await client.query('COMMIT');
    return r.rowCount > 0;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}

async function restaurarUsuario(id) {
  return um(
    'UPDATE usuarios SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL RETURNING ' + COLS_USUARIO,
    [id]);
}

/* Atualização parcial da EP (só colunas da lista branca, sempre
   parametrizado). Não mexe em conta excluída logicamente. */
async function atualizarUsuario(id, campos) {
  const permitidas = { usuario: 'usuario', email: 'email', papel: 'papel' };
  const sets = [], valores = [id];
  for (const [chave, coluna] of Object.entries(permitidas)) {
    if (campos[chave] !== undefined) {
      valores.push(chave === 'email' ? String(campos[chave]).toLowerCase() : campos[chave]);
      sets.push(coluna + ' = $' + valores.length);
    }
  }
  if (!sets.length) return porId(id);
  try {
    return await um(
      'UPDATE usuarios SET ' + sets.join(', ') + ' WHERE id = $1 AND deleted_at IS NULL RETURNING ' + COLS_USUARIO,
      valores);
  } catch (e) { tratarUnico(e); }
}

function listarUsuarios({ incluirExcluidos = false } = {}) {
  return q(
    'SELECT ' + COLS_USUARIO + ' FROM usuarios' +
    (incluirExcluidos ? '' : ' WHERE deleted_at IS NULL') +
    ' ORDER BY criado_em, lower(usuario)');
}

/* ---------- Variante A: bloqueio temporário de login ---------- */
// Registra uma falha de forma atômica (linha travada na transação) e
// devolve o novo estado, incluindo se esta falha bloqueou a conta.
async function registrarFalhaLogin(usuarioId, agora = Date.now()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const atual = (await client.query(
      'SELECT falhas_login, falhas_janela_inicio, bloqueado_ate FROM usuarios WHERE id = $1 FOR UPDATE',
      [usuarioId])).rows[0];
    if (!atual) { await client.query('ROLLBACK'); return null; }
    const estado = n3.estadoAposFalha(atual, agora);
    await client.query(
      'UPDATE usuarios SET falhas_login = $2, falhas_janela_inicio = $3, bloqueado_ate = $4 WHERE id = $1',
      [usuarioId, estado.falhas_login, estado.falhas_janela_inicio, estado.bloqueado_ate]);
    await client.query('COMMIT');
    return estado;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}

async function limparFalhasLogin(usuarioId) {
  await pool.query(
    'UPDATE usuarios SET falhas_login = 0, falhas_janela_inicio = NULL, bloqueado_ate = NULL WHERE id = $1',
    [usuarioId]);
}

/* ---------- trilha de auditoria (RF4/RF5) ---------- */
async function registrarAuditoria({ atorId, atorUsuario, acao, entidade, entidadeId, ip, antes, depois }) {
  return um(
    `INSERT INTO auditoria (ator_id, ator_usuario, acao, entidade, entidade_id, ip, valores_antes, valores_depois)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
     RETURNING id, ${DATA('criado_em')} AS criado_em`,
    [atorId || null, atorUsuario || null, acao, entidade,
     entidadeId == null ? null : String(entidadeId), ip || null,
     antes == null ? null : JSON.stringify(n3.sanitizarAuditoria(antes)),
     depois == null ? null : JSON.stringify(n3.sanitizarAuditoria(depois))]);
}

const COLS_AUDITORIA = `id, ator_id, ator_usuario, acao, entidade, entidade_id, ip,
  valores_antes, valores_depois, ${DATA('criado_em')} AS criado_em`;

function condicoesAuditoria(f) {
  const cond = [], valores = [];
  const add = (sql, valor) => { valores.push(valor); cond.push(sql.replace('?', '$' + valores.length)); };
  if (f.de) add('criado_em >= ?::timestamptz', f.de);
  if (f.ate) add('criado_em <= ?::timestamptz', f.ate);
  if (f.acao) add('acao = ?', f.acao);
  if (f.ator) {
    valores.push(f.ator, f.ator);
    cond.push('(ator_id = $' + (valores.length - 1) + ' OR lower(ator_usuario) = lower($' + valores.length + '))');
  }
  return { onde: cond.length ? ' WHERE ' + cond.join(' AND ') : '', valores };
}

async function consultarAuditoria(filtros) {
  const { onde, valores } = condicoesAuditoria(filtros);
  const total = (await um('SELECT count(*)::int AS n FROM auditoria' + onde, valores)).n;
  const registros = await q(
    'SELECT ' + COLS_AUDITORIA + ' FROM auditoria' + onde +
    ' ORDER BY criado_em DESC, id DESC LIMIT $' + (valores.length + 1) + ' OFFSET $' + (valores.length + 2),
    [...valores, filtros.limite, filtros.deslocamento]);
  return { registros, total };
}

async function exportarAuditoria(filtros, limite = 10000) {
  const { onde, valores } = condicoesAuditoria(filtros);
  return q(
    'SELECT ' + COLS_AUDITORIA + ' FROM auditoria' + onde +
    ' ORDER BY criado_em DESC, id DESC LIMIT $' + (valores.length + 1),
    [...valores, limite]);
}

/* EP2: pontuações com dono; usuario só as próprias (a rota força
   usuarioId), admin pode filtrar por qualquer usuário. */
function listarPontuacoes({ usuarioId = null, limite = 50, deslocamento = 0 } = {}) {
  return q(
    `SELECT p.id, p.usuario_id, u.usuario, p.pontos, p.nivel, p.combo_max AS combo,
            p.acertos, p.erros, p.duracao_seg, p.modo, p.dificuldade, p.venceu,
            ${DATA('p.criado_em')} AS criado_em
       FROM pontuacoes p
       JOIN usuarios u ON u.id = p.usuario_id AND u.deleted_at IS NULL
      WHERE ($1::varchar IS NULL OR p.usuario_id = $1::varchar)
      ORDER BY p.criado_em DESC, p.id DESC
      LIMIT $2 OFFSET $3`,
    [usuarioId, limite, deslocamento]);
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
       JOIN usuarios u ON u.id = p.usuario_id AND u.deleted_at IS NULL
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
  const r = await um('SELECT lumes FROM usuarios WHERE id = $1 AND deleted_at IS NULL', [usuarioId]);
  return r ? r.lumes : null;
}
// Desconta numa única operação: só desconta se houver saldo (evita saldo negativo
// mesmo com dois cliques ao mesmo tempo). Devolve o novo saldo, ou null se faltar saldo.
async function gastarLumes(usuarioId, valor) {
  const r = await um('UPDATE usuarios SET lumes = lumes - $2 WHERE id = $1 AND deleted_at IS NULL AND lumes >= $2 RETURNING lumes', [usuarioId, valor]);
  return r ? r.lumes : null;
}
// Ajuste do ADM: quantidade positiva adiciona, negativa retira (o saldo nunca fica abaixo de 0).
// Devolve o novo saldo, ou null se o usuário não existir.
async function ajustarLumes(usuarioId, quantidade) {
  const r = await um('UPDATE usuarios SET lumes = GREATEST(0, lumes + $2) WHERE id = $1 AND deleted_at IS NULL RETURNING lumes', [usuarioId, quantidade]);
  return r ? r.lumes : null;
}

function listarUsuariosAdmin({ incluirExcluidos = false } = {}) {
  return q(
    `SELECT u.id, u.usuario, u.email, u.papel, u.lumes, ${DATA('u.criado_em')} AS criado_em,
            ${DATA('u.deleted_at')} AS deleted_at,
            count(p.id)::int AS partidas, COALESCE(max(p.pontos), 0)::int AS melhor
       FROM usuarios u
       LEFT JOIN pontuacoes p ON p.usuario_id = u.id
      ${incluirExcluidos ? '' : 'WHERE u.deleted_at IS NULL'}
      GROUP BY u.id
      ORDER BY u.criado_em`
  );
}

/* ---------- sessões (login por token, 30 dias) ---------- */
const DIAS_SESSAO = 30;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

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
    'SELECT u.id, u.usuario, u.email, u.papel, ' + DATA('u.criado_em') + ' AS criado_em' +
    ' FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id AND u.deleted_at IS NULL WHERE s.token_hash = $1 AND s.expira_em > now()',
    [sha(token)]
  );
}
const encerrarSessao = (token) => pool.query('DELETE FROM sessoes WHERE token_hash = $1', [sha(token)]);
const limparSessoesExpiradas = () => pool.query('DELETE FROM sessoes WHERE expira_em <= now()');

/* ---------- recuperação de senha administrativa ---------- */

// Gera token aleatório e guarda somente seu hash.
async function criarTokenRecuperacao(usuarioId) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha(token);

  const usuario = await porId(usuarioId);

  if (!usuario || usuario.papel !== 'admin') {
    throw new Error('Conta administrativa não encontrada.');
  }

  // Invalida solicitações anteriores.
  await pool.query(
    'DELETE FROM recuperacao_senhas WHERE usuario_id = $1',
    [usuarioId]
  );

  await pool.query(
    `INSERT INTO recuperacao_senhas
      (usuario_id, token_hash, expira_em)
     VALUES ($1, $2, now() + interval '15 minutes')`,
    [usuarioId, tokenHash]
  );

  return token;
}

// Valida o token e atualiza a senha em uma única transação.
async function redefinirSenhaAdmin(token, novaSenha) {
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
          AND u.papel = 'admin' AND u.deleted_at IS NULL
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

    // Encerra todas as sessões anteriores do administrador.
    await client.query(
      'DELETE FROM sessoes WHERE usuario_id = $1',
      [usuarioId]
    );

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
  ErroUnico,
  porEmail,
  porUsuario,
  porId,
  contaAdmins,
  criarUsuario,
  renomearUsuario,
  promoverAdmin,
  excluirUsuario,
  restaurarUsuario,
  atualizarUsuario,
  listarUsuarios,
  registrarFalhaLogin,
  limparFalhasLogin,
  registrarAuditoria,
  consultarAuditoria,
  exportarAuditoria,
  listarPontuacoes,
  adicionarPontuacao,
  zerarPontuacoesUsuario,
  zerarTodasPontuacoes,
  ranking,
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
