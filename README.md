# MathLume — N3 Projeto Integrador II

[![N3 CI](https://github.com/MathLume/Repositorio_1_MathLume/actions/workflows/n3-ci.yml/badge.svg?branch=n3%2FMariazzy13cstos)](https://github.com/MathLume/Repositorio_1_MathLume/actions/workflows/n3-ci.yml)

Módulo N3 de Perfis, Permissões e Trilha de Auditoria, desenvolvido sobre o backend Node.js e PostgreSQL já existentes no MathLume.

## Escopo N3

- Perfis: administrador, operador e visitante.
- Permissões armazenadas em banco e verificadas no servidor.
- CRUD de usuários com exclusão lógica e restauração.
- Trilha de auditoria com ator, ação, entidade, data UTC, IP e valores anteriores/posteriores.
- Consulta paginada e exportação CSV com mascaramento de dados pessoais.
- Variante B: recuperação por token criptograficamente aleatório, validade de 30 minutos, hash no banco e uso único.
- Migrations versionadas UP/DOWN e seed sintético para testes. Senhas novas são armazenadas com bcrypt (custo 12).

## Requisitos

- Node.js 24.
- PostgreSQL 16+ (o ambiente publicado usa Neon).
- Git.

## Instalação e execução

Após clonar o repositório, execute os cinco comandos abaixo a partir da raiz:

```bash
cp MathLume/Backend/.env.example MathLume/Backend/.env
npm ci
npm run db:migrate --prefix MathLume/Backend
npm test --prefix MathLume/Backend
npm start --prefix MathLume/Backend
```

Antes de iniciar, edite `MathLume/Backend/.env` e informe a variável `DATABASE_URL` com a connection string do seu PostgreSQL/Neon. Não compartilhe nem versione esse arquivo.

## Variáveis de ambiente

| Variável | Finalidade |
|---|---|
| `DATABASE_URL` | Connection string PostgreSQL. Obrigatória. |
| `PORT` | Porta HTTP; padrão 3000. |
| `ADMIN_USUARIO` | Nome inicial do administrador. |
| `ADMIN_EMAIL` | E-mail inicial do administrador. |
| `ADMIN_SENHA` | Senha inicial; usar valor forte e mantê-lo fora do Git. |
| `TRUST_PROXY` | Definir 1 somente quando a aplicação estiver atrás de proxy confiável. |

O arquivo `.env` está no `.gitignore`. O arquivo `.env.example` contém apenas placeholders.

## Migrations e dados de teste

- UP: `001_n3_up.sql` e `002_n3_matrix_up.sql` em `MathLume/Backend/db/migrations/`
- DOWN: `002_n3_matrix_down.sql` e `001_n3_down.sql` (reverter na ordem inversa)
- Seed: `MathLume/Backend/db/seed.sql`
- Consultas: `MathLume/Backend/db/consultas.sql`
- EXPLAIN antes/depois: `MathLume/Backend/db/benchmark.sql`

O seed é exclusivamente sintético e deve ser executado somente em ambiente de teste. Ele cria 3 perfis, 20 usuários da EP, 20 pontuações, 30 eventos iniciais de auditoria e 10 mil eventos de benchmark.

Para carregar a massa de teste após aplicar as migrations, execute (somente em banco descartável):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f MathLume/Backend/db/seed.sql
```

Usuários sintéticos para validação de perfis:
- Administrador: `n3_teste_1@example.test`
- Operador: `n3_teste_2@example.test`
- Visitante: `n3_teste_5@example.test`

Senha sintética dos usuários de teste: `TesteN3!2026`. O seed usa `pgcrypto` para gerar hashes bcrypt; nunca reutilize essas credenciais em produção. A matriz oficial é: visitante pode listar/visualizar; operador pode listar/visualizar, criar e editar apenas o próprio registro; administrador pode executar todas as ações. A API verifica essas permissões no backend.

## Testes e qualidade

```bash
npm test --prefix MathLume/Backend
npm run test:coverage --prefix MathLume/Backend
npm audit --audit-level=high
```

A cobertura mínima exigida pelo script é de 70% para os módulos N3 de persistência, validação e segurança. A pipeline `.github/workflows/n3-ci.yml` executa PostgreSQL, migrations, seed, EXPLAIN, testes, cobertura, rollback/reaplicação, varredura de segredos e auditoria de dependências.

## Limitações conhecidas

- O envio de e-mail da recuperação está simulado para o ambiente acadêmico. O token não é registrado em logs de produção.
- A coluna legada `usuarios.papel` permanece durante a migração gradual para `usuarios.perfil_id`.
- O seed atual contém 10 usuários e 20 pontuações; como a EP definida na N3 é `usuarios`, completar pelo menos 20 usuários sintéticos antes de declarar atendido o mínimo de 20 registros da EP.
- O código atual utiliza `crypto.scrypt` para hash de senha; o enunciado cita bcrypt ou Argon2 no RF1. Confirmar/corrigir esse ponto antes da entrega final.
- A coluna legada `usuarios.papel` permanece durante a migração gradual para `usuarios.perfil_id`.
- A migration deve ser aplicada primeiro em uma branch de testes/backup do Neon; não executar DOWN em produção.

## Documentação N3

- [Relatório técnico A–H](docs/n3/relatorio-n3.md)
- [DER](docs/n3/der-n3.md)
- [Matriz de permissões](docs/n3/matriz-permissoes.md)
- [STRIDE e inventário LGPD](docs/n3/seguranca-stride-lgpd.md)
- [Roteiro resumido do vídeo](docs/n3/roteiro-video.md)
- [Script completo de fala para o vídeo](docs/n3/script-video.md)
- [Preparação para a arguição oral](docs/n3/arguicao-preparacao.md)
- [Script do vídeo de demonstração](docs/n3/script-video.md)
- [Rascunhos dos três comentários de autorrevisão da PR](docs/n3/rascunhos-autorrevisao-pr.md)
- [Decisões técnicas para a PR](docs/n3/decisoes-tecnicas.md)
- [Descrição sugerida da PR](docs/n3/descricao-pr.md)

## Declaração de uso de IA

Foi utilizado ChatGPT como apoio para planejamento, revisão, explicação de código, elaboração de testes e documentação. As alterações devem ser revisadas, testadas e explicadas pela responsável pela entrega; a IA não substitui a compreensão do código nem a autoria acadêmica.
