'use strict';
/* Testes da lógica pura da N3 (node:test, sem banco e sem rede).
   Rodar: npm test   (dentro de MathLume/Backend) */
const test = require('node:test');
const assert = require('node:assert/strict');
const n3 = require('../n3');

/* ---------- matriz de permissões (RF2) ---------- */
test('admin pode tudo na matriz', () => {
  for (const acao of n3.ACOES) assert.equal(n3.pode('admin', acao), true, acao);
});

test('usuario não lista usuários nem consulta auditoria', () => {
  assert.equal(n3.pode('usuario', 'usuarios:listar'), false);
  assert.equal(n3.pode('usuario', 'usuarios:excluir'), false);
  assert.equal(n3.pode('usuario', 'auditoria:consultar'), false);
  assert.equal(n3.pode('usuario', 'auditoria:exportar'), false);
});

test('visitante não acessa pontuações nem auditoria', () => {
  assert.equal(n3.pode('visitante', 'pontuacoes:listar'), false);
  assert.equal(n3.pode('visitante', 'pontuacoes:criar'), false);
  assert.equal(n3.pode('visitante', 'auditoria:consultar'), false);
  assert.equal(n3.pode('visitante', 'usuarios:ler'), true);
});

test('papel desconhecido não pode nada', () => {
  assert.equal(n3.papelValido('superadmin'), false);
  assert.equal(n3.pode('superadmin', 'usuarios:ler'), false);
  assert.equal(n3.pode(undefined, 'usuarios:ler'), false);
});

test('usuario só acessa/edita a si mesmo; admin acessa todos', () => {
  const eu = { id: 'abc123', papel: 'usuario' };
  const adm = { id: 'adm001', papel: 'admin' };
  const vis = { id: 'vis001', papel: 'visitante' };
  assert.equal(n3.podeAcessarUsuario(eu, 'abc123', 'usuarios:editar'), true);
  assert.equal(n3.podeAcessarUsuario(eu, 'outro1', 'usuarios:editar'), false);
  assert.equal(n3.podeAcessarUsuario(eu, 'outro1', 'usuarios:ler'), false);
  assert.equal(n3.podeAcessarUsuario(adm, 'outro1', 'usuarios:editar'), true);
  assert.equal(n3.podeAcessarUsuario(vis, 'vis001', 'usuarios:ler'), true);
  assert.equal(n3.podeAcessarUsuario(vis, 'vis001', 'usuarios:editar'), false);
  assert.equal(n3.podeAcessarUsuario(null, 'abc123', 'usuarios:ler'), false);
});

/* ---------- validação da EP (RF3) ---------- */
test('validação aceita cadastro completo e normaliza e-mail', () => {
  const r = n3.validarDadosUsuario(
    { usuario: 'alexandre.g', email: ' ALEX@Exemplo.com ', senha: 'segredo1' },
    { exigirSenha: true });
  assert.deepEqual(r.dados, { usuario: 'alexandre.g', email: 'alex@exemplo.com', senha: 'segredo1' });
});

test('validação rejeita usuário, e-mail e senha inválidos', () => {
  assert.ok(n3.validarDadosUsuario({ usuario: 'ab', email: 'a@b.com', senha: '123456' }, { exigirSenha: true }).erro);
  assert.ok(n3.validarDadosUsuario({ usuario: 'com espaço', email: 'a@b.com', senha: '123456' }, { exigirSenha: true }).erro);
  assert.ok(n3.validarDadosUsuario({ usuario: 'valido', email: 'sem-arroba', senha: '123456' }, { exigirSenha: true }).erro);
  assert.ok(n3.validarDadosUsuario({ usuario: 'valido', email: 'a@b.com', senha: '123' }, { exigirSenha: true }).erro);
});

test('não-admin não muda papel (403); admin muda para papel válido', () => {
  const negado = n3.validarDadosUsuario({ papel: 'admin' }, { parcial: true, permitirPapel: false });
  assert.equal(negado.status, 403);
  const ok = n3.validarDadosUsuario({ papel: 'visitante' }, { parcial: true, permitirPapel: true });
  assert.equal(ok.dados.papel, 'visitante');
  assert.ok(n3.validarDadosUsuario({ papel: 'root' }, { parcial: true, permitirPapel: true }).erro);
});

test('atualização parcial vazia é rejeitada', () => {
  assert.ok(n3.validarDadosUsuario({}, { parcial: true }).erro);
  assert.deepEqual(
    n3.validarDadosUsuario({ email: 'novo@exemplo.com' }, { parcial: true }).dados,
    { email: 'novo@exemplo.com' });
});

/* ---------- auditoria: sanitização (RF4) ---------- */
test('sanitização remove senha, hash, token e segredos aninhados', () => {
  const limpo = n3.sanitizarAuditoria({
    usuario: 'alex', senha: 'segredo', senha_hash: 'sal:hash', token: 'abc',
    perfil: { papel: 'usuario', authorization: 'Bearer x', api_secret: 'y' },
    historico: [{ cookie: 'z', acao: 'login' }]
  });
  assert.deepEqual(limpo, {
    usuario: 'alex',
    perfil: { papel: 'usuario' },
    historico: [{ acao: 'login' }]
  });
});

