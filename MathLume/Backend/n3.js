'use strict';
/* ==========================================================
   MathLume — N3: Perfis, Permissões e Auditoria (lógica pura)
   Sem banco e sem rede: só regras, para serem testadas com
   node:test sem DATABASE_URL. Quem acessa dados é o db.js;
   quem decide 401/403 nas rotas é o server.js usando daqui.
   EP (proposta): usuarios · EP2: pontuacoes · Variante A.
   ========================================================== */

const PERFIS = ['admin', 'usuario', 'visitante'];

/* Matriz de permissões por ação. A checagem de "é o próprio
   usuário?" é separada (podeAcessarUsuario), porque depende
   do alvo, não só do papel. */
const MATRIZ = {
  admin: [
    'usuarios:listar', 'usuarios:criar', 'usuarios:ler', 'usuarios:editar',
    'usuarios:excluir', 'usuarios:restaurar', 'usuarios:gerenciar_papeis',
    'pontuacoes:listar', 'pontuacoes:criar',
    'auditoria:consultar', 'auditoria:exportar'
  ],
  usuario: [
    'usuarios:ler', 'usuarios:editar',
    'pontuacoes:listar', 'pontuacoes:criar'
  ],
  visitante: [
    'usuarios:ler'
  ]
};

const ACOES = [...new Set(Object.values(MATRIZ).flat())];

function papelValido(papel) {
  return PERFIS.includes(papel);
}

function pode(papel, acao) {
  return Array.isArray(MATRIZ[papel]) && MATRIZ[papel].includes(acao);
}

/* Leitura/edição de um usuário específico: admin pode em todos;
   usuario/visitante só em si mesmos (e nunca mudam o próprio papel,
   o que a rota garante não aceitando `papel` de não-admin). */
function podeAcessarUsuario(ator, alvoId, acao) {
  if (!ator || !pode(ator.papel, acao)) return false;
  if (ator.papel === 'admin') return true;
  return String(ator.id) === String(alvoId);
}

/* ---------- validação de dados de usuário (EP) ---------- */
const RE_USUARIO = /^[\p{L}\p{N}_.-]+$/u;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* Retorna { dados } sanitizado ou { erro } com a mensagem.
   opcoes: { parcial, exigirSenha, permitirPapel } */
function validarDadosUsuario(corpo, opcoes = {}) {
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const dados = {};

  if (!opcoes.parcial || b.usuario !== undefined) {
    const usuario = String(b.usuario == null ? '' : b.usuario).trim();
    if (usuario.length < 3 || usuario.length > 24 || !RE_USUARIO.test(usuario)) {
      return { erro: 'O usuário deve ter de 3 a 24 caracteres (letras, números, ponto, hífen e _, sem espaços).' };
    }
    dados.usuario = usuario;
  }
  if (!opcoes.parcial || b.email !== undefined) {
    const email = String(b.email == null ? '' : b.email).trim().toLowerCase();
    if (email.length > 120 || !RE_EMAIL.test(email)) return { erro: 'E-mail inválido.' };
    dados.email = email;
  }
  if (opcoes.exigirSenha || b.senha !== undefined) {
    const senha = String(b.senha == null ? '' : b.senha);
    if (senha.length < 6 || senha.length > 100) return { erro: 'A senha deve ter pelo menos 6 caracteres.' };
    dados.senha = senha;
  }
  if (b.papel !== undefined) {
    if (!opcoes.permitirPapel) return { erro: 'Você não pode alterar o papel.', status: 403 };
    if (!papelValido(b.papel)) return { erro: 'Papel inválido. Use admin, usuario ou visitante.' };
    dados.papel = b.papel;
  }
  if (opcoes.parcial && !Object.keys(dados).length) return { erro: 'Nada para atualizar.' };
  return { dados };
}

/* ---------- auditoria: sanitização ---------- */
const CHAVES_SENSIVEIS = /senha|password|hash|token|authorization|secret|segredo|cookie/i;

/* Cópia profunda sem segredos: senha/hash/token nunca entram na
   trilha de auditoria, nem aninhados. Strings longas são cortadas. */
function sanitizarAuditoria(valor, profundidade = 0) {
  if (valor == null || typeof valor === 'number' || typeof valor === 'boolean') return valor;
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'string') return valor.length > 500 ? valor.slice(0, 500) + '…' : valor;
  if (profundidade >= 4) return '[profundidade máxima]';
  if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => sanitizarAuditoria(v, profundidade + 1));
  if (typeof valor === 'object') {
    const saida = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (CHAVES_SENSIVEIS.test(chave)) continue;
      saida[chave] = sanitizarAuditoria(v, profundidade + 1);
    }
    return saida;
  }
  return String(valor);
}

/* Registro público de um usuário para a auditoria (sem segredos). */
function resumoUsuario(u) {
  if (!u) return null;
  return sanitizarAuditoria({
    id: u.id, usuario: u.usuario, email: u.email, papel: u.papel,
    lumes: u.lumes, criado_em: u.criado_em, deleted_at: u.deleted_at || null
  });
}

