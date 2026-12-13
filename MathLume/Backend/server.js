'use strict';
/* ==========================================================
   MathLume — servidor
   • Serve a pasta ../Frontend  (é aqui que o Backend "conecta" ao Frontend)
   • Expõe a API em /api/...    (cadastro, login, ADM, pontuação, ranking)
   • Banco: PostgreSQL no Neon (variável DATABASE_URL)
   Rodar no PC:  npm install  (só na 1ª vez)  e depois  npm start
   No Vercel:    /api/index.js (raiz do repositório) usa apiVercel() daqui (ver /vercel.json)
   ========================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

require('./env'); // carrega o .env (DATABASE_URL, ADMIN_SENHA...)
const banco = require('./db');
const PRECOS_LOJA = require('./precos-loja');
const validacoes = require('./validacoes');
const { confereSenha, criarUsuario, criarSessao, usuarioDaSessao, encerrarSessao, limparSessoesExpiradas } = banco;

const PORT = Number(process.env.PORT) || 3000;
const FRONTEND = path.resolve(__dirname, '..', 'Frontend');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const PAGINA_INICIAL = '/HTML/tela-princ.html';

/* ---------- administrador inicial ---------- */
async function garantirAdmin() {
  if (await banco.contaAdmins() > 0) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@mathlume.com').toLowerCase();
  const usuario = process.env.ADMIN_USUARIO || 'admin';
  let senha = process.env.ADMIN_SENHA, gerada = false;
  if (!senha) { senha = crypto.randomBytes(6).toString('base64url'); gerada = true; }
  try {
    await criarUsuario({ usuario, email, senha, papel: 'admin' });
    console.log('\n🔐 Usuário ADM criado:');
    console.log('   e-mail: ' + email);
    console.log('   senha : ' + senha + (gerada ? '   (gerada agora — anote! não será mostrada de novo)' : ''));
    console.log('   Para criar outro ADM:  node criar-admin.js "nome" "email" "senha"\n');
  } catch (e) {
    console.error('Não foi possível criar o ADM inicial:', e.message);
  }
}
setInterval(() => limparSessoesExpiradas().catch(() => {}), 3600000).unref();

/* ---------- utilitários ---------- */
class ErroHttp extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function ipDe(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return req.socket.remoteAddress || null;
}

const limites = new Map();
function limitar(chave, max, janelaMs) {
  const agora = Date.now();
  let l = limites.get(chave);
  if (!l || l.fim < agora) { l = { n: 0, fim: agora + janelaMs }; limites.set(chave, l); }
  if (++l.n > max) throw new ErroHttp(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
}
setInterval(() => { const a = Date.now(); limites.forEach((v, k) => { if (v.fim < a) limites.delete(k); }); }, 600000).unref();

function responder(res, status, obj) {
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(corpo);
}

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > 100 * 1024) { falha(new ErroHttp(413, 'Requisição grande demais.')); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      if (!partes.length) return ok({});
      try { ok(JSON.parse(Buffer.concat(partes).toString('utf8'))); }
      catch (e) { falha(new ErroHttp(400, 'JSON inválido.')); }
    });
    req.on('error', falha);
  });
}

function usuarioAtual(req) {
  const h = req.headers.authorization || '';
  return usuarioDaSessao(h.startsWith('Bearer ') ? h.slice(7) : '');
}
async function exigeLogin(req) {
  const u = await usuarioAtual(req);
  if (!u) throw new ErroHttp(401, 'Faça login para continuar.');
  return u;
}
async function exigeAdmin(req) {
  const u = await exigeLogin(req);
  if (u.papel !== 'admin') throw new ErroHttp(403, 'Apenas administradores podem fazer isso.');
  return u;
}
async function exigePermissao(req, codigo) {
  const u = await exigeLogin(req);
  if (!(await banco.temPermissao(u.id, codigo))) {
    throw new ErroHttp(403, 'Você não tem permissão para realizar esta operação.');
  }
  return u;
}

