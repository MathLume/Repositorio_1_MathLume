'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hashToken } = require('../seguranca');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const temBanco = !!process.env.DATABASE_URL;
const banco = temBanco ? require('../db') : null;
const emailTeste = 'n3_teste_1@example.test';


test('integração: senhas novas usam bcrypt e hashes scrypt antigos migram no login', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  assert.match(usuario.senha_hash, /^\$2[aby]\$/);
  const prehash = crypto.createHash('sha256').update('MathLume:bcrypt:v1:', 'utf8').update('TesteN3!2026', 'utf8').digest('base64');
  const hashLocal = banco.hashSenha('TesteN3!2026');
  console.log('bcrypt diagnostic', {
    storedPrefix: usuario.senha_hash.slice(0, 7),
    storedLength: usuario.senha_hash.length,
    directCompare: bcrypt.compareSync(prehash, usuario.senha_hash),
    selfCompare: banco.confereSenha('TesteN3!2026', hashLocal),
    rawCompare: bcrypt.compareSync('TesteN3!2026', usuario.senha_hash)
  });
  assert.equal(banco.confereSenha('TesteN3!2026', usuario.senha_hash), true);

  const sal = crypto.randomBytes(16).toString('hex');
  const hashLegado = sal + ':' + crypto.scryptSync('TesteN3!2026', sal, 64).toString('hex');
  await banco.pool.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [hashLegado, usuario.id]);
  assert.equal(banco.confereSenha('TesteN3!2026', hashLegado), true);
  assert.equal(await banco.migrarHashSenhaLegada(usuario.id, 'TesteN3!2026', hashLegado), true);

  const atualizado = await banco.porEmail(emailTeste);
  assert.match(atualizado.senha_hash, /^\$2[aby]\$/);
  assert.equal(banco.confereSenha('TesteN3!2026', atualizado.senha_hash), true);
  assert.equal(banco.confereSenha('senha-incorreta', atualizado.senha_hash), false);

  const senhaLonga = 'A'.repeat(80);
  const hashLonga = banco.hashSenha(senhaLonga);
  assert.equal(banco.confereSenha(senhaLonga, hashLonga), true);
  assert.equal(banco.confereSenha('A'.repeat(72) + 'B'.repeat(8), hashLonga), false);
});

test('integração: seed possui pelo menos vinte usuários da EP', { skip: !temBanco }, async () => {
  const r = await banco.pool.query("SELECT count(*)::int AS total FROM usuarios WHERE id LIKE 'n3seed%' AND email LIKE '%@example.test'");
  assert.ok(r.rows[0].total >= 20, 'a EP usuarios precisa de pelo menos 20 registros sintéticos');
});

test('integração: somente hash do token é persistido', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  assert.ok(usuario);
  const token = await banco.criarTokenRecuperacao(usuario.id, '127.0.0.1');
  const consulta = await banco.pool.query(
    'SELECT token_hash, expira_em, utilizado_em FROM recuperacao_senhas WHERE usuario_id = $1',
    [usuario.id]
  );
  assert.equal(consulta.rowCount, 1);
  assert.equal(consulta.rows[0].token_hash, hashToken(token));
  assert.notEqual(consulta.rows[0].token_hash, token);
  assert.ok(consulta.rows[0].expira_em > new Date());
  assert.equal(consulta.rows[0].utilizado_em, null);
});

test('integração: token válido redefine senha e grava auditoria', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const senhaAnterior = usuario.senha_hash;
  const sessaoAnterior = await banco.criarSessao(usuario.id);
  const token = await banco.criarTokenRecuperacao(usuario.id, '127.0.0.1');
  await banco.redefinirSenhaAdmin(token, 'NovaSenhaN3!2026', '127.0.0.1');
  assert.equal(await banco.usuarioDaSessao(sessaoAnterior), null);
  const atualizado = await banco.porEmail(emailTeste);
  assert.notEqual(atualizado.senha_hash, senhaAnterior);
  const evento = await banco.pool.query(
    "SELECT id FROM auditoria WHERE ator_id = $1 AND acao = 'senha:redefinir' ORDER BY id DESC LIMIT 1",
    [usuario.id]
  );
  assert.equal(evento.rowCount, 1);
});

test('integração: token expirado é recusado', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const token = await banco.criarTokenRecuperacao(usuario.id, '127.0.0.1');
  await banco.pool.query(
    "UPDATE recuperacao_senhas SET expira_em = now() - interval '1 minute' WHERE usuario_id = $1",
    [usuario.id]
  );
  await assert.rejects(
    banco.redefinirSenhaAdmin(token, 'OutraSenhaN3!2026', '127.0.0.1'),
    /inválido ou expirado/
  );
});

