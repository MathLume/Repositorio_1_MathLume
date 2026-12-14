'use strict';
/* ==========================================================
   N3 (RF5) — carga de auditoria e medição da consulta
   Gera 10 mil registros fictícios na tabela auditoria e mede
   a consulta paginada (20 itens) com filtro, para conferir o
   critério "abaixo de 500 ms com 10 mil registros".

   Uso (dentro de MathLume/Backend, com DATABASE_URL no .env,
   de preferência numa branch de teste do Neon):
     node db/gerar_carga.js            gera e mede
     node db/gerar_carga.js --limpar   apaga só a carga gerada
   Os registros gerados têm ator_usuario = 'carga-n3'.
   ========================================================== */
require('../env');
const banco = require('../db');

const TOTAL = 10000;
const ACOES = ['login', 'falha_login', 'criacao', 'alteracao', 'exclusao', 'restauracao', 'bloqueio'];

async function gerar() {
  const linhas = [];
  for (let i = 0; i < TOTAL; i++) {
    linhas.push([
      null, 'carga-n3', ACOES[i % ACOES.length], 'usuarios',
      'carga' + (i % 500), '127.0.0.1',
      null, JSON.stringify({ sequencia: i })
    ]);
  }
  // Insere em lotes com uma única consulta parametrizada por lote.
  const LOTE = 1000;
  for (let ini = 0; ini < linhas.length; ini += LOTE) {
    const parte = linhas.slice(ini, ini + LOTE);
    const valores = [];
    const params = [];
    parte.forEach((linha, j) => {
      const base = j * 8;
      valores.push('($' + (base + 1) + ',$' + (base + 2) + ',$' + (base + 3) + ',$' + (base + 4) +
        ',$' + (base + 5) + ',$' + (base + 6) + ',$' + (base + 7) + '::jsonb,$' + (base + 8) + '::jsonb)');
      params.push(...linha);
    });
    await banco.pool.query(
      'INSERT INTO auditoria (ator_id, ator_usuario, acao, entidade, entidade_id, ip, valores_antes, valores_depois) VALUES ' +
      valores.join(', '), params);
    console.log('inseridos ' + Math.min(ini + LOTE, TOTAL) + '/' + TOTAL);
  }
}

async function medir() {
  const filtros = { pagina: 1, limite: 20, deslocamento: 0, de: null, ate: null, acao: 'login', ator: 'carga-n3' };
  // Uma consulta de aquecimento (o Neon pode estar "dormindo").
  await banco.consultarAuditoria(filtros);
  const tempos = [];
  for (let i = 0; i < 5; i++) {
    const t0 = process.hrtime.bigint();
    const { registros, total } = await banco.consultarAuditoria(filtros);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    tempos.push(ms);
    console.log('consulta ' + (i + 1) + ': ' + ms.toFixed(1) + ' ms (' +
      registros.length + ' registros da página, total filtrado ' + total + ')');
  }
  tempos.sort((a, b) => a - b);
  const mediana = tempos[Math.floor(tempos.length / 2)];
  console.log('mediana: ' + mediana.toFixed(1) + ' ms — critério RF5: abaixo de 500 ms com 10 mil registros: ' +
    (mediana < 500 ? 'OK' : 'NÃO ATINGIDO'));
  return mediana;
}

async function limpar() {
  const r = await banco.pool.query("DELETE FROM auditoria WHERE ator_usuario = 'carga-n3'");
  console.log('carga removida: ' + r.rowCount + ' registros');
}

(async () => {
  try {
    await banco.iniciar();
    if (process.argv.includes('--limpar')) await limpar();
    else { await gerar(); await medir(); }
  } catch (e) {
    console.error('Erro:', e.message);
    process.exitCode = 1;
  } finally {
    await banco.fechar().catch(() => {});
  }
})();