/* ---------- validações ---------- */
function validarNovoUsuario(b, permitirPerfil = false) {
  try { return validacoes.validarNovoUsuario(b, permitirPerfil); }
  catch (e) { throw new ErroHttp(400, e.message); }
}

async function cadastrar(dados, papel, atorId = null, ip = null) {
  try {
    const perfil = papel === 'admin' ? dados.perfil : 'visitante';
    return await criarUsuario({ ...dados, papel: perfil, atorId, ip });
  } catch (e) {
    if (e instanceof banco.ErroUnico) {
      throw new ErroHttp(409, e.campo === 'email' ? 'Este e-mail já está cadastrado.' : 'Este nome de usuário já está em uso.');
    }
    throw e;
  }
}

const publico = (u) => ({ id: u.id, usuario: u.usuario, email: u.email, papel: u.papel, perfil_id: u.perfil_id });
const int = (v) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : NaN);

/* ---------- rotas da API ---------- */
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, re: new RegExp('^' + padrao.replace(/:id/g, '([a-zA-Z0-9]+)') + '$'), fn });

rota('GET', '/api/saude', () => ({ ok: true }));

rota('POST', '/api/cadastro', async (req) => {
  limitar('cad:' + ipDe(req), 15, 15 * 60000);
  const user = await cadastrar(validarNovoUsuario(await lerCorpo(req)), 'usuario', null, ipDe(req));
  return { status: 201, corpo: { usuario: publico(user), token: await criarSessao(user.id) } };
});

// Confere, enquanto a pessoa digita, se o usuário/e-mail já existem no banco.
rota('GET', '/api/disponivel', async (req, url) => {
  limitar('disp:' + ipDe(req), 120, 60000);
  const usuario = String(url.searchParams.get('usuario') || '').trim();
  const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
  return {
    usuario: usuario ? !(await banco.porUsuario(usuario)) : null,
    email: email ? !(await banco.porEmail(email)) : null
  };
});

rota('POST', '/api/login', async (req) => {
  limitar('login:' + ipDe(req), 15, 15 * 60000);
  const b = await lerCorpo(req);
  const email = String(b.email || '').trim().toLowerCase();
  const u = await banco.porEmail(email);
  if (!u || !confereSenha(String(b.senha || ''), u.senha_hash)) {
    await banco.gravarAuditoria({
      atorId: u ? u.id : null, acao: 'login:falha', entidade: 'autenticacao',
      entidadeId: u ? u.id : null, ip: ipDe(req),
      dadosDepois: { motivo: 'credenciais_invalidas' }
    });
    throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  }
  // Migra hashes legados para bcrypt após autenticação válida, sem interromper o login.
  await banco.migrarHashSenhaLegada(u.id, String(b.senha || ''), u.senha_hash)
    .catch((erro) => console.warn('Não foi possível atualizar hash legado:', erro.message));
  await banco.gravarAuditoria({
    atorId: u.id, acao: 'login:sucesso', entidade: 'autenticacao',
    entidadeId: u.id, ip: ipDe(req), dadosDepois: { resultado: 'sucesso' }
  });
  return { usuario: publico(u), token: await criarSessao(u.id) };
});

// Recuperação de senha para qualquer perfil; resposta genérica evita enumeração de contas.
async function solicitarRecuperacao(req) {
  limitar('recuperacao:' + ipDe(req), 5, 15 * 60000);
  const email = String((await lerCorpo(req)).email || '').trim().toLowerCase();
  if (email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const usuario = await banco.porEmail(email);
    if (usuario) {
      const token = await banco.criarTokenRecuperacao(usuario.id, ipDe(req));
      // Simulação acadêmica: segredo disponível somente fora de produção.
      if (process.env.NODE_ENV === 'production') {
        console.info('[RECUPERACAO_SIMULADA] Solicitação processada.');
      } else {
        console.info('[RECUPERACAO_SIMULADA][DESENVOLVIMENTO] Token temporário para teste:', token);
      }
    }
  }
  return { mensagem: 'Se a conta existir, as instruções de recuperação serão disponibilizadas.' };
}
rota('POST', '/api/recuperacao', solicitarRecuperacao);
rota('POST', '/api/admin/recuperacao', solicitarRecuperacao); // compatibilidade com a tela administrativa

