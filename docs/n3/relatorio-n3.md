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
O login consulta a conta pelo e-mail e confere a senha usando bcrypt com custo 12; hashes legados scrypt são migrados após autenticação válida.  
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
- Na inspeção inicial de 11/12, a branch estava 8 commits à frente de main. O trabalho subsequente acrescentou commits atômicos de diagnóstico, banco, API, segurança e testes, todos ainda isolados na branch N3.
- Este diagnóstico descreve a base encontrada e não declara concluídas as Partes B a H.

### Evidências da Parte A — correções em commits separados

- Política de senha mínima de 12 caracteres no formulário administrativo: commit `8f0241e53b9e` (`fix(admin): align password field with 12 character policy`).
- Proteção para não registrar token de recuperação em logs de produção: commit `f8557215810b` (`fix(security): prevent recovery token exposure in production logs`).

As duas dívidas foram corrigidas em commits distintos e possuem validações automatizadas associadas.

## 7. Parte B — Modelagem e banco de dados

- DER: `docs/n3/der-n3.md`.
- Migrations UP/DOWN: `001_n3_up.sql`/ `001_n3_down.sql` (estrutura) e `002_n3_matrix_up.sql`/ `002_n3_matrix_down.sql` (matriz oficial), em `MathLume/Backend/db/migrations/`.
- A migration cria perfis, permissões, relação N:N, referência de perfil no usuário, exclusão lógica e auditoria.
- Restrições: PKs, FKs, UNIQUE, NOT NULL e CHECK para nomes de perfil, códigos de permissão, ação/entidade e objetos JSONB.
- A coluna legada `usuarios.papel` permanece temporariamente para compatibilidade; o desvio está explicado no DER. Senhas novas e redefinidas usam bcrypt com custo 12; hashes scrypt existentes são aceitos temporariamente e migrados para bcrypt após login válido.
- Seed: 3 perfis, 20 usuários sintéticos da EP, 20 pontuações e 30 eventos iniciais de auditoria, mais 10.000 eventos de benchmark.
- Índices de auditoria: período, ator, ação, entidade e índice composto ator/ação/período.
- Consultas analíticas: `db/consultas.sql`; comparação EXPLAIN antes/depois: `db/benchmark.sql`.
- Plano observado em CI com 10 mil eventos: antes, Seq Scan com 1,680 ms; depois, Index Scan usando `auditoria_ator_acao_periodo_idx`, com 0,035 ms. A consulta pela API mediu entre 1,90 e 2,79 ms, abaixo do limite de 500 ms.
- Teste de rollback: a alteração do usuário e o evento de auditoria usam a mesma transação; uma falha ao gravar IP inválido força rollback e preserva o nome anterior.
- A migration é aplicada uma única vez por versão, sob advisory lock, e a CI valida DOWN seguido de UP.

## 8. Parte C — Perfis, permissões, CRUD e auditoria

- Perfis cadastrados: administrador, operador e visitante.
- A autorização é verificada no backend por `exigePermissao()`; ausência de sessão retorna 401 e falta de permissão retorna 403.
- A matriz oficial foi aplicada na migration 002: visitante lista/visualiza; operador lista/visualiza, cria e edita apenas o próprio registro; administrador possui todas as permissões. A checagem ocorre no backend.
- Cadastro de usuário e alteração de nome, exclusão lógica, restauração e redefinição de senha geram eventos de auditoria na mesma transação da alteração.
- Login bem-sucedido e falha de login também são registrados.
- Consulta de auditoria suporta período, usuário, ação e paginação; exportação CSV exige `auditoria:exportar` e mascara e-mail/IP.
- Endpoints administrativos de perfil permitem consultar e atualizar associações de permissões; o perfil administrador não pode ser desprovido de suas permissões.

## 9. Parte D — Segurança, STRIDE e LGPD

- Matriz STRIDE e inventário preliminar: `docs/n3/seguranca-stride-lgpd.md`.
- Simulação de SQL injection no filtro de auditoria: entrada é tratada como parâmetro literal e não altera a consulta.
- Simulação de IDOR: API test verifica 403 para visitante e operador sem permissão; chamada sem sessão verifica 401.
- Variante B: testes cobrem token válido, expirado, reutilizado e persistência apenas do hash.
- CSV mascara e-mail e IP; senha e token em texto puro não entram nos dados de auditoria.
- `.env` está no `.gitignore`; `.env.example` contém apenas placeholders.
- A CI inclui auditoria de dependências e varredura do histórico Git por segredos. A execução final dessas etapas deve estar verde no PR.

## 10. Parte E — Testes automatizados e CI

