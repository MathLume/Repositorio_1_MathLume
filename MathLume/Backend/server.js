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
const n3 = require('./n3'); // N3: matriz de permissões, bloqueio, auditoria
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
  return req.socket.remoteAddress || 'ip';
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
/* N3 (RF2): autorização por ação, verificada no servidor.
   Sem login = 401 (exigeLogin); logado sem permissão = 403. */
async function exigePermissao(req, acao) {
  const u = await exigeLogin(req);
  if (!n3.pode(u.papel, acao)) throw new ErroHttp(403, 'Você não tem permissão para fazer isso.');
  return u;
}
/* N3 (RF4): registra na trilha de auditoria. Nunca recebe senha,
   hash ou token (resumoUsuario/sanitizarAuditoria removem). Se a
   auditoria falhar, registra no log e não derruba a ação já feita. */
async function auditar(req, ator, acao, entidade, entidadeId, antes, depois) {
  try {
    await banco.registrarAuditoria({
      atorId: ator ? ator.id : null,
      atorUsuario: ator ? ator.usuario : null,
      acao, entidade, entidadeId, ip: ipDe(req), antes, depois
    });
  } catch (e) {
    console.error('Falha ao registrar auditoria (' + acao + '):', e.message);
  }
}

/* ---------- validações ---------- */
function validarNovoUsuario(b) {
  const usuario = String(b.usuario || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const senha = String(b.senha || '');
  if (usuario.length < 3 || usuario.length > 24) throw new ErroHttp(400, 'O usuário deve ter de 3 a 24 caracteres.');
  if (!/^[\p{L}\p{N}_.-]+$/u.test(usuario)) throw new ErroHttp(400, 'O usuário só pode ter letras, números, ponto, hífen e _ (sem espaços).');
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroHttp(400, 'E-mail inválido.');
  if (senha.length < 6 || senha.length > 100) throw new ErroHttp(400, 'A senha deve ter pelo menos 6 caracteres.');
  return { usuario, email, senha };
}

async function cadastrar(dados, papel) {
  try {
    return await criarUsuario({ ...dados, papel });
  } catch (e) {
    if (e instanceof banco.ErroUnico) {
      throw new ErroHttp(409, e.campo === 'email' ? 'Este e-mail já está cadastrado.' : 'Este nome de usuário já está em uso.');
    }
    throw e;
  }
}

const publico = (u) => ({ id: u.id, usuario: u.usuario, email: u.email, papel: u.papel });
const int = (v) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : NaN);

/* ---------- rotas da API ---------- */
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, re: new RegExp('^' + padrao.replace(/:id/g, '([a-zA-Z0-9]+)') + '$'), fn });

rota('GET', '/api/saude', () => ({ ok: true }));

