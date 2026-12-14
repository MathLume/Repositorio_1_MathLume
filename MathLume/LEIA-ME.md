# MathLume — Backend + Frontend

Na raiz do repositório ficam `vercel.json`, `api/index.js` e `package.json`, usados só na
publicação no Vercel (veja `PUBLICAR.md`). O resto do projeto:
```
MathLume/
├── Backend/             ← servidor + conexão com o banco (PostgreSQL no Neon)
│   ├── server.js        ← API + serve a pasta Frontend (no PC); no Vercel só a API
│   ├── db.js            ← todo acesso ao banco passa por aqui
│   ├── n3.js            ← N3: matriz de permissões, bloqueio, auditoria (lógica pura)
│   ├── test/n3.test.js  ← testes da N3 (node:test, sem banco): npm test
│   ├── db/gerar_carga.js← carga de 10 mil registros de auditoria + medição
│   ├── schema.sql       ← as tabelas (criadas sozinhas quando o servidor liga)
│   ├── precos-loja.js   ← preços da loja em Lumes, conferidos pelo servidor
│   ├── env.js           ← lê o arquivo .env
│   ├── criar-admin.js   ← cria/promove ADM (ou troca a senha de um ADM)
│   ├── importar-json.js ← copia o banco antigo (data/banco.json) para o Neon — usar 1 vez
│   ├── .env.example     ← modelo de configuração (copie para .env)
│   └── package.json     ← dependência: pg (driver do PostgreSQL)
└── Frontend/
    ├── HTML/            ← tela-princ, minigamemat, dificuldade, loja, personalizacao,
    │                      TelaDeRank, TelaDeCarreira, admin
    ├── CSS/             ← um .css por tela
    ├── JS/              ← mathlume-api.js (fala com o Backend), mathlume-dados.js, sons.js
    └── assets/efeitos_sonoros/ ← músicas e efeitos (.mp3 / .wav)
```

## Banco de dados (Neon / PostgreSQL)
Tabelas: `usuarios`, `pontuacoes`, `sessoes`, `recuperacao_senhas` e, desde a N3,
`perfis`, `permissoes`, `perfil_permissoes` e `auditoria` (veja `Backend/schema.sql`).
- Nome de usuário e e-mail não se repetem (maiúsculas/minúsculas contam como iguais) —
  garantido pelo próprio banco, não só pelo código.
- Senhas guardadas com scrypt + sal. Sessões guardam só o hash do token.
- Excluir um usuário é **exclusão lógica** (`deleted_at`, desde a N3): a conta não loga,
  as sessões são encerradas, ela sai do ranking/listagens e pode ser restaurada pelo ADM.
  Pontuações e auditoria são preservadas.
- **Lumes** (moeda do jogo) ficam na coluna `usuarios.lumes`. Conta nova começa com **250**;
  o saldo nunca fica negativo (garantido pelo banco). Só o servidor desconta (compras) e só o ADM
  adiciona/retira (Painel do ADM).
- A conexão vem da variável `DATABASE_URL` (fica no `.env` local e no painel da hospedagem;
  **nunca** no GitHub).

## Rodar no seu computador
Precisa do **Node.js 18+**.
```
cd MathLume/Backend
copy .env.example .env      (no Windows; no Mac/Linux: cp .env.example .env)
# abra o .env e cole a DATABASE_URL do Neon
npm install                 (só na primeira vez)
npm start
```
Abra **http://localhost:3000**.

## Fazer alterações depois de publicado
1. Edite os arquivos e teste com `npm start`.
2. `git add .` → `git commit -m "o que mudou"` → `git push`
3. A hospedagem (Vercel) percebe o push na `main` e publica a nova versão sozinha em 1–2 minutos
   em https://mathlume.vercel.app.
   Os dados (contas e ranking) ficam no Neon e **não se perdem** com o deploy.

Dica: para testar mudanças sem mexer nos dados reais, crie uma *branch* no Neon
(Branches → Create branch) e use a URL dela no seu `.env` local.