async function redefinirSenha(req) {
  limitar('redefinir:' + ipDe(req), 5, 15 * 60000);
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  const senha = String(b.senha || '');
  if (!validacoes.validarTokenRecuperacao(token)) throw new ErroHttp(400, 'Token inválido ou expirado.');
  if (!validacoes.validarSenha(senha)) throw new ErroHttp(400, 'A senha deve ter de 12 a 100 caracteres.');
  try {
    await banco.redefinirSenhaAdmin(token, senha, ipDe(req));
    return { ok: true, mensagem: 'Senha alterada. Entre novamente com a nova senha.' };
  } catch (e) {
    throw new ErroHttp(400, 'Token inválido, expirado ou já utilizado.');
  }
}
rota('POST', '/api/recuperacao/redefinir', redefinirSenha);
rota('POST', '/api/admin/recuperacao/redefinir', redefinirSenha); // compatibilidade

rota('POST', '/api/logout', async (req) => {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) await encerrarSessao(h.slice(7));
  return { ok: true };
});

rota('GET', '/api/usuarios', async (req) => {
  await exigePermissao(req, 'usuarios:ler');
  return { usuarios: await banco.listarUsuariosPublico() };
});

rota('GET', '/api/usuarios/:id', async (req, url, id) => {
  await exigePermissao(req, 'usuarios:ler');
  const usuario = await banco.usuarioPublicoPorId(id);
  if (!usuario) throw new ErroHttp(404, 'Usuário não encontrado.');
  return { usuario };
});

rota('POST', '/api/usuarios', async (req) => {
  const operador = await exigePermissao(req, 'usuarios:criar');
  const dados = validarNovoUsuario(await lerCorpo(req), false);
  const usuario = await cadastrar(dados, 'usuario', operador.id, ipDe(req));
  return { status: 201, corpo: { usuario: publico(usuario) } };
});

rota('GET', '/api/me', async (req) => ({ usuario: publico(await exigeLogin(req)) }));

rota('PATCH', '/api/me', async (req) => {
  const u = await exigePermissao(req, 'usuarios:alterar_proprio');
  let dados;
  try {
    const corpo = await lerCorpo(req);
    dados = validacoes.validarAtualizacaoPropria({ usuario: corpo.usuario, email: corpo.email || u.email });
  } catch (e) { throw new ErroHttp(400, e.message); }
  try {
    return { usuario: publico(await banco.atualizarMeuUsuario(u.id, dados, u.id, ipDe(req))) };
  } catch (e) {
    if (e instanceof banco.ErroUnico) throw new ErroHttp(409, 'Nome de usuário ou e-mail já está em uso.');
    throw e;
  }
});

rota('POST', '/api/pontuacoes', async (req) => {
  const u = await exigeLogin(req);
  limitar('pont:' + u.id, 60, 60000);
  const b = await lerCorpo(req);
  let dados;
  try { dados = validacoes.validarPontuacao(b); }
  catch (e) { throw new ErroHttp(400, e.message); }
  const r = await banco.adicionarPontuacao(u.id, {
    pontos: dados.pontos, nivel: dados.nivel, combo_max: dados.comboMax,
    acertos: dados.acertos, modo: dados.modo, dificuldade: dados.dificuldade,
    venceu: dados.venceu, erros: dados.erros, duracao_seg: dados.duracaoSeg
  });
  return { status: 201, corpo: { ok: true, id: r.id, novoRecorde: pontos >= r.melhor && pontos > 0, melhor: r.melhor } };
});