rota('POST', '/api/cadastro', async (req) => {
  limitar('cad:' + ipDe(req), 15, 15 * 60000);
  const user = await cadastrar(validarNovoUsuario(await lerCorpo(req)), 'usuario');
  await auditar(req, user, 'criacao', 'usuarios', user.id, null, n3.resumoUsuario(user));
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

/* Login (RF1 + Variante A): hash scrypt + sessão com expiração já
   existiam. A N3 adiciona o bloqueio por conta: 5 falhas em 10 min
   bloqueiam por 15 min. A mensagem é sempre a mesma genérica, para
   não revelar se a conta existe, está excluída ou está bloqueada.
   O rate limit por IP continua valendo em paralelo. */
rota('POST', '/api/login', async (req) => {
  limitar('login:' + ipDe(req), 15, 15 * 60000);
  const b = await lerCorpo(req);
  const email = String(b.email || '').trim().toLowerCase();
  const u = await banco.porEmail(email);
  const generico = () => new ErroHttp(401, n3.MENSAGEM_LOGIN_GENERICA);

  if (u && !u.deleted_at && n3.estaBloqueado(u)) {
    await auditar(req, u, 'falha_login', 'usuarios', u.id, null, { motivo: 'conta_bloqueada' });
    throw generico();
  }
  if (!u || u.deleted_at || !confereSenha(String(b.senha || ''), u.senha_hash)) {
    if (u && !u.deleted_at) {
      const estado = await banco.registrarFalhaLogin(u.id);
      await auditar(req, u, 'falha_login', 'usuarios', u.id, null,
        { falhas_na_janela: estado ? estado.falhas_login : null });
      if (estado && estado.bloqueou) {
        await auditar(req, u, 'bloqueio', 'usuarios', u.id, null,
          { bloqueado_ate: estado.bloqueado_ate.toISOString(), duracao_min: 15 });
      }
    }
    throw generico();
  }
  await banco.limparFalhasLogin(u.id);
  await auditar(req, u, 'login', 'usuarios', u.id, null, { papel: u.papel });
  return { usuario: publico(u), token: await criarSessao(u.id) };
});

rota('POST', '/api/logout', async (req) => {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    const u = await usuarioDaSessao(h.slice(7));
    await encerrarSessao(h.slice(7));
    if (u) await auditar(req, u, 'logout', 'usuarios', u.id, null, null);
  }
  return { ok: true };
});

rota('GET', '/api/me', async (req) => ({ usuario: publico(await exigeLogin(req)) }));

rota('PATCH', '/api/me', async (req) => {
  const u = await exigePermissao(req, 'usuarios:editar');
  const corpo = await lerCorpo(req);
  if (corpo.papel !== undefined && corpo.papel !== u.papel) {
    throw new ErroHttp(403, 'Você não pode alterar o seu próprio papel.');
  }
  const nome = String(corpo.usuario || '').trim();
  if (nome.length < 3 || nome.length > 24 || !/^[\p{L}\p{N}_.-]+$/u.test(nome)) throw new ErroHttp(400, 'Usuário inválido (3 a 24 caracteres, sem espaços).');
  try {
    const atualizado = await banco.renomearUsuario(u.id, nome);
    await auditar(req, u, 'alteracao', 'usuarios', u.id, n3.resumoUsuario(u), n3.resumoUsuario(atualizado));
    return { usuario: publico(atualizado) };
  } catch (e) {
    if (e instanceof banco.ErroUnico) throw new ErroHttp(409, 'Este nome de usuário já está em uso.');
    throw e;
  }
});

rota('POST', '/api/pontuacoes', async (req) => {
  const u = await exigePermissao(req, 'pontuacoes:criar');
  limitar('pont:' + u.id, 60, 60000);
  const b = await lerCorpo(req);
  const pontos = int(b.pontos), nivel = int(b.nivel), combo = int(b.comboMax), acertos = int(b.acertos);
  // opcionais (tela de Carreira): respostas erradas e duração da partida em segundos
  const erros = b.erros == null ? null : int(b.erros);
  const duracao = b.duracaoSeg == null ? null : int(b.duracaoSeg);
  if (erros !== null && !(Number.isInteger(erros) && erros >= 0 && erros <= 100000)) throw new ErroHttp(400, 'Dados da partida inválidos.');
  if (duracao !== null && !(Number.isInteger(duracao) && duracao >= 0 && duracao <= 86400)) throw new ErroHttp(400, 'Dados da partida inválidos.');
  const modo = b.modo, dif = b.dificuldade;
  if (![pontos, nivel, combo, acertos].every((n) => Number.isInteger(n) && n >= 0)) throw new ErroHttp(400, 'Dados da partida inválidos.');
  if (!['finito', 'infinito'].includes(modo) || !['facil', 'medio', 'dificil'].includes(dif)) throw new ErroHttp(400, 'Modo ou dificuldade inválidos.');
  // Cada acerto vale no máximo 60 pts (30 de combo × 2 do booster). Barra números absurdos.
  if (pontos > acertos * 60 || pontos > 1000000 || nivel > 1000 || combo > acertos) throw new ErroHttp(400, 'Pontuação inconsistente.');
  const r = await banco.adicionarPontuacao(u.id, { pontos, nivel: Math.max(1, nivel), combo_max: combo, acertos, modo, dificuldade: dif, venceu: !!b.venceu, erros, duracao_seg: duracao });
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

/* ----- N3: EP usuarios (CRUD), EP2 pontuacoes e auditoria ----- */
const publicoCompleto = (u) => ({ ...publico(u), criado_em: u.criado_em, deleted_at: u.deleted_at || null });

rota('GET', '/api/usuarios', async (req, url) => {
  await exigePermissao(req, 'usuarios:listar');
  const incluirExcluidos = url.searchParams.get('incluirExcluidos') === '1';
  return { usuarios: (await banco.listarUsuarios({ incluirExcluidos })).map(publicoCompleto) };
});

rota('POST', '/api/usuarios', async (req) => {
  const adm = await exigePermissao(req, 'usuarios:criar');
  const { dados, erro, status } = n3.validarDadosUsuario(await lerCorpo(req),
    { exigirSenha: true, permitirPapel: true });
  if (erro) throw new ErroHttp(status || 400, erro);
  const user = await cadastrar(
    { usuario: dados.usuario, email: dados.email, senha: dados.senha }, dados.papel || 'usuario');
  await auditar(req, adm, 'criacao', 'usuarios', user.id, null, n3.resumoUsuario(user));
  return { status: 201, corpo: { usuario: publicoCompleto(user) } };
});

rota('GET', '/api/usuarios/:id', async (req, url, id) => {
  const ator = await exigeLogin(req);
  if (!n3.podeAcessarUsuario(ator, id, 'usuarios:ler')) {
    throw new ErroHttp(403, 'Você não tem permissão para ver este usuário.');
  }
  const alvo = await banco.porId(id);
  if (!alvo || (alvo.deleted_at && ator.papel !== 'admin')) throw new ErroHttp(404, 'Usuário não encontrado.');
  return { usuario: publicoCompleto(alvo) };
});

rota('PATCH', '/api/usuarios/:id', async (req, url, id) => {
  const ator = await exigeLogin(req);
  if (!n3.podeAcessarUsuario(ator, id, 'usuarios:editar')) {
    throw new ErroHttp(403, 'Você não tem permissão para editar este usuário.');
  }
  const corpo = await lerCorpo(req);
  const ehAdmin = ator.papel === 'admin';
  if (!ehAdmin && corpo.papel !== undefined && corpo.papel !== ator.papel) {
    throw new ErroHttp(403, 'Você não pode alterar o seu próprio papel.');
  }
  const { dados, erro, status } = n3.validarDadosUsuario(corpo,
    { parcial: true, permitirPapel: ehAdmin });
  if (erro) throw new ErroHttp(status || 400, erro);
  const antes = await banco.porId(id);
  if (!antes || antes.deleted_at) throw new ErroHttp(404, 'Usuário não encontrado.');
  let atualizado;
  try { atualizado = await banco.atualizarUsuario(id, dados); }
  catch (e) {
    if (e instanceof banco.ErroUnico) {
      throw new ErroHttp(409, e.campo === 'email' ? 'Este e-mail já está cadastrado.' : 'Este nome de usuário já está em uso.');
    }
    throw e;
  }
  if (!atualizado) throw new ErroHttp(404, 'Usuário não encontrado.');
  await auditar(req, ator, 'alteracao', 'usuarios', id, n3.resumoUsuario(antes), n3.resumoUsuario(atualizado));
  return { usuario: publicoCompleto(atualizado) };
});

rota('DELETE', '/api/usuarios/:id', async (req, url, id) => {
  const adm = await exigePermissao(req, 'usuarios:excluir');
  if (id === adm.id) throw new ErroHttp(400, 'Você não pode excluir a sua própria conta.');
  const antes = await banco.porId(id);
  if (!antes || antes.deleted_at || !(await banco.excluirUsuario(id))) {
    throw new ErroHttp(404, 'Usuário não encontrado.');
  }
  await auditar(req, adm, 'exclusao', 'usuarios', id,
    n3.resumoUsuario(antes), { ...n3.resumoUsuario(antes), deleted_at: 'agora' });
  return { ok: true, exclusaoLogica: true };
});

rota('POST', '/api/usuarios/:id/restaurar', async (req, url, id) => {
  const adm = await exigePermissao(req, 'usuarios:restaurar');
  const restaurado = await banco.restaurarUsuario(id);
  if (!restaurado) throw new ErroHttp(404, 'Usuário excluído não encontrado.');
  await auditar(req, adm, 'restauracao', 'usuarios', id,
    { deleted_at: 'excluido' }, n3.resumoUsuario(restaurado));
  return { usuario: publicoCompleto(restaurado) };
});

/* EP2: usuario só as próprias; admin todas ou filtradas; visitante 403. */
rota('GET', '/api/pontuacoes', async (req, url) => {
  const ator = await exigePermissao(req, 'pontuacoes:listar');
  const limite = Math.min(100, Math.max(1, int(url.searchParams.get('limite')) || 50));
  const pagina = Math.max(1, int(url.searchParams.get('pagina')) || 1);
  const usuarioId = ator.papel === 'admin'
    ? (url.searchParams.get('usuarioId') || null)
    : ator.id;
  const pontuacoes = await banco.listarPontuacoes(
    { usuarioId, limite, deslocamento: (pagina - 1) * limite });
  return { pontuacoes, pagina, limite };
});

/* RF5: consulta de auditoria só admin, filtros + página de 20. */
rota('GET', '/api/auditoria', async (req, url) => {
  await exigePermissao(req, 'auditoria:consultar');
  const { filtros, erro } = n3.normalizarFiltrosAuditoria(Object.fromEntries(url.searchParams));
  if (erro) throw new ErroHttp(400, erro);
  const { registros, total } = await banco.consultarAuditoria(filtros);
  return {
    registros, total, pagina: filtros.pagina,
    itensPorPagina: filtros.limite, totalPaginas: n3.totalPaginas(total, filtros.limite)
  };
});

rota('GET', '/api/auditoria/exportar.csv', async (req, url) => {
  await exigePermissao(req, 'auditoria:exportar');
  const { filtros, erro } = n3.normalizarFiltrosAuditoria(Object.fromEntries(url.searchParams));
  if (erro) throw new ErroHttp(400, erro);
  const registros = await banco.exportarAuditoria(filtros);
  return {
    texto: n3.auditoriaParaCsv(registros),
    tipo: 'text/csv; charset=utf-8',
    cabecalhos: { 'Content-Disposition': 'attachment; filename="auditoria-n3.csv"' }
  };
});

/* ----- administração ----- */
rota('GET', '/api/admin/usuarios', async (req) => {
  await exigeAdmin(req);
  return { usuarios: await banco.listarUsuariosAdmin() };
});

// Adiciona (quantidade > 0) ou retira (quantidade < 0) Lumes de um usuário.
rota('POST', '/api/admin/usuarios/:id/lumes', async (req, url, id) => {
  const adm = await exigeAdmin(req);
  const qtd = Number((await lerCorpo(req)).quantidade);
  if (!Number.isInteger(qtd) || qtd === 0 || Math.abs(qtd) > 1000000) throw new ErroHttp(400, 'Informe uma quantidade inteira diferente de zero (até 1.000.000).');
  const antes = await banco.saldoLumes(id);
  const lumes = await banco.ajustarLumes(id, qtd);
  if (lumes === null) throw new ErroHttp(404, 'Usuário não encontrado.');
  await auditar(req, adm, 'ajuste_lumes', 'usuarios', id, { lumes: antes }, { lumes });
  return { ok: true, lumes };
});

rota('POST', '/api/admin/usuarios', async (req) => {
  const adm = await exigeAdmin(req);
  const user = await cadastrar(validarNovoUsuario(await lerCorpo(req)), 'admin');
  await auditar(req, adm, 'criacao', 'usuarios', user.id, null, n3.resumoUsuario(user));
  return { status: 201, corpo: { usuario: publico(user) } };
});

/* Mantida para o painel ADM atual; agora é exclusão lógica (RF3),
   com restauração em POST /api/usuarios/:id/restaurar. */
rota('DELETE', '/api/admin/usuarios/:id', async (req, url, id) => {
  const adm = await exigeAdmin(req);
  if (id === adm.id) throw new ErroHttp(400, 'Você não pode excluir a sua própria conta.');
  const antes = await banco.porId(id);
  if (!antes || antes.deleted_at || !(await banco.excluirUsuario(id))) {
    throw new ErroHttp(404, 'Usuário não encontrado.');
  }
  await auditar(req, adm, 'exclusao', 'usuarios', id,
    n3.resumoUsuario(antes), { ...n3.resumoUsuario(antes), deleted_at: 'agora' });
  return { ok: true, exclusaoLogica: true };
});

rota('DELETE', '/api/admin/usuarios/:id/pontuacoes', async (req, url, id) => {
  const adm = await exigeAdmin(req);
  await banco.zerarPontuacoesUsuario(id);
  await auditar(req, adm, 'zerar_pontuacoes', 'pontuacoes', id, null, { usuario_id: id });
  return { ok: true };
});

rota('DELETE', '/api/admin/pontuacoes', async (req) => {
  const adm = await exigeAdmin(req);
  await banco.zerarTodasPontuacoes();
  await auditar(req, adm, 'zerar_pontuacoes', 'pontuacoes', null, null, { todas: true });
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
        if (saida && saida.texto !== undefined) {
          res.writeHead(saida.status || 200, {
            'Content-Type': saida.tipo || 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            ...(saida.cabecalhos || {})
          });
          return res.end(saida.texto);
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
