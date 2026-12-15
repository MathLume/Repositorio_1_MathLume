'use strict';
/*
 * Módulo N3 — Perfis, Permissões e Trilha de Auditoria.
 * EP: pontuacoes (partidas). EP2: usuarios.
 * - Sem login => 401; sem permissão => 403. Perfil vem do banco, nunca do navegador.
 * - Alteração da EP + auditoria na MESMA transação (falha na auditoria = ROLLBACK).
 * - SQL sempre parametrizado ($1, $2, ...).
 * - Variante A/B/C por N3_VARIANT (último dígito da matrícula); sem ela, rotas de variante => 409.
 */
const crypto = require('node:crypto');
const db = require('./db');
const { validateEP: validateEPData, sha256 } = require('./n3-validation');
const { shouldLockAccount, nextVersionNumber } = require('./n3-variant-rules');

const pool = db.pool;
const VARIANT = String(process.env.N3_VARIANT || '').toUpperCase();
const ALLOWED_VARIANTS = ['A', 'B', 'C'];
const PROFILES = ['Administrador', 'Operador', 'Visitante'];
const AUDIT_ACTIONS = ['create','update','delete','restore','login','failed_login','login_lock','manual_unlock','password_change','version_restore'];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const json = (status, body) => ({ status, body });
function validateEP(body) {
  try { return validateEPData(body); } catch (e) { throw new HttpError(400, e.message); }
}
// X-Forwarded-For só é confiável atrás de proxy conhecido (TRUST_PROXY=1);
// caso contrário o cliente forjaria o IP gravado na auditoria.
function ip(req) {
  if (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']) {
    return String(req.headers['x-forwarded-for']).split(',')[0].trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new HttpError(413, 'Corpo muito grande.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new HttpError(400, 'JSON inválido.'); }
}
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await fn(client);
    await client.query('COMMIT');
    return value;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
}

/* ---------- autenticação e autorização ---------- */
async function auth(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const user = token ? await db.usuarioDaSessao(token) : null;
  if (!user) throw new HttpError(401, 'Faça login para continuar.');
  const profile = await pool.query(
    `SELECT p.nome FROM n3_user_profiles up
       JOIN n3_profiles p ON p.id = up.profile_id
      WHERE up.user_id = $1`, [user.id]);
  // Conta legada sem perfil N3: admin => Administrador, usuario => Operador.
  user.n3_profile = profile.rowCount ? profile.rows[0].nome
    : (user.papel === 'admin' ? 'Administrador' : 'Operador');
  return user;
}
function requireRole(user, roles) {
  if (!roles.includes(user.n3_profile)) {
    throw new HttpError(403, 'Seu perfil não tem permissão para esta ação.');
  }
}
// Perfil padrão de conta nova, sem sobrescrever perfil já atribuído.
async function ensureProfile(userId, profileName) {
  await pool.query(
    `INSERT INTO n3_user_profiles (user_id, profile_id)
     SELECT $1, id FROM n3_profiles WHERE nome = $2
     ON CONFLICT (user_id) DO NOTHING`, [userId, profileName]);
}

/* ---------- auditoria (mesmo client da transação) ---------- */
async function audit(client, actorId, action, entityId, before, after, req) {
  await client.query(
    `INSERT INTO n3_audit (actor_user_id, action, entity_type, entity_id, occurred_at, ip_address, before_data, after_data)
     VALUES ($1,$2,$3,$4,now(),$5,$6::jsonb,$7::jsonb)`,
    [actorId, action, action === 'password_change' ? 'account' : 'pontuacoes',
     entityId == null ? actorId : String(entityId), ip(req),
     before == null ? null : JSON.stringify(before),
     after == null ? null : JSON.stringify(after)]);
}

/* ---------- variante C: versões ---------- */
// EP antiga sem versões: o estado anterior entra como v1 antes da nova versão.
async function addVersion(client, entityId, before, after, actorId) {
  if (VARIANT !== 'C') return;
  const current = await client.query(
    'SELECT COALESCE(MAX(version_number),0)::int AS n FROM n3_ep_versions WHERE entity_id=$1', [entityId]);
  let max = current.rows[0].n;
  if (max === 0 && before) {
    await client.query(
      'INSERT INTO n3_ep_versions(entity_id,version_number,data,created_by) VALUES($1,1,$2::jsonb,$3)',
      [entityId, JSON.stringify(before), actorId]);
    max = 1;
  }
  await client.query(
    'INSERT INTO n3_ep_versions(entity_id,version_number,data,created_by) VALUES($1,$2,$3::jsonb,$4)',
    [entityId, nextVersionNumber(max), JSON.stringify(after), actorId]);
}

/* ---------- CRUD da EP ---------- */
const EP_UPDATE_SQL = `UPDATE pontuacoes SET pontos=$2,nivel=$3,combo_max=$4,acertos=$5,modo=$6,
  dificuldade=$7,venceu=$8,erros=$9,duracao_seg=$10 WHERE id=$1 RETURNING *`;
const epParams = (id, d) => [id,d.pontos,d.nivel,d.combo_max,d.acertos,d.modo,d.dificuldade,d.venceu,d.erros,d.duracao_seg];

async function createEP(user, req, body) {
  const data = validateEP(body);
  const id = crypto.randomBytes(8).toString('hex');
  return transaction(async (client) => {
    const result = await client.query(
      `INSERT INTO pontuacoes(id,usuario_id,pontos,nivel,combo_max,acertos,modo,dificuldade,venceu,erros,duracao_seg)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [id,user.id,data.pontos,data.nivel,data.combo_max,data.acertos,data.modo,data.dificuldade,data.venceu,data.erros,data.duracao_seg]);
    await audit(client, user.id, 'create', id, null, result.rows[0], req);
    await addVersion(client, id, null, result.rows[0], user.id);
    return result.rows[0];
  });
}
async function updateEP(user, req, id, body) {
  return transaction(async (client) => {
    const old = await client.query(
      'SELECT * FROM pontuacoes WHERE id=$1 AND excluido_em IS NULL FOR UPDATE', [id]);
    if (!old.rowCount) throw new HttpError(404, 'Registro não encontrado.');
    const before = old.rows[0];
    // IDOR: Operador só edita os próprios registros, mesmo trocando o id na URL.
    if (user.n3_profile !== 'Administrador' && before.usuario_id !== user.id) {
      throw new HttpError(403, 'Você só pode editar seus próprios registros.');
    }
    const result = await client.query(EP_UPDATE_SQL, epParams(id, validateEP(body)));
    await audit(client, user.id, 'update', id, before, result.rows[0], req);
    await addVersion(client, id, before, result.rows[0], user.id);
    return result.rows[0];
  });
}
async function softDelete(user, req, id) {
  requireRole(user, ['Administrador']);
  return transaction(async (client) => {
    const old = await client.query(
      'SELECT * FROM pontuacoes WHERE id=$1 AND excluido_em IS NULL FOR UPDATE', [id]);
    if (!old.rowCount) throw new HttpError(404, 'Registro não encontrado.');
    const result = await client.query(
      'UPDATE pontuacoes SET excluido_em=now() WHERE id=$1 RETURNING *', [id]);
    await audit(client, user.id, 'delete', id, old.rows[0], result.rows[0], req);
    await addVersion(client, id, old.rows[0], result.rows[0], user.id);
    return { ok: true };
  });
}
async function restoreEP(user, req, id) {
  requireRole(user, ['Administrador']);
  return transaction(async (client) => {
    const old = await client.query(
      'SELECT * FROM pontuacoes WHERE id=$1 AND excluido_em IS NOT NULL FOR UPDATE', [id]);
    if (!old.rowCount) throw new HttpError(404, 'Registro removido não encontrado.');
    const result = await client.query(
      'UPDATE pontuacoes SET excluido_em=NULL WHERE id=$1 RETURNING *', [id]);
    await audit(client, user.id, 'restore', id, old.rows[0], result.rows[0], req);
    await addVersion(client, id, old.rows[0], result.rows[0], user.id);
    return result.rows[0];
  });
}
// Matriz: listar/ver é permitido aos três perfis.
async function listEP(url) {
  const page = Math.max(1, Math.min(100000, Number(url.searchParams.get('page')) || 1));
  const result = await pool.query(
    `SELECT p.*, u.usuario AS autor FROM pontuacoes p
       JOIN usuarios u ON u.id=p.usuario_id
      WHERE p.excluido_em IS NULL ORDER BY p.criado_em DESC LIMIT $1 OFFSET $2`,
    [20, (page - 1) * 20]);
  return { items: result.rows, page, perPage: 20 };
}
async function getEP(id) {
  const result = await pool.query(
    `SELECT p.*, u.usuario AS autor FROM pontuacoes p
       JOIN usuarios u ON u.id=p.usuario_id
      WHERE p.id=$1 AND p.excluido_em IS NULL`, [id]);
  if (!result.rowCount) throw new HttpError(404, 'Registro não encontrado.');
  return result.rows[0];
}

/* ---------- auditoria: consulta e CSV (RF5, só Administrador) ---------- */
function auditFilters(url) {
  const values = []; const where = [];
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const userId = url.searchParams.get('user');
  const action = url.searchParams.get('action');
  for (const [name, value] of [['from',from],['to',to]]) {
    if (value && Number.isNaN(Date.parse(value))) {
      throw new HttpError(400, `Parâmetro ${name} deve ser uma data válida.`);
    }
  }
  if (action && !AUDIT_ACTIONS.includes(action)) where.push('false'); // filtro literal, sem bypass
  if (from) { values.push(from); where.push(`a.occurred_at >= $${values.length}::timestamptz`); }
  if (to) { values.push(to); where.push(`a.occurred_at < ($${values.length}::date + interval '1 day')`); }
  if (userId) { values.push(userId); where.push(`a.actor_user_id = $${values.length}`); }
  if (action && AUDIT_ACTIONS.includes(action)) { values.push(action); where.push(`a.action = $${values.length}`); }
  return { values, whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '' };
}
const AUDIT_SELECT = `SELECT a.id,a.action,a.entity_type,a.entity_id,a.occurred_at,
  a.before_data,a.after_data,u.usuario AS ator,a.ip_address AS ip
  FROM n3_audit a LEFT JOIN usuarios u ON u.id=a.actor_user_id`;
async function auditList(user, url) {
  requireRole(user, ['Administrador']);
  const page = Math.max(1, Math.min(100000, Number(url.searchParams.get('page')) || 1));
  const { values, whereSql } = auditFilters(url);
  values.push(20, (page - 1) * 20);
  const result = await pool.query(
    `${AUDIT_SELECT} ${whereSql} ORDER BY a.occurred_at DESC, a.id DESC LIMIT $${values.length-1} OFFSET $${values.length}`,
    values);
  return { items: result.rows, page, perPage: 20 };
}
function maskIp(value) {
  if (!value) return '[indisponível]';
  const text = String(value);
  if (text.includes(':')) return '[IPv6 mascarado]';
  const parts = text.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.***.***` : '[mascarado]';
}
async function auditCsv(user, url) {
  requireRole(user, ['Administrador']);
  const { values, whereSql } = auditFilters(url);
  values.push(10000);
  const result = await pool.query(
    `${AUDIT_SELECT} ${whereSql} ORDER BY a.occurred_at DESC, a.id DESC LIMIT $${values.length}`, values);
  // Minimização LGPD: IP mascarado. Prefixo ' evita injeção de fórmula em planilha.
  const esc = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = [['id','acao','entidade','registro','data_utc','ator','ip','antes','depois'],
    ...result.rows.map((row) => [row.id,row.action,row.entity_type,row.entity_id,
      row.occurred_at.toISOString?.() || row.occurred_at, row.ator, maskIp(row.ip),
      JSON.stringify(row.before_data), JSON.stringify(row.after_data)])];
  return rows.map((row) => row.map(esc).join(',')).join('\r\n');
}

/* ---------- login e variante A ---------- */
async function recordLogin(userId, success, req) {
  await pool.query(
    `INSERT INTO n3_audit(actor_user_id,action,entity_type,entity_id,occurred_at,ip_address)
     VALUES($1,$2,'session',$1,now(),$3)`,
    [userId, success ? 'login' : 'failed_login', ip(req)]);
}
async function isLoginLocked(email) {
  if (VARIANT !== 'A') return false;
  const key = sha256(String(email || '').trim().toLowerCase());
  const result = await pool.query(
    'SELECT 1 FROM n3_login_locks WHERE email_key=$1 AND locked_until>now()', [key]);
  return result.rowCount > 0;
}
// A: 5 falhas seguidas (após o último sucesso) em 10 min => bloqueio de 15 min.
async function loginAttempt(email, success, req) {
  if (VARIANT !== 'A') return;
  const key = sha256(String(email || '').trim().toLowerCase());
  await pool.query(
    'INSERT INTO n3_login_attempts(email_key,success,ip_address) VALUES($1,$2,$3)',
    [key, success, ip(req)]);
  if (success) return;
  const failures = await pool.query(
    `SELECT count(*)::int AS n FROM n3_login_attempts
      WHERE email_key=$1 AND success=false
        AND occurred_at >= now() - interval '10 minutes'
        AND occurred_at > COALESCE(
          (SELECT max(occurred_at) FROM n3_login_attempts WHERE email_key=$1 AND success=true),
          '-infinity'::timestamptz)`, [key]);
  if (shouldLockAccount(failures.rows[0].n, 10)) {
    await pool.query(
      `INSERT INTO n3_login_locks(email_key,locked_until) VALUES($1,now()+interval '15 minutes')
       ON CONFLICT(email_key) DO UPDATE SET locked_until=GREATEST(n3_login_locks.locked_until,EXCLUDED.locked_until)`,
      [key]);
    await pool.query(
      `INSERT INTO n3_audit(action,entity_type,entity_id,occurred_at,ip_address,after_data)
       VALUES('login_lock','account',$1,now(),$2,$3::jsonb)`,
      [key, ip(req), JSON.stringify({ duration_minutes: 15, failures: failures.rows[0].n })]);
  }
}

/* ---------- variantes ---------- */
function requireVariant() {
  if (!ALLOWED_VARIANTS.includes(VARIANT)) {
    throw new HttpError(409, 'Defina N3_VARIANT=A, B ou C após confirmar o último dígito da matrícula.');
  }
}
// B é pública: quem esqueceu a senha não tem sessão.
async function resetRequest(req) {
  requireVariant();
  if (VARIANT !== 'B') throw new HttpError(404, 'Rota N3 não encontrada.');
  const body = await readBody(req);
  const email = String(body.email || '').trim().toLowerCase();
  const user = email ? await db.porEmail(email) : null;
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    await pool.query('DELETE FROM n3_password_reset_tokens WHERE user_id=$1', [user.id]);
    // Banco guarda só o hash do token; validade de 30 minutos.
    await pool.query(
      `INSERT INTO n3_password_reset_tokens(user_id,token_hash,expires_at)
       VALUES($1,$2,now()+interval '30 minutes')`, [user.id, sha256(token)]);
    // E-mail simulado em log (permitido). Em produção: envio real, nunca logar token.
    console.log(`[N3 reset simulado] usuário=${user.id} token=${token}`);
  }
  return { ok: true, message: 'Se a conta existir, instruções foram registradas.' }; // anti-enumeração
}
async function resetConfirm(req) {
  requireVariant();
  if (VARIANT !== 'B') throw new HttpError(404, 'Rota N3 não encontrada.');
  const body = await readBody(req);
  if (typeof body.token !== 'string' || typeof body.password !== 'string' || body.password.length < 10) {
    throw new HttpError(400, 'Token ou senha inválidos.');
  }
  await transaction(async (client) => {
    const found = await client.query(
      `SELECT id,user_id FROM n3_password_reset_tokens
        WHERE token_hash=$1 AND expires_at>now() AND used_at IS NULL FOR UPDATE`,
      [sha256(body.token)]);
    if (!found.rowCount) throw new HttpError(400, 'Token inválido ou expirado.');
    const { id: tokenId, user_id: userId } = found.rows[0];
    await client.query('UPDATE usuarios SET senha_hash=$1 WHERE id=$2',
      [db.hashSenha(body.password), userId]);
    await client.query('UPDATE n3_password_reset_tokens SET used_at=now() WHERE id=$1', [tokenId]); // uso único
    await client.query('DELETE FROM sessoes WHERE usuario_id=$1', [userId]);
    await audit(client, userId, 'password_change', userId,
      { password_hash: '[redacted]' }, { password_hash: '[redacted]' }, req);
  });
  return { ok: true };
}
async function variantRoute(user, req, path, method) {
  requireVariant();
  if (VARIANT === 'A' && path === '/api/n3/variant/unlock' && method === 'POST') {
    requireRole(user, ['Administrador']);
    const body = await readBody(req);
    const key = sha256(String(body.email || '').trim().toLowerCase());
    await transaction(async (client) => {
      await client.query('DELETE FROM n3_login_locks WHERE email_key=$1', [key]);
      // Limpa as falhas da janela, senão a próxima falha rebloquearia na hora.
      await client.query('DELETE FROM n3_login_attempts WHERE email_key=$1 AND success=false', [key]);
      await client.query(
        `INSERT INTO n3_audit(actor_user_id,action,entity_type,entity_id,occurred_at,ip_address,after_data)
         VALUES($1,'manual_unlock','account',$2,now(),$3,'{}'::jsonb)`, [user.id, key, ip(req)]);
    });
    return { ok: true };
  }
  if (VARIANT === 'C' && path.startsWith('/api/n3/variant/versions/') && method === 'GET') {
    requireRole(user, ['Administrador']);
    const id = decodeURIComponent(path.split('/').pop());
    const result = await pool.query(
      `SELECT version_number,data,created_by,created_at FROM n3_ep_versions
        WHERE entity_id=$1 ORDER BY version_number DESC`, [id]);
    return { versions: result.rows };
  }
  if (VARIANT === 'C' && path.startsWith('/api/n3/variant/restore/') && method === 'POST') {
    requireRole(user, ['Administrador']);
    const id = decodeURIComponent(path.split('/').pop());
    const body = await readBody(req);
    const version = Number(body.version);
    if (!Number.isInteger(version) || version < 1) throw new HttpError(400, 'Informe a versão a restaurar.');
    return transaction(async (client) => {
      const found = await client.query(
        'SELECT data FROM n3_ep_versions WHERE entity_id=$1 AND version_number=$2', [id, version]);
      if (!found.rowCount) throw new HttpError(404, 'Versão não encontrada.');
      const old = await client.query('SELECT * FROM pontuacoes WHERE id=$1 FOR UPDATE', [id]);
      if (!old.rowCount) throw new HttpError(404, 'Registro não encontrado.');
      const data = validateEP(found.rows[0].data);
      const result = await client.query(
        `UPDATE pontuacoes SET pontos=$2,nivel=$3,combo_max=$4,acertos=$5,modo=$6,
           dificuldade=$7,venceu=$8,erros=$9,duracao_seg=$10,excluido_em=NULL
          WHERE id=$1 RETURNING *`, epParams(id, data));
      await addVersion(client, id, old.rows[0], result.rows[0], user.id); // restaurar gera nova versão
      await audit(client, user.id, 'version_restore', id, old.rows[0], result.rows[0], req);
      return { item: result.rows[0] };
    });
  }
  throw new HttpError(404, 'Rota N3 não encontrada.');
}

/* ---------- usuários e perfis ---------- */
async function listUsers(user) {
  requireRole(user, ['Administrador']);
  const result = await pool.query(
    `SELECT u.id,u.usuario,u.email,u.papel,u.criado_em,p.nome AS perfil
       FROM usuarios u
       LEFT JOIN n3_user_profiles up ON up.user_id=u.id
       LEFT JOIN n3_profiles p ON p.id=up.profile_id
      ORDER BY u.criado_em DESC`);
  return { users: result.rows };
}
async function assignProfile(user, req) {
  requireRole(user, ['Administrador']);
  const body = await readBody(req);
  if (!PROFILES.includes(body.profile)) throw new HttpError(400, 'Perfil inválido.');
  return transaction(async (client) => {
    const target = await client.query('SELECT id FROM usuarios WHERE id=$1', [body.userId]);
    const profile = await client.query('SELECT id FROM n3_profiles WHERE nome=$1', [body.profile]);
    if (!target.rowCount || !profile.rowCount) throw new HttpError(404, 'Usuário ou perfil não encontrado.');
    const before = await client.query(
      `SELECT p.nome FROM n3_user_profiles up JOIN n3_profiles p ON p.id=up.profile_id WHERE up.user_id=$1`,
      [body.userId]);
    await client.query(
      `INSERT INTO n3_user_profiles(user_id,profile_id) VALUES($1,$2)
       ON CONFLICT(user_id) DO UPDATE SET profile_id=EXCLUDED.profile_id`,
      [body.userId, profile.rows[0].id]);
    await client.query(
      `INSERT INTO n3_audit(actor_user_id,action,entity_type,entity_id,occurred_at,ip_address,before_data,after_data)
       VALUES($1,'update','account',$2,now(),$3,$4::jsonb,$5::jsonb)`,
      [user.id, String(body.userId), ip(req),
       JSON.stringify({ perfil: before.rows[0]?.nome || null }),
       JSON.stringify({ perfil: body.profile })]);
    return { ok: true };
  });
}

/* ---------- roteador ---------- */
async function handle(req, url) {
  if (!url.pathname.startsWith('/api/n3/')) return null;
  try {
    const path = url.pathname; const method = req.method;
    if (path === '/api/n3/variant/status' && method === 'GET') {
      return json(200, { variant: VARIANT || 'PENDENTE', supported: ALLOWED_VARIANTS });
    }
    if (path === '/api/n3/variant/reset/request' && method === 'POST') return json(200, await resetRequest(req));
    if (path === '/api/n3/variant/reset/confirm' && method === 'POST') return json(200, await resetConfirm(req));

    const user = await auth(req);
    if (path === '/api/n3/me' && method === 'GET') {
      return json(200, { usuario: { id: user.id, usuario: user.usuario, email: user.email, perfil: user.n3_profile } });
    }
    if (path === '/api/n3/ep' && method === 'GET') return json(200, await listEP(url));
    if (path === '/api/n3/ep' && method === 'POST') {
      requireRole(user, ['Operador','Administrador']);
      return json(201, { item: await createEP(user, req, await readBody(req)) });
    }
    const epMatch = path.match(/^\/api\/n3\/ep\/([A-Za-z0-9_-]+)$/);
    if (epMatch && method === 'GET') return json(200, { item: await getEP(epMatch[1]) });
    if (epMatch && method === 'PATCH') {
      requireRole(user, ['Operador','Administrador']);
      return json(200, { item: await updateEP(user, req, epMatch[1], await readBody(req)) });
    }
    if (epMatch && method === 'DELETE') return json(200, await softDelete(user, req, epMatch[1]));
    const restoreMatch = path.match(/^\/api\/n3\/ep\/([A-Za-z0-9_-]+)\/restore$/);
    if (restoreMatch && method === 'POST') return json(200, { item: await restoreEP(user, req, restoreMatch[1]) });
    if (path === '/api/n3/audit' && method === 'GET') return json(200, await auditList(user, url));
    if (path === '/api/n3/audit.csv' && method === 'GET') {
      return { status: 200, body: await auditCsv(user, url),
        headers: { 'Content-Type': 'text/csv; charset=utf-8',
                   'Content-Disposition': 'attachment; filename="mathlume-auditoria.csv"' } };
    }
    if (path === '/api/n3/users' && method === 'GET') return json(200, await listUsers(user));
    if (path === '/api/n3/users/profile' && method === 'POST') return json(200, await assignProfile(user, req));
    if (path.startsWith('/api/n3/variant/')) return json(200, await variantRoute(user, req, path, method));
    throw new HttpError(404, 'Rota N3 não encontrada.');
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { erro: e.message });
    console.error('N3:', e);
    return json(500, { erro: 'Erro interno do módulo N3.' });
  }
}

module.exports = { handle, VARIANT, loginAttempt, isLoginLocked, recordLogin, ensureProfile,
  _internals: { auth, requireRole, audit, maskIp, auditFilters, HttpError } };