test('integração: token usado não pode ser reutilizado', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const token = await banco.criarTokenRecuperacao(usuario.id, '127.0.0.1');
  await banco.redefinirSenhaAdmin(token, 'TerceiraSenhaN3!2026', '127.0.0.1');
  await assert.rejects(
    banco.redefinirSenhaAdmin(token, 'QuartaSenhaN3!2026', '127.0.0.1'),
    /inválido ou expirado/
  );
});

test('integração: falha na auditoria reverte a alteração do usuário', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const nomeAnterior = usuario.usuario;
  await assert.rejects(
    banco.renomearUsuario(usuario.id, 'NomeRollbackN3', usuario.id, 'ip-invalido')
  );
  const depois = await banco.porEmail(emailTeste);
  assert.equal(depois.usuario, nomeAnterior);
});

test('integração: exclusão lógica preserva conta, revoga sessões e permite restaurar', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const sessao = await banco.criarSessao(usuario.id);
  const tokenRecuperacao = await banco.criarTokenRecuperacao(usuario.id, '127.0.0.1');
  assert.equal(await banco.excluirUsuario(usuario.id, usuario.id, '127.0.0.1'), true);
  assert.equal(await banco.porEmail(emailTeste), null);
  assert.equal(await banco.usuarioDaSessao(sessao), null);
  await assert.rejects(banco.redefinirSenhaAdmin(tokenRecuperacao, 'SenhaDepoisDeletada!2026', '127.0.0.1'));
  assert.equal(await banco.restaurarUsuario(usuario.id, usuario.id, '127.0.0.1'), true);
  assert.ok(await banco.porEmail(emailTeste));
  const eventos = await banco.pool.query(
    "SELECT acao FROM auditoria WHERE entidade_id = $1 AND acao IN ('usuario:excluir', 'usuario:restaurar') ORDER BY id",
    [usuario.id]
  );
  assert.deepEqual(eventos.rows.slice(-2).map((r) => r.acao), ['usuario:excluir', 'usuario:restaurar']);
});

test('integração: filtro de auditoria trata tentativa de SQL injection como dado', { skip: !temBanco }, async () => {
  const resultado = await banco.listarAuditoria({ acao: "' OR 1=1 --", pagina: 1, limite: 20 });
  assert.equal(resultado.total, 0);
  assert.deepEqual(resultado.itens, []);
});

test('integração: perfil administrador possui permissões administrativas', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  assert.equal(await banco.temPermissao(admin.id, 'auditoria:ler'), true);
  assert.equal(await banco.temPermissao(admin.id, 'usuarios:excluir'), true);
});

if (banco) {
  test.after(async () => { await banco.fechar(); });
}

test('integração: consulta de auditoria com 10 mil eventos fica abaixo de 500 ms', { skip: !temBanco }, async () => {
  const usuario = await banco.porEmail(emailTeste);
  const inicio = process.hrtime.bigint();
  const resultado = await banco.listarAuditoria({
    inicio: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    atorId: usuario.id,
    acao: 'auditoria:benchmark',
    pagina: 1,
    limite: 20
  });
  const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
  assert.ok(resultado.total > 0, 'a massa de benchmark deve estar carregada');
  console.log('Consulta de auditoria (10 mil eventos): ' + duracaoMs.toFixed(2) + ' ms');
  assert.ok(duracaoMs < 500, 'consulta levou ' + duracaoMs.toFixed(2) + ' ms');
});

test('integração: alteração de permissões do perfil é auditada e reversível', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  const perfis = await banco.listarPerfisPermissoes();
  const operador = perfis.find((p) => p.nome === 'operador');
  assert.ok(operador);
  const anteriores = operador.permissoes;
  assert.equal(await banco.definirPermissoesPerfil(operador.id, ['pontuacoes:ler'], admin.id, '127.0.0.1'), true);
  const contaOperador = await banco.porEmail('n3_teste_2@example.test');
  assert.equal(await banco.temPermissao(contaOperador.id, 'pontuacoes:ler'), true);
  assert.equal(await banco.definirPermissoesPerfil(operador.id, anteriores, admin.id, '127.0.0.1'), true);
});

test('integração: permissões do administrador não podem ser removidas', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  const perfis = await banco.listarPerfisPermissoes();
  const perfilAdmin = perfis.find((p) => p.nome === 'administrador');
  await assert.rejects(
    banco.definirPermissoesPerfil(perfilAdmin.id, [], admin.id, '127.0.0.1'),
    /protegidas/
  );
  assert.equal(await banco.temPermissao(admin.id, 'auditoria:ler'), true);
});

