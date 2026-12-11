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
