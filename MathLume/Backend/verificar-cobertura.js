'use strict';

const { spawnSync } = require('node:child_process');

const resultado = spawnSync(
  process.execPath,
  ['--experimental-test-coverage', '--test', 'test/n3-validacoes.test.js'],
  { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] }
);

process.stdout.write(resultado.stdout || '');
process.stderr.write(resultado.stderr || '');

if (resultado.status !== 0) process.exit(resultado.status || 1);

const linha = (resultado.stdout + '\n' + resultado.stderr)
  .split(/\r?\n/)
  .find((texto) => texto.includes('validacoes.js') && /\d+(?:\.\d+)?/.test(texto));

if (!linha) {
  console.error('Não foi possível localizar a cobertura de validacoes.js.');
  process.exit(1);
}

const percentuais = linha.match(/\d+(?:\.\d+)?/g);
const coberturaLinhas = percentuais ? Number(percentuais[0]) : NaN;

if (!Number.isFinite(coberturaLinhas) || coberturaLinhas < 70) {
  console.error('Cobertura de linhas de validacoes.js abaixo de 70%.');
  process.exit(1);
}

console.log('Cobertura de linhas de validacoes.js: ' + coberturaLinhas + '% (mínimo: 70%).');
