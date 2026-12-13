'use strict';
// Regra da variante A: 5 falhas em 10 minutos bloqueiam por 15 minutos.
// Funcao pura: recebe os horarios das falhas e o instante atual.
const LIMITE_FALHAS = 5;
const JANELA_MS = 10 * 60 * 1000;
const BLOQUEIO_MS = 15 * 60 * 1000;

function avaliarBloqueio(falhas, agora) {
  const recentes = falhas.filter((t) => agora - t < JANELA_MS && t <= agora);
  if (recentes.length < LIMITE_FALHAS) {
    return { bloqueado: false, falhasRecentes: recentes.length };
  }
  const quinta = recentes.slice().sort((a, b) => a - b)[recentes.length - LIMITE_FALHAS];
  const desbloqueiaEm = quinta + BLOQUEIO_MS;
  return { bloqueado: agora < desbloqueiaEm, falhasRecentes: recentes.length, desbloqueiaEm };
}

module.exports = { avaliarBloqueio, LIMITE_FALHAS, JANELA_MS, BLOQUEIO_MS };
