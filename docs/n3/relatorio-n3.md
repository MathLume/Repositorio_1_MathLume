# Relatório N3 — MathLume
## Parte A — Diagnóstico técnico e arquitetura
**Responsável:** Mariazzy13cstos  
**Branch:** `n3/Mariazzy13cstos`  
**Data do diagnóstico:** 11/12/2026  
**Base de comparação:** `main` (commit `54560c934e24cdf6074c45ce1f5a35573cb1b528`)

## 1. Escopo funcional validado

### EP — Usuários
A entidade `usuarios` representa as contas cadastradas no MathLume.  
Cada conta possui identificador, nome de usuário, e-mail e hash de senha.  
O cadastro valida os dados recebidos no servidor.  
O login consulta a conta pelo e-mail e confere a senha usando scrypt.  
O campo `papel` identifica o nível de acesso atual da conta.  
As sessões são representadas por tokens cujo hash é armazenado no banco.  
A conta também mantém saldo de Lumes e data de criação.

### EP2 — Pontuações
A entidade `pontuacoes` registra partidas realizadas pelos usuários.  
Cada pontuação referencia uma conta por chave estrangeira.  
São armazenados pontos, nível, combo, acertos, modo e dificuldade.  
O registro também informa se a partida foi vencida e sua data.  
Campos opcionais guardam erros e duração da partida.  
A API valida limites e consistência antes de persistir a pontuação.  
O ranking consulta os melhores resultados agrupados por jogador.  
O histórico e o resumo alimentam a tela de Carreira.

## 2. Arquitetura atual e ponto de inserção

```mermaid
flowchart TD
  U[Usuário / Navegador] --> F[Frontend MathLume]
  F -->|HTTP /api| V[Vercel API: api/index.js]
  V --> S[Backend: server.js]
  S --> D[db.js / consultas parametrizadas]
  D --> N[(PostgreSQL no Neon)]
  S --> P[Autenticação e sessões]
  S --> G[Rotas de jogo e pontuações]
  S -. módulo N3 a inserir .-> R[Perfis e permissões]
  R --> A[Trilha de auditoria]
  R --> D
  A --> D
```

O frontend é servido estaticamente pela Vercel. A entrada `api/index.js` encaminha as chamadas para `MathLume/Backend/server.js`. O backend centraliza as rotas e utiliza `db.js` para acessar o PostgreSQL no Neon. O módulo N3 deve ser integrado no backend existente, com persistência relacional por migrations e autorização executada no servidor.

## 3. Dívidas técnicas identificadas na branch main

| # | Dívida técnica observada em main | Severidade | Esforço estimado | Referência |
|---|---|---|---:|---|
| 1 | Política de senha do cadastro aceita mínimo de 6 caracteres. | Alta | 1 h | [server.js — L100-L109](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L100-L109) |
| 2 | Modelo de papéis limita-se a `usuario` e `admin`; não representa operador/visitante nem matriz de permissões. | Alta | 3 h | [schema.sql — L8-L15](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/schema.sql#L8-L15) |
| 3 | Exclusão de conta é física (`DELETE`), sem exclusão lógica ou restauração. | Alta | 3 h | [db.js — L103-L105](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/db.js#L103-L105) |
| 4 | O schema não possui tabela de auditoria nem trilha persistente de eventos. | Alta | 4 h | [schema.sql — estrutura atual](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/schema.sql) |
| 5 | CORS permite qualquer origem (`Access-Control-Allow-Origin: *`), sem allowlist configurável. | Média | 1 h | [server.js — L280-L283](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L280-L283) |
| 6 | A autorização está concentrada em uma verificação de administrador, sem autorização por ação/recurso. | Alta | 3 h | [server.js — L88-L97](https://github.com/MathLume/Repositorio_1_MathLume/blob/54560c934e24cdf6074c45ce1f5a35573cb1b528/MathLume/Backend/server.js#L88-L97) |

### Correções já registradas na branch N3
- Política mínima de senha elevada para 12 caracteres na implementação da branch, em commit separado de Conventional Commits.
- Log da recuperação ajustado em 11/12/2026: em produção, não registra token nem e-mail; em desenvolvimento, mantém simulação para teste. Commit: `f8557215810b30be8d17f2a57e7db064ed858f30`.

## 4. Riscos de implantação e mitigações

| Risco | Impacto | Mitigação planejada |
|---|---|---|
| Migration incompatível com dados existentes do Neon. | Alto — indisponibilidade ou perda de dados. | Migrations incrementais e reversíveis; backup/branch de teste; validar UP e DOWN antes de produção. |
| Regressão em login, cadastro, pontuações ou frontend ao introduzir novos papéis. | Alto — usuários legítimos podem perder acesso. | Preservar contratos atuais, criar testes de regressão e aplicar permissões por rota de forma gradual. |
| Auditoria falhar separada da alteração principal. | Alto — alteração sem rastreabilidade. | Executar alteração e evento de auditoria na mesma transação; testar rollback quando a auditoria falhar. |

## 5. Próximas decisões de arquitetura
1. Manter `usuarios` e `pontuacoes` como entidades existentes, sem recriá-las.
2. Acrescentar perfis, permissões, vínculo perfil-permissão e auditoria em migration própria.
3. Fazer autorização no backend; a interface não será considerada barreira de segurança.
4. Padronizar operações sensíveis para gravar evento de auditoria na mesma transação.
5. Manter a recuperação da Variante B com token aleatório, hash no banco, validade de 30 minutos, uso único e resposta pública genérica.

## 6. Situação e evidências
- Branch N3 criada a partir de `main`; comparação em 11/12: branch sem commits atrás da base.
- O histórico contém 8 commits N3 anteriores ao trabalho de 11/12; a correção de log de produção foi registrada em commit adicional.
- Este diagnóstico descreve a base encontrada e não declara concluídas as Partes B a H.