rota('GET', '/api/ranking', async (req, url) => {
  const dif = ['facil', 'medio', 'dificil'].includes(url.searchParams.get('dificuldade')) ? url.searchParams.get('dificuldade') : null;
  const modo = ['finito', 'infinito'].includes(url.searchParams.get('modo')) ? url.searchParams.get('modo') : null;
  const limite = Math.min(100, Math.max(1, int(url.searchParams.get('limite')) || 50));
  const todos = (await banco.ranking(dif, modo)).map((r, i) => ({ posicao: i + 1, ...r }));
  const u = await usuarioAtual(req);
  const eu = u ? todos.find((r) => r.id === u.id) || null : null;
  return {
    ranking: todos.slice(0, limite).map((r) => ({ ...r, voce: !!(u && r.id === u.id) })),
    eu, totalJogadores: todos.length, filtros: { dificuldade: dif, modo }
  };
});

// Tela de Carreira: histórico, totais e posição no ranking geral de quem está logado.
rota('GET', '/api/me/carreira', async (req) => {
  const u = await exigeLogin(req);
  const [partidas, resumo, todos] = await Promise.all([
    banco.partidasDoUsuario(u.id, 50), banco.resumoDoUsuario(u.id), banco.ranking(null, null)
  ]);
  const i = todos.findIndex((r) => r.id === u.id);
  return { usuario: publico(u), resumo, partidas, posicao: i >= 0 ? i + 1 : null, totalJogadores: todos.length };
});

/* ----- Lumes e loja (só para quem está logado) ----- */
rota('GET', '/api/me/lumes', async (req) => {
  const u = await exigeLogin(req);
  return { lumes: await banco.saldoLumes(u.id) };
});

// O navegador manda só { categoria, id }; o preço vem de precos-loja.js.
rota('POST', '/api/loja/comprar', async (req) => {
  const u = await exigeLogin(req);
  limitar('loja:' + u.id, 30, 60000);
  const b = await lerCorpo(req);
  const categoria = String(b.categoria || ''), id = String(b.id || '');
  const tabela = Object.prototype.hasOwnProperty.call(PRECOS_LOJA, categoria) ? PRECOS_LOJA[categoria] : null;
  if (!tabela || !Object.prototype.hasOwnProperty.call(tabela, id)) throw new ErroHttp(400, 'Item não encontrado.');
  const preco = tabela[id];
  if (preco <= 0) return { ok: true, lumes: await banco.saldoLumes(u.id) }; // item grátis
  const lumes = await banco.gastarLumes(u.id, preco);
  if (lumes === null) throw new ErroHttp(400, 'Lumes insuficientes para esta compra.');
  return { ok: true, lumes };
});

/* ----- administração ----- */
rota('GET', '/api/admin/usuarios', async (req) => {
  await exigePermissao(req, 'perfis:gerenciar');
  return { usuarios: await banco.listarUsuariosAdmin() };
});

// Adiciona (quantidade > 0) ou retira (quantidade < 0) Lumes de um usuário.
rota('POST', '/api/admin/usuarios/:id/lumes', async (req, url, id) => {
  await exigePermissao(req, 'pontuacoes:gerenciar');
  const qtd = Number((await lerCorpo(req)).quantidade);
  if (!Number.isInteger(qtd) || qtd === 0 || Math.abs(qtd) > 1000000) throw new ErroHttp(400, 'Informe uma quantidade inteira diferente de zero (até 1.000.000).');
  const lumes = await banco.ajustarLumes(id, qtd);
  if (lumes === null) throw new ErroHttp(404, 'Usuário não encontrado.');
  return { ok: true, lumes };
});

rota('POST', '/api/admin/usuarios', async (req) => {
  const adm = await exigePermissao(req, 'perfis:gerenciar');
  const user = await cadastrar(validarNovoUsuario(await lerCorpo(req), true), 'admin', adm.id, ipDe(req));
  return { status: 201, corpo: { usuario: publico(user) } };
});

