'use strict';

// Matriz de permissoes da N3: perfil -> o que pode fazer.
const PERMISSOES = {
  admin: [
    'ler_pontuacoes', 'criar_pontuacao', 'editar_pontuacao',
    'excluir_pontuacao', 'restaurar_pontuacao',
    'ver_auditoria', 'gerenciar_perfis',
  ],
  usuario: ['ler_pontuacoes', 'criar_pontuacao', 'editar_pontuacao'],
  visitante: ['ler_pontuacoes'],
};

function pode(perfil, codigo) {
  return Array.isArray(PERMISSOES[perfil]) && PERMISSOES[perfil].includes(codigo);
}

module.exports = { PERMISSOES, pode };
