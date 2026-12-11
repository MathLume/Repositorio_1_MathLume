'use strict';

const { spawnSync } = require('node:child_process');

const resultado = spawnSync(
  process.execPath,
  ['--experimental-test-coverage', '--test', '--test-concurrency=1'],
  { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] }
);

process.stdout.write(resultado.stdout || '');
process.stderr.write(resultado.stderr || '');

if (resultado.status !== 0) process.exit(resultado.status || 1);

const relatorio = resultado.stdout + '\n' + resultado.stderr;
const modulosN3 = ['db.js', 'validacoes.js', 'seguranca.js'];

for (const modulo of modulosN3) {
  const linha = relatorio.split(/\r?\n/).find((texto) => texto.includes(modulo) && texto.includes('|'));
  if (!linha) {
    console.error('Não foi possível localizar a cobertura de ' + modulo + '.');
    process.exit(1);
  }
  const correspondencia = linha.match(/\|\s*(\d+(?:\.\d+)?)\s*\|/);
  const coberturaLinhas = correspondencia ? Number(correspondencia[1]) : NaN;
  if (!Number.isFinite(coberturaLinhas) || coberturaLinhas < 70) {
    console.error('Cobertura de linhas de ' + modulo + ' abaixo de 70%.');
    process.exit(1);
  }
  console.log('Cobertura de linhas de ' + modulo + ': ' + coberturaLinhas + '% (mínimo: 70%).');
}
