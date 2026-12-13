'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');

require('./env');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL é obrigatória para carregar o seed N3.');
  process.exit(1);
}

const local = connectionString.includes('@localhost:') || connectionString.includes('@127.0.0.1:');
const pool = new Pool({
  connectionString,
  ssl: local ? false : true,
  max: 2
});

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, 'db', 'seed.sql'), 'utf8');
  await pool.query(sql);

  const usuarios = await pool.query(
    "SELECT id FROM usuarios WHERE id LIKE 'n3seed%' AND email LIKE '%@example.test' ORDER BY id"
  );
  if (usuarios.rowCount < 20) {
    throw new Error('O seed precisa criar pelo menos 20 usuários da EP; encontrados: ' + usuarios.rowCount);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const usuario of usuarios.rows) {
      const prehash = crypto.createHash('sha256').update('MathLume:bcrypt:v1:', 'utf8').update('TesteN3!2026', 'utf8').digest('base64');
      const hash = bcrypt.hashSync(prehash, 12);
      await client.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [hash, usuario.id]);
    }
    await client.query('COMMIT');
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => {});
    throw erro;
  } finally {
    client.release();
  }

  console.log('Seed N3 aplicado: ' + usuarios.rowCount + ' usuários com hashes bcryptjs.');
}

main()
  .catch((erro) => {
    console.error('Falha ao aplicar seed N3:', erro.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