test('resumoUsuario nunca expõe senha_hash', () => {
  const r = n3.resumoUsuario({
    id: '1', usuario: 'alex', email: 'a@b.com', papel: 'usuario',
    senha_hash: 'sal:hash', lumes: 250, criado_em: '2026-12-13', deleted_at: null
  });
  assert.equal('senha_hash' in r, false);
  assert.equal(r.usuario, 'alex');
});

/* ---------- auditoria: filtros e paginação (RF5) ---------- */
test('filtros de auditoria: página de 20 e deslocamento', () => {
  const { filtros } = n3.normalizarFiltrosAuditoria({ pagina: '3', acao: 'login', ator: 'alex' });
  assert.equal(filtros.limite, 20);
  assert.equal(filtros.deslocamento, 40);
  assert.equal(filtros.acao, 'login');
  assert.equal(filtros.ator, 'alex');
});

test('filtros de auditoria rejeitam ação e período inválidos', () => {
  assert.ok(n3.normalizarFiltrosAuditoria({ acao: 'apagar_tudo' }).erro);
  assert.ok(n3.normalizarFiltrosAuditoria({ de: 'não-é-data' }).erro);
  assert.ok(n3.normalizarFiltrosAuditoria({ de: '2026-12-14', ate: '2026-12-13' }).erro);
  const ok = n3.normalizarFiltrosAuditoria({ de: '2026-12-01', ate: '2026-12-13' });
  assert.ok(ok.filtros.de.startsWith('2026-12-01'));
});

test('totalPaginas arredonda para cima e nunca é zero', () => {
  assert.equal(n3.totalPaginas(0), 1);
  assert.equal(n3.totalPaginas(20), 1);
  assert.equal(n3.totalPaginas(21), 2);
  assert.equal(n3.totalPaginas(10000), 500);
});

/* ---------- auditoria: CSV (RF5) ---------- */
test('CSV escapa separador, aspas e quebra de linha', () => {
  assert.equal(n3.escaparCsv('simples'), 'simples');
  assert.equal(n3.escaparCsv('a;b'), '"a;b"');
  assert.equal(n3.escaparCsv('disse "oi"'), '"disse ""oi"""');
  assert.equal(n3.escaparCsv(null), '');
  assert.equal(n3.escaparCsv({ papel: 'admin' }), '"{""papel"":""admin""}"');
});

test('CSV neutraliza injeção de fórmula', () => {
  assert.equal(n3.escaparCsv('=2+2'), "'=2+2");
  assert.equal(n3.escaparCsv('@SUM(A1)'), "'@SUM(A1)");
});

test('auditoriaParaCsv gera cabeçalho e uma linha por registro', () => {
  const csv = n3.auditoriaParaCsv([{
    id: 1, criado_em: '2026-12-13 10:00:00', ator_id: 'a1', ator_usuario: 'alex',
    acao: 'login', entidade: 'usuarios', entidade_id: 'a1', ip: '127.0.0.1',
    valores_antes: null, valores_depois: { papel: 'usuario' }
  }]);
  const linhas = csv.trimEnd().split('\r\n');
  assert.equal(linhas.length, 2);
  assert.ok(linhas[0].startsWith('id;criado_em;ator_id;'));
  assert.ok(linhas[1].includes('login'));
});

/* ---------- Variante A: bloqueio temporário ---------- */
const T0 = Date.parse('2026-12-13T12:00:00Z');
const MIN = 60 * 1000;

test('quatro falhas não bloqueiam; a quinta bloqueia por 15 min', () => {
  let estado = { falhas_login: 0, falhas_janela_inicio: null, bloqueado_ate: null };
  for (let i = 1; i <= 4; i++) {
    estado = n3.estadoAposFalha(estado, T0 + i * MIN);
    assert.equal(estado.bloqueou, false);
    assert.equal(estado.falhas_login, i);
  }
  estado = n3.estadoAposFalha(estado, T0 + 5 * MIN);
  assert.equal(estado.bloqueou, true);
  assert.equal(estado.bloqueado_ate.getTime(), T0 + 5 * MIN + 15 * MIN);
  assert.equal(estado.falhas_login, 0);
});

test('durante o bloqueio está bloqueado; depois desbloqueia sozinho', () => {
  const estado = { bloqueado_ate: new Date(T0 + 15 * MIN) };
  assert.equal(n3.estaBloqueado(estado, T0), true);
  assert.equal(n3.estaBloqueado(estado, T0 + 15 * MIN), false);
  assert.equal(n3.estaBloqueado({ bloqueado_ate: null }, T0), false);
});

test('falha fora da janela de 10 min recomeça a contagem', () => {
  const antigo = { falhas_login: 4, falhas_janela_inicio: new Date(T0), bloqueado_ate: null };
  const estado = n3.estadoAposFalha(antigo, T0 + 11 * MIN);
  assert.equal(estado.bloqueou, false);
  assert.equal(estado.falhas_login, 1);
});

test('sucesso antes do limite limpa o contador', () => {
  assert.deepEqual(n3.estadoAposSucesso(), {
    falhas_login: 0, falhas_janela_inicio: null, bloqueado_ate: null, bloqueou: false
  });
});

test('mensagem de login é genérica (não revela se a conta existe)', () => {
  assert.equal(n3.MENSAGEM_LOGIN_GENERICA, 'E-mail ou senha incorretos.');
  assert.equal(n3.BLOQUEIO.maxFalhas, 5);
  assert.equal(n3.BLOQUEIO.janelaMs, 10 * MIN);
  assert.equal(n3.BLOQUEIO.duracaoMs, 15 * MIN);
});
