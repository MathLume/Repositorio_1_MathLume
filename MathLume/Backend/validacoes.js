'use strict';

function validarNovoUsuario(b, permitirPerfil = false) {
  const usuario = String(b.usuario || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const senha = String(b.senha || '');
  if (usuario.length < 3 || usuario.length > 24) throw new Error('O usuário deve ter de 3 a 24 caracteres.');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(usuario)) throw new Error('O usuário só pode ter letras, números, ponto, hífen e _ (sem espaços).');
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
  if (!validarSenha(senha)) throw new Error('A senha deve ter de 12 a 100 caracteres.');
  const perfil = permitirPerfil ? String(b.perfil || 'visitante') : 'visitante';
  if (!['administrador', 'operador', 'visitante'].includes(perfil)) throw new Error('Perfil inválido.');
  return { usuario, email, senha, perfil };
}

function validarAtualizacaoPropria(b) {
  const usuario = String(b.usuario || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  if (usuario.length < 3 || usuario.length > 24) throw new Error('O usuário deve ter de 3 a 24 caracteres.');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(usuario)) throw new Error('O usuário só pode ter letras, números, ponto, hífen e _ (sem espaços).');
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
  return { usuario, email };
}

function validarAtualizacaoUsuario(b) {
  const usuario = String(b.usuario || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const perfil = String(b.perfil || '');
  if (usuario.length < 3 || usuario.length > 24) throw new Error('O usuário deve ter de 3 a 24 caracteres.');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(usuario)) throw new Error('O usuário só pode ter letras, números, ponto, hífen e _ (sem espaços).');
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
  if (!['administrador', 'operador', 'visitante'].includes(perfil)) throw new Error('Perfil inválido.');
  return { usuario, email, perfil };
}

function validarSenha(senha) {
  return typeof senha === 'string' && senha.length >= 12 && senha.length <= 100;
}

function validarTokenRecuperacao(token) {
  return typeof token === 'string' && /^[a-f0-9]{64}$/i.test(token);
}

function inteiroNaoNegativo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
}

function validarPontuacao(b) {
  const pontos = inteiroNaoNegativo(b.pontos);
  const nivel = inteiroNaoNegativo(b.nivel);
  const combo = inteiroNaoNegativo(b.comboMax);
  const acertos = inteiroNaoNegativo(b.acertos);
  const erros = b.erros == null ? null : inteiroNaoNegativo(b.erros);
  const duracao = b.duracaoSeg == null ? null : inteiroNaoNegativo(b.duracaoSeg);
  if (![pontos, nivel, combo, acertos].every(Number.isInteger)) throw new Error('Dados da partida inválidos.');
  if (erros !== null && (!Number.isInteger(erros) || erros > 100000)) throw new Error('Dados da partida inválidos.');
  if (duracao !== null && (!Number.isInteger(duracao) || duracao > 86400)) throw new Error('Dados da partida inválidos.');
  if (!['finito', 'infinito'].includes(b.modo) || !['facil', 'medio', 'dificil'].includes(b.dificuldade)) {
    throw new Error('Modo ou dificuldade inválidos.');
  }
  if (b.venceu != null && typeof b.venceu !== 'boolean') {
    throw new Error('Campo venceu deve ser booleano.');
  }
  if (pontos > acertos * 60 || pontos > 1000000 || nivel > 1000 || combo > acertos) {
    throw new Error('Pontuação inconsistente.');
  }
  return {
    pontos,
    nivel: Math.max(1, nivel),
    comboMax: combo,
    acertos,
    modo: b.modo,
    dificuldade: b.dificuldade,
    venceu: b.venceu === true,
    erros,
    duracaoSeg: duracao
  };
}

module.exports = {
  validarNovoUsuario,
  validarAtualizacaoPropria,
  validarAtualizacaoUsuario,
  validarSenha,
  validarTokenRecuperacao,
  validarPontuacao
};