rota('PATCH', '/api/admin/usuarios/:id', async (req, url, id) => {
  const adm = await exigePermissao(req, 'perfis:gerenciar');
  let dados;
  try { dados = validacoes.validarAtualizacaoUsuario(await lerCorpo(req)); }
  catch (e) { throw new ErroHttp(400, e.message); }
  if (id === adm.id && dados.perfil !== 'administrador') {
    throw new ErroHttp(400, 'Você não pode remover seu próprio perfil de administrador.');
  }
  try {
    const usuario = await banco.atualizarUsuarioAdmin(id, dados, adm.id, ipDe(req));
    if (!usuario) throw new ErroHttp(404, 'Usuário não encontrado.');
    return { usuario: publico(usuario) };
  } catch (e) {
    if (e instanceof ErroHttp) throw e;
    if (e instanceof banco.ErroUnico) throw new ErroHttp(409, 'Nome de usuário ou e-mail já está em uso.');
    throw new ErroHttp(400, e.message);
  }
});

rota('DELETE', '/api/admin/usuarios/:id', async (req, url, id) => {
  const adm = await exigePermissao(req, 'usuarios:excluir');
  if (id === adm.id) throw new ErroHttp(400, 'Você não pode excluir a sua própria conta.');
  if (!(await banco.excluirUsuario(id, adm.id, ipDe(req)))) throw new ErroHttp(404, 'Usuário não encontrado.');
  return { ok: true };
});

rota('POST', '/api/admin/usuarios/:id/restaurar', async (req, url, id) => {
  const adm = await exigePermissao(req, 'usuarios:restaurar');
  if (!(await banco.restaurarUsuario(id, adm.id, ipDe(req)))) throw new ErroHttp(404, 'Usuário excluído não encontrado.');
  return { ok: true };
});

rota('GET', '/api/admin/perfis', async (req) => {
  await exigePermissao(req, 'perfis:gerenciar');
  return { perfis: await banco.listarPerfisPermissoes() };
});

rota('PUT', '/api/admin/perfis/:id/permissoes', async (req, url, id) => {
  const adm = await exigePermissao(req, 'perfis:gerenciar');
  const perfilId = Number(id);
  if (!Number.isInteger(perfilId) || perfilId <= 0) throw new ErroHttp(400, 'Identificador de perfil inválido.');
  const permissoes = (await lerCorpo(req)).permissoes;
  if (!Array.isArray(permissoes) || permissoes.length > 30 ||
      permissoes.some((p) => typeof p !== 'string') ||
      new Set(permissoes).size !== permissoes.length) {
    throw new ErroHttp(400, 'Informe uma lista válida de permissões sem duplicidades.');
  }
  try {
    const ok = await banco.definirPermissoesPerfil(perfilId, permissoes, adm.id, ipDe(req));
    if (!ok) throw new ErroHttp(404, 'Perfil não encontrado.');
    return { ok: true };
  } catch (e) {
    if (e instanceof ErroHttp) throw e;
    throw new ErroHttp(400, e.message);
  }
});

rota('GET', '/api/admin/auditoria', async (req, url) => {
  await exigePermissao(req, 'auditoria:ler');
  return banco.listarAuditoria({
    inicio: url.searchParams.get('inicio'),
    fim: url.searchParams.get('fim'),
    atorId: url.searchParams.get('usuario'),
    acao: url.searchParams.get('acao'),
    pagina: url.searchParams.get('pagina'),
    limite: url.searchParams.get('limite')
  });
});

