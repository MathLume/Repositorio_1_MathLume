'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { once } = require('node:events');

const temBanco = !!process.env.DATABASE_URL;
const banco = temBanco ? require('../db') : null;
const porta = 39000 + (process.pid % 1000);
const base = 'http://127.0.0.1:' + porta;
let processo = null;
let logs = '';

test.before(async () => {
  if (!temBanco) return;
  processo = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(porta) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  processo.stdout.on('data', (d) => { logs += d.toString(); });
  processo.stderr.on('data', (d) => { logs += d.toString(); });
  let pronto = false;
  for (let i = 0; i < 100; i++) {
    if (processo.exitCode !== null) break;
    try {
      const resposta = await fetch(base + '/api/ranking');
      if (resposta.status < 500) { pronto = true; break; }
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(pronto, 'API não iniciou. Logs: ' + logs);
});

test('API: requisição administrativa sem sessão retorna 401', { skip: !temBanco }, async () => {
  const resposta = await fetch(base + '/api/admin/usuarios');
  assert.equal(resposta.status, 401);
});

async function tokenDo(email) {
  const usuario = await banco.porEmail(email);
  assert.ok(usuario, 'usuário de teste não encontrado: ' + email);
  return banco.criarSessao(usuario.id);
}

test('API: visitante sem permissão recebe 403', { skip: !temBanco }, async () => {
  const token = await tokenDo('n3_teste_5@example.test');
  const resposta = await fetch(base + '/api/admin/usuarios', {
    headers: { Authorization: 'Bearer ' + token }
  });
  assert.equal(resposta.status, 403);
});

test('API: operador sem permissão recebe 403', { skip: !temBanco }, async () => {
  const token = await tokenDo('n3_teste_2@example.test');
  const resposta = await fetch(base + '/api/admin/usuarios', {
    headers: { Authorization: 'Bearer ' + token }
  });
  assert.equal(resposta.status, 403);
});

test('API: administrador autorizado recebe 200', { skip: !temBanco }, async () => {
  const token = await tokenDo('n3_teste_1@example.test');
  const resposta = await fetch(base + '/api/admin/usuarios', {
    headers: { Authorization: 'Bearer ' + token }
  });
  assert.equal(resposta.status, 200);
  const corpo = await resposta.json();
  assert.ok(Array.isArray(corpo.usuarios));
});

test.after(async () => {
  if (processo && processo.exitCode === null) {
    const finalizado = once(processo, 'exit');
    processo.kill('SIGTERM');
    await finalizado;
  }
  if (banco) await banco.fechar();
});

test('API: exportação CSV é restrita e mascara dados sensíveis e fórmulas', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail('n3_teste_1@example.test');
  await banco.gravarAuditoria({
    atorId: admin.id,
    acao: 'teste:csv',
    entidade: 'teste',
    entidadeId: '=2+2',
    ip: '192.0.2.123',
    dadosDepois: { email: 'maria@example.test', token: 'segredo-temporario', valor: '=1+1' }
  });
  const visitante = await tokenDo('n3_teste_5@example.test');
  const negada = await fetch(base + '/api/admin/auditoria/exportar?acao=teste%3Acsv', {
    headers: { Authorization: 'Bearer ' + visitante }
  });
  assert.equal(negada.status, 403);

  const tokenAdmin = await banco.criarSessao(admin.id);
  const resposta = await fetch(base + '/api/admin/auditoria/exportar?acao=teste%3Acsv', {
    headers: { Authorization: 'Bearer ' + tokenAdmin }
  });
  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get('content-type'), /text\/csv/);
  const csv = await resposta.text();
  assert.match(csv, /'=2\+2/);
  assert.match(csv, /m\*\*\*@example\.test/);
  assert.match(csv, /192\.0\.2\.\*\*\*/);
  assert.match(csv, /\[redigido\]/);
  assert.doesNotMatch(csv, /segredo-temporario/);
});

test('API: administrador pode atualizar cadastro e perfil do usuário', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail('n3_teste_1@example.test');
  const operador = await banco.porEmail('n3_teste_2@example.test');
  const token = await banco.criarSessao(admin.id);
  const resposta = await fetch(base + '/api/admin/usuarios/' + operador.id, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'n3_teste_2_api', email: operador.email, perfil: 'operador' })
  });
  assert.equal(resposta.status, 200);
  assert.equal((await banco.porEmail(operador.email)).usuario, 'n3_teste_2_api');
  const restaurar = await fetch(base + '/api/admin/usuarios/' + operador.id, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'n3_teste_2', email: operador.email, perfil: 'operador' })
  });
  assert.equal(restaurar.status, 200);
});
