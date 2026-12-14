# MathLume — N3 de Projeto Integrador II

[![N3 CI](https://github.com/MathLume/Repositorio_1_MathLume/actions/workflows/n3-ci.yml/badge.svg?branch=n3/JoelMBezerra)](https://github.com/MathLume/Repositorio_1_MathLume/actions/workflows/n3-ci.yml)

Branch de entrega: `n3/JoelMBezerra`  
Aluno: Joel Mendes Bezerra — matrícula 6771  
EP: `pontuacoes` · EP2: `usuarios` · Variante A: bloqueio temporário de login

## Onde está cada parte
- Relatório completo: `docs/n3/relatorio-n3.md`
- Migrations: `db/migrations/001_n3_up.sql` e `db/migrations/001_n3_down.sql`
- Seed e consultas: `db/seed.sql` e `db/consultas.sql`
- Permissões: `MathLume/Backend/permissoes.js`
- Regra de bloqueio: `MathLume/Backend/bloqueio-login.js`
- Testes: `MathLume/Backend/testes/n3.test.js`
- CI: `.github/workflows/n3-ci.yml`

## Como testar
Na raiz do repositório:

```powershell
node --test MathLume\Backend\testes\n3.test.js
```

Para rodar localmente, entrar em `MathLume\Backend`, configurar o `.env` com um banco próprio de teste e usar `npm.cmd start`. Nunca rodar migration ou seed no banco oficial sem autorização de quem cuida dele.

## Limitações
As limitações conhecidas e a declaração de uso de IA estão no fim do relatório, em `docs/n3/relatorio-n3.md`.