rota('GET', '/api/admin/auditoria/exportar', async (req, url) => {
  await exigePermissao(req, 'auditoria:exportar');
  const resultado = await banco.listarAuditoria({
    inicio: url.searchParams.get('inicio'),
    fim: url.searchParams.get('fim'),
    atorId: url.searchParams.get('usuario'),
    acao: url.searchParams.get('acao'),
    pagina: 1,
    limite: 10000,
    exportar: true
  });
  const colunas = ['id', 'ocorrido_em', 'ator', 'perfil', 'acao', 'entidade', 'entidade_id', 'ip', 'dados_antes', 'dados_depois'];
  const mascararEmail = (email) => {
    const partes = String(email).split('@');
    if (partes.length !== 2) return '[mascarado]';
    return partes[0].slice(0, 1) + '***@' + partes[1];
  };
  const mascararDados = (valor) => {
    if (Array.isArray(valor)) return valor.map(mascararDados);
    if (!valor || typeof valor !== 'object') return valor;
    return Object.fromEntries(Object.entries(valor).map(([chave, dado]) => [
      chave,
      /senha|token|secret|authorization|password/i.test(chave)
        ? '[redigido]'
        : /email/i.test(chave) && typeof dado === 'string'
          ? mascararEmail(dado)
          : mascararDados(dado)
    ]));
  };
  const mascararIp = (ip) => {
    if (!ip) return '';
    const texto = String(ip);
    if (texto.includes('.')) return texto.split('.').slice(0, 3).join('.') + '.***';
    return texto.split(':').slice(0, 3).join(':') + ':***';
  };
  const celula = (v) => {
    const bruto = String(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v);
    const seguro = /^[\s]*[=+@-]/.test(bruto) ? "'" + bruto : bruto;
    return '"' + seguro.replace(/"/g, '""') + '"';
  };
  const csv = [
    colunas.join(';'),
    ...resultado.itens.map((item) => colunas.map((k) => {
      if (k === 'ip') return celula(mascararIp(item.ip));
      if (k === 'dados_antes' || k === 'dados_depois') return celula(mascararDados(item[k]));
      return celula(item[k]);
    }).join(';'))
  ].join('\n');
  return { csv };
});

rota('DELETE', '/api/admin/usuarios/:id/pontuacoes', async (req, url, id) => {
  await exigePermissao(req, 'pontuacoes:gerenciar');
  await banco.zerarPontuacoesUsuario(id);
  return { ok: true };
});

rota('DELETE', '/api/admin/pontuacoes', async (req) => {
  await exigePermissao(req, 'pontuacoes:gerenciar');
  await banco.zerarTodasPontuacoes();
  return { ok: true };
});

async function tratarApi(req, res, url) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS' };
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    for (const r of rotas) {
      const m = r.re.exec(url.pathname);
      if (m && r.metodo === req.method) {
        const saida = await r.fn(req, url, ...m.slice(1));
        if (saida && typeof saida.csv === 'string') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="mathlume-auditoria.csv"',
            'Cache-Control': 'no-store'
          });
          return res.end(saida.csv);
        }
        return saida && saida.corpo ? responder(res, saida.status || 200, saida.corpo) : responder(res, 200, saida);
      }
    }
    throw new ErroHttp(404, 'Rota não encontrada.');
  } catch (e) {
    if (e instanceof ErroHttp) return responder(res, e.status, { erro: e.message });
    console.error(e);
    return responder(res, 500, { erro: 'Erro interno do servidor.' });
  }
}