## Comandos úteis
| Comando (dentro de `Backend/`) | Para quê |
|---|---|
| `npm start` | liga o site |
| `node criar-admin.js "nome" "email" "senha"` | cria ADM, ou promove/troca a senha se o e-mail já existir |
| `node importar-json.js` | copia `data/banco.json` (banco antigo) para o Neon; pode repetir sem duplicar |

## API
| Método | Rota | Quem |
|---|---|---|
| POST | /api/cadastro, /api/login, /api/logout | todos |
| GET | /api/disponivel?usuario=&email= | todos |
| GET/PATCH | /api/me | logado |
| POST | /api/pontuacoes | logado |
| GET | /api/me/lumes | logado (saldo de Lumes) |
| POST | /api/loja/comprar `{ categoria, id }` | logado (o servidor cobra o preço de `precos-loja.js`) |
| GET | /api/ranking?dificuldade=&modo= | todos |
| GET/POST/DELETE | /api/admin/... | só ADM |
| POST | /api/admin/usuarios/:id/lumes `{ quantidade }` | só ADM (positivo adiciona, negativo retira) |
| GET | /api/saude | verificação da hospedagem (não acessa o banco) |
| GET/POST | /api/usuarios | só ADM (listar/criar; `?incluirExcluidos=1` mostra excluídos) |
| GET/PATCH | /api/usuarios/:id | ADM ou o próprio usuário (não-admin não muda o papel) |
| DELETE | /api/usuarios/:id | só ADM (exclusão lógica; não exclui a si mesmo) |
| POST | /api/usuarios/:id/restaurar | só ADM |
| GET | /api/pontuacoes | logado (usuário só as próprias; ADM todas/`?usuarioId=`; visitante 403) |
| GET | /api/auditoria?de=&ate=&ator=&acao=&pagina= | só ADM (20 por página) |
| GET | /api/auditoria/exportar.csv | só ADM (mesmos filtros) |

## Módulo N3 — Perfis, Permissões e Auditoria
Entrega da N3 de Projeto Integrador II (Alexandre Gustavo de Assunção da Silva,
matrícula 6821). EP proposta `usuarios`, EP2 `pontuacoes` (aguardando confirmação
do professor), Variante A: **5 falhas de login em 10 min bloqueiam a conta por
15 min**, com mensagem genérica e desbloqueio automático.
- Três perfis (`admin`, `usuario`, `visitante`) com matriz de permissões verificada
  no servidor (`Backend/n3.js`): sem login **401**, sem permissão **403**.
- Trilha de auditoria (`auditoria`): criação/alteração/exclusão/restauração de
  usuário, login, falha, bloqueio e ações do ADM, com ator, IP, UTC e antes/depois
  em JSON — nunca senha, hash ou token.
- Documentação completa em `docs/n3/` (Partes A–H e relatório), migrations
  reversíveis em `db/migrations/`, CI em `.github/workflows/n3-ci.yml`.
- Testes sem banco: `cd MathLume/Backend && npm test` (cobertura: `npm run test:coverage`).

## Cuidados ao trabalhar em equipe
- Antes de dar `push`, procure por `<<<<<<<` no projeto: marcas de conflito do Git esquecidas
  quebram a página (o JavaScript para de funcionar).
- No servidor (Linux) maiúsculas importam: `Tela.HTML` e `Tela.html` são arquivos diferentes.
  Escreva os links exatamente como o nome do arquivo.

## Limites conhecidos
- O jogo roda no navegador: a pontuação passa por checagem básica, mas um jogador técnico ainda pode forjar.
- O saldo de Lumes já está no banco, mas os **itens comprados, itens equipados e boosters** continuam
  no `localStorage` (por navegador). Vão para o banco numa próxima tarefa.
- Ao mudar um preço da loja, mude em `Frontend/JS/mathlume-dados.js` **e** em `Backend/precos-loja.js`.
- Ainda não há gateway de pagamento: a compra de Lumes é por PIX e o ADM libera pelo painel.
- Recuperação de senha por e-mail ainda não existe (o ADM pode excluir a conta, ou use `criar-admin.js` para ADMs).
