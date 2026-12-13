'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pode } = require('../permissoes');
const { avaliarBloqueio } = require('../bloqueio-login');
const min = 60 * 1000;

test('visitante so le pontuacoes', () => {
  assert.equal(pode('visitante', 'ler_pontuacoes'), true);
  assert.equal(pode('visitante', 'criar_pontuacao'), false);
});
test('usuario cria e edita, mas nao exclui', () => {
  assert.equal(pode('usuario', 'criar_pontuacao'), true);
  assert.equal(pode('usuario', 'excluir_pontuacao'), false);
});
test('admin ve auditoria e gerencia perfis', () => {
  assert.equal(pode('admin', 'ver_auditoria'), true);
  assert.equal(pode('admin', 'gerenciar_perfis'), true);
});
test('perfil desconhecido nao pode nada', () => {
  assert.equal(pode('ninguem', 'ler_pontuacoes'), false);
});
test('4 falhas nao bloqueiam', () => {
  const a = 100 * min;
  assert.equal(avaliarBloqueio([a - 4*min, a - 3*min, a - 2*min, a - min], a).bloqueado, false);
});
test('5a falha em 10 minutos bloqueia (caso de borda)', () => {
  const a = 100 * min;
  assert.equal(avaliarBloqueio([a - 4*min, a - 3*min, a - 2*min, a - min, a], a).bloqueado, true);
});
test('falhas fora da janela de 10 minutos nao contam', () => {
  const a = 100 * min;
  assert.equal(avaliarBloqueio([a - 30*min, a - 29*min, a - 28*min, a - 27*min, a], a).bloqueado, false);
});
test('bloqueio termina apos 15 minutos', () => {
  const t = 100 * min;
  const f = [t, t + min, t + 2*min, t + 3*min, t + 4*min];
  assert.equal(avaliarBloqueio(f, t + 16*min).bloqueado, false);
});
