'use strict';
// db.js exige DATABASE_URL ao carregar, mas estes testes não conectam.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://u:p@localhost:5432/sem_conexao';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const db = require('../db');

test('RF1: senha nova é guardada com bcrypt, nunca em texto puro', () => {
  const hash = db.hashSenha('senha-secreta-123');
  assert.match(hash, /^\$2[aby]\$12\$/);
  assert.ok(!hash.includes('senha-secreta-123'));
  assert.equal(db.precisaAtualizarHash(hash), false);
});

test('RF1: bcrypt aceita a senha certa e rejeita a errada', () => {
  const hash = db.hashSenha('correta-123');
  assert.equal(db.confereSenha('correta-123', hash), true);
  assert.equal(db.confereSenha('errada-123', hash), false);
});

test('RF1: hash legado scrypt continua válido e é marcado para migração', () => {
  const sal = crypto.randomBytes(16).toString('hex');
  const legado = sal + ':' + crypto.scryptSync('antiga-123', sal, 64).toString('hex');
  assert.equal(db.confereSenha('antiga-123', legado), true);
  assert.equal(db.confereSenha('outra-123', legado), false);
  assert.equal(db.precisaAtualizarHash(legado), true);
});

test('RF1: hash inválido não autentica', () => {
  assert.equal(db.confereSenha('qualquer', 'disabled-test-account'), false);
  assert.equal(db.confereSenha('qualquer', ''), false);
});