/* ---------- auditoria: filtros e paginação (RF5) ---------- */
const ACOES_AUDITORIA = [
  'criacao', 'alteracao', 'exclusao', 'restauracao',
  'login', 'falha_login', 'bloqueio', 'logout',
  'ajuste_lumes', 'zerar_pontuacoes'
];
const ITENS_POR_PAGINA = 20;

function dataValida(texto) {
  if (!texto) return null;
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/* Normaliza a query da consulta de auditoria. Retorna { filtros }
   ou { erro }. A página é sempre de 20 itens (RF5). */
function normalizarFiltrosAuditoria(query = {}) {
  const paginaBruta = Number(query.pagina);
  const pagina = Number.isInteger(paginaBruta) && paginaBruta > 0 ? paginaBruta : 1;

  const de = dataValida(query.de);
  const ate = dataValida(query.ate);
  if (de === undefined || ate === undefined) return { erro: 'Período inválido. Use datas ISO (ex.: 2026-12-13).' };
  if (de && ate && de > ate) return { erro: 'O início do período é depois do fim.' };

  const acao = query.acao ? String(query.acao).trim() : null;
  if (acao && !ACOES_AUDITORIA.includes(acao)) return { erro: 'Ação de auditoria inválida.' };

  const ator = query.ator ? String(query.ator).trim().slice(0, 120) : null;
  return {
    filtros: {
      pagina,
      limite: ITENS_POR_PAGINA,
      deslocamento: (pagina - 1) * ITENS_POR_PAGINA,
      de: de ? de.toISOString() : null,
      ate: ate ? ate.toISOString() : null,
      acao,
      ator
    }
  };
}

function totalPaginas(total, limite = ITENS_POR_PAGINA) {
  const n = Number(total) || 0;
  return Math.max(1, Math.ceil(n / limite));
}

/* ---------- auditoria: exportação CSV (RF5) ---------- */
function escaparCsv(valor) {
  if (valor == null) return '';
  let texto = typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
  // Neutraliza injeção de fórmula em planilha (=, +, -, @ no início).
  if (/^[=+\-@\t\r]/.test(texto)) texto = "'" + texto;
  if (/[";\n\r]/.test(texto)) texto = '"' + texto.replace(/"/g, '""') + '"';
  return texto;
}

const COLUNAS_CSV = ['id', 'criado_em', 'ator_id', 'ator_usuario', 'acao', 'entidade', 'entidade_id', 'ip', 'valores_antes', 'valores_depois'];

function auditoriaParaCsv(registros) {
  const linhas = [COLUNAS_CSV.join(';')];
  for (const r of registros || []) {
    linhas.push(COLUNAS_CSV.map((c) => escaparCsv(r ? r[c] : null)).join(';'));
  }
  return linhas.join('\r\n') + '\r\n';
}

/* ---------- Variante A: bloqueio temporário de login ---------- */
const BLOQUEIO = {
  maxFalhas: 5,
  janelaMs: 10 * 60 * 1000,   // janela de 10 minutos
  duracaoMs: 15 * 60 * 1000   // bloqueio de 15 minutos
};
const MENSAGEM_LOGIN_GENERICA = 'E-mail ou senha incorretos.';

function paraMs(valor) {
  if (valor == null) return null;
  const ms = valor instanceof Date ? valor.getTime() : new Date(valor).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function estaBloqueado(estado, agora = Date.now()) {
  const ate = paraMs(estado && estado.bloqueado_ate);
  return ate !== null && ate > agora;
}

/* Estado após mais uma falha de login. A janela começa na primeira
   falha; falhas fora da janela recomeçam a contagem. Na 5ª falha
   dentro da janela, bloqueia por 15 min e zera o contador (depois
   do desbloqueio, a contagem recomeça do zero). */
function estadoAposFalha(estado, agora = Date.now()) {
  const inicio = paraMs(estado && estado.falhas_janela_inicio);
  const dentroDaJanela = inicio !== null && agora - inicio < BLOQUEIO.janelaMs;
  const falhas = (dentroDaJanela ? Number(estado.falhas_login) || 0 : 0) + 1;
  const janelaInicio = dentroDaJanela ? inicio : agora;

  if (falhas >= BLOQUEIO.maxFalhas) {
    return {
      falhas_login: 0,
      falhas_janela_inicio: null,
      bloqueado_ate: new Date(agora + BLOQUEIO.duracaoMs),
      bloqueou: true
    };
  }
  return {
    falhas_login: falhas,
    falhas_janela_inicio: new Date(janelaInicio),
    bloqueado_ate: null,
    bloqueou: false
  };
}

/* Login com sucesso antes do limite limpa o contador. */
function estadoAposSucesso() {
  return { falhas_login: 0, falhas_janela_inicio: null, bloqueado_ate: null, bloqueou: false };
}

module.exports = {
  PERFIS,
  MATRIZ,
  ACOES,
  papelValido,
  pode,
  podeAcessarUsuario,
  validarDadosUsuario,
  sanitizarAuditoria,
  resumoUsuario,
  ACOES_AUDITORIA,
  ITENS_POR_PAGINA,
  normalizarFiltrosAuditoria,
  totalPaginas,
  escaparCsv,
  auditoriaParaCsv,
  BLOQUEIO,
  MENSAGEM_LOGIN_GENERICA,
  estaBloqueado,
  estadoAposFalha,
  estadoAposSucesso
};
