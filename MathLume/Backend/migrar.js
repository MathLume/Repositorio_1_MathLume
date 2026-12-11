'use strict';

require('./env');
const banco = require('./db');

(async () => {
  try {
    await banco.iniciar();
    console.log('✅ Schema base e migrations aplicados.');
  } catch (erro) {
    console.error('❌ Falha ao aplicar migrations:', erro.message);
    process.exitCode = 1;
  } finally {
    await banco.fechar();
  }
})();