- Testes unitários para validação de cadastro, senha, token e pontuação.
- Testes de integração com PostgreSQL para recuperação, expiração, uso único, hash, rollback de auditoria, exclusão lógica/restauração, SQL injection, permissões e desempenho.
- Testes HTTP verificam 401 sem autenticação, 403 para visitante/operador e 200 para administrador.
- A consulta de auditoria com 10.000 eventos mediu 1,86–2,79 ms em execuções CI observadas (limite: 500 ms).
- Em uma execução CI concluída, 62 testes passaram e 0 falharam; foram observados 85,93% de cobertura de linhas em `db.js`, 100% em `validacoes.js` e 100% em `seguranca.js`.
- O script de cobertura exige pelo menos 70% de linhas em cada um desses três módulos N3.
- Workflow: `.github/workflows/n3-ci.yml`; inclui PostgreSQL, migrations, seed, EXPLAIN, testes, cobertura, DOWN/UP, Gitleaks e `npm audit`.
- A CI já passou em commits anteriores da branch; alterações posteriores continuam sendo revalidadas após cada ajuste.

## 11. Partes F, G e H — estado da entrega

- [x] Issue épica #121 e oito sub-issues #122–#129 criadas, atribuídas e identificadas com a label `n3`.
- [x] Pull Request #132 aberta da branch pessoal para `main`; foi convertida para Draft nesta revisão e permanece sem merge. Observação: a conversão ocorreu depois da abertura, portanto não comprova o requisito histórico de ter permanecido Draft desde o primeiro dia.
- [x] Três decisões técnicas documentadas em `docs/n3/decisoes-tecnicas.md`; rascunhos dos três comentários de autorrevisão estão em `docs/n3/rascunhos-autorrevisao-pr.md`. **Ainda é necessário que a responsável revise e publique os três comentários na conversa da PR.**
- [x] Descrição da PR preparada em `docs/n3/descricao-pr.md`; conferir se o corpo da PR contém resumo, issues relacionadas, instruções de teste, riscos e checklist.
- [x] README com instalação em até cinco comandos, variáveis, usuários sintéticos por perfil e selo da CI.
- [x] Relatório complementado com limitações conhecidas e declaração de uso de IA.
- [x] Script de fala do vídeo em `docs/n3/script-video.md` e preparação para arguição em `docs/n3/arguicao-preparacao.md`.
- [ ] Gravar vídeo com tela e voz, entre 5 e 8 minutos, e publicar como não listado.
- [x] A tag remota `n3-entrega` foi criada anteriormente, mas aponta para um commit anterior ao HEAD atual. **Recriar/atualizar a tag somente depois de concluir todas as correções e enviar o commit final.**
- [ ] Confirmar pelo histórico que existem pelo menos 15 commits atômicos em Conventional Commits distribuídos em quatro dias distintos.
- [ ] Confirmar checks verdes no commit final. A execução associada ao HEAD observado durante esta revisão ainda estava em andamento.


## 12. Limitações conhecidas do módulo

- O envio de e-mail da recuperação de senha permanece simulado para a atividade acadêmica. Em produção, o backend registra apenas que a solicitação foi processada, sem expor token ou e-mail nos logs.
- A coluna legada `usuarios.papel` permanece temporariamente para compatibilidade com consumidores antigos; a migração completa para `usuarios.perfil_id` depende da atualização desses consumidores.
- O seed contém dados sintéticos e deve ser executado somente em banco descartável/de teste. Nunca executar o seed nem migrations de reversão diretamente no banco de produção.
- A política de retenção dos dados pessoais de auditoria e os prazos do inventário LGPD são preliminares e precisam ser aprovados pelo controlador do sistema.
- **Ponto de conformidade a resolver antes da entrega:** o código atual utiliza `crypto.scrypt` para hash de senha. O enunciado da N3 cita expressamente bcrypt ou Argon2 no RF1. Não declarar esse requisito como plenamente atendido sem substituir/adequar o algoritmo ou obter orientação formal do professor.
- **Ponto de conformidade a resolver antes da entrega:** a EP identificada neste relatório é `usuarios`. O seed atual contém 10 usuários e 20 pontuações; o enunciado exige pelo menos 20 registros da EP. As pontuações não substituem 20 registros de usuários. Ajustar a massa sintética ou justificar formalmente a interpretação antes de afirmar atendimento integral.
- A demonstração de vídeo ainda precisa ser gravada pela responsável, com login de cada perfil, ação negada com HTTP 403, auditoria com valores anteriores/posteriores, recuperação da Variante B, CSV, testes e pipeline verde. Não gravar nem divulgar tokens, senhas reais ou connection strings.

## 13. Declaração de uso de IA

Foi utilizado ChatGPT como ferramenta de apoio durante o desenvolvimento da N3, especialmente para planejamento das etapas, explicação e revisão de código, análise de requisitos, elaboração/revisão de testes e preparação da documentação e do roteiro de demonstração.

A ferramenta foi utilizada como apoio, não como substituta da autoria ou da validação técnica. A responsável pela entrega deve revisar o conteúdo final, conferir cada alteração no repositório, executar os testes e ser capaz de explicar as decisões e os trechos de código na arguição oral. As sugestões que não correspondiam ao comportamento real do projeto ou ao enunciado devem ser corrigidas ou descartadas pela responsável antes da entrega.