/* ---------- arquivos do Frontend ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'
};

function servirArquivo(req, res, url) {
  if (url.pathname === '/') { res.writeHead(302, { Location: PAGINA_INICIAL }); return res.end(); }
  let caminho;
  try { caminho = path.resolve(FRONTEND, '.' + decodeURIComponent(url.pathname)); }
  catch (e) { res.writeHead(400); return res.end('Requisição inválida'); }
  if (caminho !== FRONTEND && !caminho.startsWith(FRONTEND + path.sep)) { res.writeHead(403); return res.end('Acesso negado'); }
  fs.stat(caminho, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>404</h1><p>Página não encontrada. <a href="' + PAGINA_INICIAL + '">Voltar ao início</a></p>');
    }
    const ext = path.extname(caminho).toLowerCase();
    const midia = /^\.(mp3|wav|ogg|mp4|png|jpe?g|gif|webp|svg|ico|woff2?|ttf)$/.test(ext);
    const cab = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // HTML/CSS/JS: sempre confere se mudou (deploy novo aparece na hora). Sons/imagens: guarda 1 dia.
      'Cache-Control': midia ? 'public, max-age=86400' : 'no-cache',
      'Last-Modified': st.mtime.toUTCString(),
      'Accept-Ranges': 'bytes'
    };
    if (req.headers['if-modified-since'] && Math.floor(st.mtimeMs / 1000) <= Math.floor(Date.parse(req.headers['if-modified-since']) / 1000)) {
      res.writeHead(304, cab); return res.end();
    }
    // Pedido de um pedaço do arquivo (o navegador faz isso com áudio, ex.: audio.currentTime = 0.2).
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (r && (r[1] || r[2])) {
      let ini = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2]));
      let fim = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
      if (ini > fim || ini >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
      res.writeHead(206, { ...cab, 'Content-Range': 'bytes ' + ini + '-' + fim + '/' + st.size, 'Content-Length': fim - ini + 1 });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(caminho, { start: ini, end: fim }).pipe(res);
    }
    res.writeHead(200, { ...cab, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(caminho).pipe(res);
  });
}

/* ---------- preparo do banco: cria as tabelas (se faltarem) e garante o ADM ----------
   Roda uma vez por processo. No Vercel, cada "instância" da função roda isto
   na primeira requisição (tudo é IF NOT EXISTS, então não apaga nada). */
let preparo = null;
function preparar() {
  if (!preparo) preparo = (async () => { await banco.iniciar(); await garantirAdmin(); })()
    .catch((e) => { preparo = null; throw e; }); // se falhar, tenta de novo na próxima
  return preparo;
}

/* ---------- função do Vercel: só a API (/api/...) ----------
   O Frontend no Vercel é servido direto pela CDN (ver vercel.json). */
async function apiVercel(req, res) {
  const url = new URL(req.url, 'http://localhost');
  // O vercel.json reescreve /api/QUALQUER-COISA para /api/index?__rota=QUALQUER-COISA.
  const rotaOriginal = url.searchParams.get('__rota');
  if (rotaOriginal !== null) { url.pathname = '/api/' + rotaOriginal; url.searchParams.delete('__rota'); }
  try { await preparar(); }
  catch (e) {
    console.error('Banco indisponível:', e.message);
    return responder(res, 503, { erro: 'Banco de dados indisponível. Tente de novo em instantes.' });
  }
  return tratarApi(req, res, url);
}

module.exports = { apiVercel, preparar };

/* ---------- servidor local (npm start): API + Frontend na mesma porta ---------- */
if (require.main === module) {
  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return tratarApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    servirArquivo(req, res, url);
  });

  (async () => {
    try {
      await preparar();
    } catch (e) {
      console.error('\n❌ Não consegui conectar ao banco de dados: ' + e.message);
      console.error('   Confira a DATABASE_URL (copie de novo do painel do Neon).\n');
      process.exit(1);
    }
    servidor.listen(PORT, () => {
      console.log('✅ MathLume rodando em http://localhost:' + PORT);
      console.log('   Frontend servido de: ' + FRONTEND);
      console.log('   Banco de dados:      PostgreSQL (Neon) conectado');
    });
  })();

  // A hospedagem manda SIGTERM ao reiniciar/publicar: fecha tudo com calma.
  process.on('SIGTERM', () => {
    setTimeout(() => process.exit(0), 5000).unref();
    servidor.close(() => banco.fechar().finally(() => process.exit(0)));
  });
}
process.on('unhandledRejection', (e) => console.error('Erro não tratado:', e));
