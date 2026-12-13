'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const validacoes = require('../validacoes');
const { gerarTokenRecuperacao, hashToken } = require('../seguranca');

const cadastro = {
  usuario: 'Maria_Teste',
  email: 'MARIA@example.test',
  senha: 'SenhaForte!2026'
};

test('aceita cadastro válido', () => {
  assert.equal(validacoes.validarNovoUsuario(cadastro).usuario, 'Maria_Teste');
});
test('remove espaços externos do nome', () => {
  assert.equal(validacoes.validarNovoUsuario({...cadastro, usuario:'  Maria  '}).usuario, 'Maria');
});
test('normaliza e-mail para minúsculas', () => {
  assert.equal(validacoes.validarNovoUsuario(cadastro).email, 'maria@example.test');
});
test('força perfil visitante no cadastro público', () => {
  assert.equal(validacoes.validarNovoUsuario({...cadastro, perfil:'administrador'}).perfil, 'visitante');
});
test('aceita perfil operador no cadastro autorizado', () => {
  assert.equal(validacoes.validarNovoUsuario({...cadastro, perfil:'operador'}, true).perfil, 'operador');
});
test('rejeita perfil desconhecido', () => {
  assert.throws(() => validacoes.validarNovoUsuario({...cadastro, perfil:'root'}, true), /Perfil inválido/);
});
test('rejeita nome curto', () => {
  assert.throws(() => validacoes.validarNovoUsuario({...cadastro, usuario:'ab'}), /3 a 24/);
});
test('rejeita nome longo', () => {
  assert.throws(() => validacoes.validarNovoUsuario({...cadastro, usuario:'a'.repeat(25)}), /3 a 24/);
});
test('rejeita caracteres proibidos no nome', () => {
  assert.throws(() => validacoes.validarNovoUsuario({...cadastro, usuario:'maria teste'}), /só pode ter/);
});
test('rejeita e-mail inválido', () => {
  assert.throws(() => validacoes.validarNovoUsuario({...cadastro, email:'invalido'}), /E-mail inválido/);
});
test('rejeita senha menor que 12 caracteres', () => {
  assert.equal(validacoes.validarSenha('Curta123!'), false);
});
test('rejeita senha acima de 100 caracteres', () => {
  assert.equal(validacoes.validarSenha('a'.repeat(101)), false);
});
test('aceita senha entre 12 e 100 caracteres', () => {
  assert.equal(validacoes.validarSenha('SenhaForte!2026'), true);
});
test('aceita token hexadecimal de 64 caracteres', () => {
  assert.equal(validacoes.validarTokenRecuperacao('a'.repeat(64)), true);
});
test('rejeita token com tamanho incorreto', () => {
  assert.equal(validacoes.validarTokenRecuperacao('a'.repeat(63)), false);
});
test('rejeita token com caractere não hexadecimal', () => {
  assert.equal(validacoes.validarTokenRecuperacao('z'.repeat(64)), false);
});
test('aceita pontuação consistente', () => {
  const r = validacoes.validarPontuacao({pontos:120,nivel:2,comboMax:2,acertos:3,modo:'finito',dificuldade:'facil'});
  assert.equal(r.pontos, 120);
  assert.equal(r.nivel, 2);
});
test('normaliza nível zero para nível um', () => {
  const r = validacoes.validarPontuacao({pontos:0,nivel:0,comboMax:0,acertos:0,modo:'finito',dificuldade:'facil'});
  assert.equal(r.nivel, 1);
});
test('rejeita pontuação negativa', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:-1,nivel:1,comboMax:0,acertos:1,modo:'finito',dificuldade:'facil'}), /Dados da partida/);
});
test('rejeita modo inválido', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:0,acertos:0,modo:'turbo',dificuldade:'facil'}), /Modo ou dificuldade/);
});
test('rejeita dificuldade inválida', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:0,acertos:0,modo:'finito',dificuldade:'extrema'}), /Modo ou dificuldade/);
});
test('rejeita pontuação maior que o limite por acerto', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:100,nivel:1,comboMax:0,acertos:1,modo:'finito',dificuldade:'facil'}), /Pontuação inconsistente/);
});
test('rejeita erros acima do limite', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:0,acertos:0,erros:100001,modo:'finito',dificuldade:'facil'}), /Dados da partida/);
});
test('rejeita duração acima de 24 horas', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:0,acertos:0,duracaoSeg:86401,modo:'finito',dificuldade:'facil'}), /Dados da partida/);
});
test('rejeita combo maior que acertos', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:2,acertos:1,modo:'finito',dificuldade:'facil'}), /Pontuação inconsistente/);
});

test('gera token de recuperação com 256 bits em hexadecimal', () => {
  const token = gerarTokenRecuperacao();
  assert.match(token, /^[a-f0-9]{64}$/);
});
test('gera tokens diferentes em chamadas distintas', () => {
  assert.notEqual(gerarTokenRecuperacao(), gerarTokenRecuperacao());
});
test('gera hash SHA-256 hexadecimal de 64 caracteres', () => {
  assert.match(hashToken('token-teste'), /^[a-f0-9]{64}$/);
});
test('hash é determinístico para o mesmo token', () => {
  assert.equal(hashToken('token-teste'), hashToken('token-teste'));
});
test('hash não armazena o token em texto puro', () => {
  assert.notEqual(hashToken('token-teste'), 'token-teste');
});

test('rejeita resultado de vitória que não seja booleano', () => {
  assert.throws(() => validacoes.validarPontuacao({pontos:0,nivel:1,comboMax:0,acertos:0,modo:'finito',dificuldade:'facil',venceu:'false'}), /booleano/);
});

test('valida atualização administrativa de usuário', () => {
  const r = validacoes.validarAtualizacaoUsuario({usuario:'operador_2',email:'OPERADOR@example.test',perfil:'operador'});
  assert.equal(r.email, 'operador@example.test');
  assert.equal(r.perfil, 'operador');
});
test('rejeita perfil inválido em atualização', () => {
  assert.throws(() => validacoes.validarAtualizacaoUsuario({usuario:'operador_2',email:'operador@example.test',perfil:'root'}), /Perfil inválido/);
});

test('valida atualização própria com e-mail normalizado', () => {
  const r = validacoes.validarAtualizacaoPropria({usuario:'meu_usuario',email:'MEU@example.test'});
  assert.equal(r.email, 'meu@example.test');
});
test('rejeita e-mail inválido em atualização própria', () => {
  assert.throws(() => validacoes.validarAtualizacaoPropria({usuario:'meu_usuario',email:'email-invalido'}), /E-mail inválido/);
});