test('integração: atualização administrativa altera usuário e grava auditoria', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  const operador = await banco.porEmail('n3_teste_2@example.test');
  const nomeOriginal = operador.usuario;
  await banco.atualizarUsuarioAdmin(
    operador.id,
    { usuario: 'n3_teste_2_edit', email: operador.email, perfil: 'operador' },
    admin.id,
    '127.0.0.1'
  );
  const atualizado = await banco.porEmail(operador.email);
  assert.equal(atualizado.usuario, 'n3_teste_2_edit');
  const evento = await banco.pool.query(
    "SELECT id FROM auditoria WHERE ator_id = $1 AND entidade_id = $2 AND acao = 'usuario:alterar' ORDER BY id DESC LIMIT 1",
    [admin.id, operador.id]
  );
  assert.equal(evento.rowCount, 1);
  await banco.atualizarUsuarioAdmin(
    operador.id,
    { usuario: nomeOriginal, email: operador.email, perfil: 'operador' },
    admin.id,
    '127.0.0.1'
  );
});

test('integração: não permite remover o último administrador', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  await assert.rejects(
    banco.atualizarUsuarioAdmin(
      admin.id,
      { usuario: admin.usuario, email: admin.email, perfil: 'visitante' },
      admin.id,
      '127.0.0.1'
    ),
    /último administrador/
  );
});

test('integração: permissões respeitam a matriz oficial dos três perfis', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail('n3_teste_1@example.test');
  const operador = await banco.porEmail('n3_teste_2@example.test');
  const visitante = await banco.porEmail('n3_teste_5@example.test');
  for (const usuario of [admin, operador, visitante]) {
    assert.equal(await banco.temPermissao(usuario.id, 'usuarios:ler'), true);
    assert.equal(await banco.temPermissao(usuario.id, 'recuperacao:solicitar'), true);
    assert.equal(await banco.temPermissao(usuario.id, 'recuperacao:redefinir'), true);
  }
  assert.equal(await banco.temPermissao(operador.id, 'usuarios:criar'), true);
  assert.equal(await banco.temPermissao(operador.id, 'usuarios:alterar_proprio'), true);
  assert.equal(await banco.temPermissao(operador.id, 'usuarios:excluir'), false);
  assert.equal(await banco.temPermissao(operador.id, 'auditoria:ler'), false);
  assert.equal(await banco.temPermissao(visitante.id, 'usuarios:criar'), false);
  assert.equal(await banco.temPermissao(visitante.id, 'usuarios:alterar_proprio'), false);
  assert.equal(await banco.temPermissao(visitante.id, 'perfis:gerenciar'), false);
  assert.equal(await banco.temPermissao(admin.id, 'perfis:gerenciar'), true);
  assert.equal(await banco.temPermissao(admin.id, 'usuarios:alterar_proprio'), true);
});

test('integração: criação de usuário e evento de auditoria são atômicos', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  const sufixo = Date.now().toString(36);
  const criado = await banco.criarUsuario({
    usuario: 'n3_criado_' + sufixo,
    email: 'n3_criado_' + sufixo + '@example.test',
    senha: 'SenhaCriacao!2026',
    papel: 'visitante',
    atorId: admin.id,
    ip: '127.0.0.1'
  });
  const evento = await banco.pool.query(
    "SELECT id, dados_depois FROM auditoria WHERE ator_id = $1 AND entidade_id = $2 AND acao = 'usuario:criar' ORDER BY id DESC LIMIT 1",
    [admin.id, criado.id]
  );
  assert.equal(evento.rowCount, 1);
  assert.equal(evento.rows[0].dados_depois.perfil, 'visitante');

  const emailFalha = 'n3_rollback_' + sufixo + '@example.test';
  await assert.rejects(banco.criarUsuario({
    usuario: 'n3_rollback_' + sufixo,
    email: emailFalha,
    senha: 'SenhaCriacao!2026',
    papel: 'visitante',
    atorId: admin.id,
    ip: 'ip-invalido'
  }));
  assert.equal(await banco.porEmail(emailFalha), null);
});

test('integração: filtros de auditoria por período, ator, ação e paginação', { skip: !temBanco }, async () => {
  const admin = await banco.porEmail(emailTeste);
  const resultado = await banco.listarAuditoria({
    inicio: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    fim: new Date(Date.now() + 60 * 1000).toISOString(),
    atorId: admin.id,
    acao: 'usuario:alterar',
    pagina: 1,
    limite: 5
  });
  assert.ok(resultado.total > 0);
  assert.ok(resultado.itens.length <= 5);
  assert.equal(resultado.pagina, 1);
  assert.equal(resultado.limite, 5);
  assert.ok(resultado.itens.every((item) => item.ator_id === admin.id && item.acao === 'usuario:alterar'));
});
