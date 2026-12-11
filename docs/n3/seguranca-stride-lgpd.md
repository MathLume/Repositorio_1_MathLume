# Segurança — STRIDE e inventário LGPD (N3)

## 1. Análise STRIDE

| Categoria | Ameaça e componente | Impacto | Mitigação implementada ou planejada | Evidência |
|---|---|---|---|---|
| Spoofing | Uso indevido de token de sessão ou token de recuperação roubado. | Acesso a conta sem credenciais legítimas. | Tokens aleatórios; persistência somente do hash; validade; uso único; invalidação de sessões após redefinição. | `seguranca.js`, `db.js` e testes de Variante B. |
| Tampering | Alteração de perfil, usuário ou pontuação por requisição manipulada. | Privilégio ou dados de jogo adulterados. | Perfil associado no banco; autorização no servidor; consultas parametrizadas; validação de payload. | `validacoes.js`, `temPermissao` e rotas protegidas. |
| Repudiation | Usuário negar alteração de conta ou redefinição de senha. | Falta de rastreabilidade. | Eventos de auditoria com ator, ação, entidade, data UTC, IP e valores anteriores/posteriores; escrita na mesma transação da alteração. | Funções transacionais de criação, alteração, exclusão, restauração e redefinição. |
| Information Disclosure | Token de recuperação, e-mail ou IP exposto em logs/exportação. | Comprometimento de conta e exposição de dados pessoais. | Token não aparece em log de produção; CSV mascara e-mail e IP; senhas nunca entram no JSON de auditoria. | Commit de correção de log e rota CSV. |
| Denial of Service | Tentativas excessivas de login, cadastro e recuperação. | Indisponibilidade ou consumo de recursos. | Limites por IP e janela de tempo nas rotas sensíveis; limites de corpo HTTP. | `limitar()` e `lerCorpo()` em `server.js`. |
| Elevation of Privilege | IDOR ou chamada direta a rota administrativa por usuário sem permissão. | Acesso indevido a dados e operações privilegiadas. | Verificação de permissão no backend; respostas 401/403; IDs nunca são tratados como autorização. | `exigePermissao()` e rotas administrativas. |

## 2. Simulações de ataque

### SQL injection no filtro de auditoria
- Entrada de teste: `' OR 1=1 --` no parâmetro `acao`.
- Resultado esperado: a entrada é tratada como valor literal; não altera a estrutura SQL.
- Implementação: filtros dinâmicos usam placeholders parametrizados.
- Teste automatizado: `test/n3-integracao.test.js`.

### IDOR / acesso sem autorização
- Cenário: conta visitante ou operador tenta chamar uma rota de administração sem a permissão exigida.
- Resultado esperado: HTTP 403; sem sessão, HTTP 401.
- Implementação: `exigePermissao()` consulta a associação perfil-permissão no banco.
- Observação: a matriz oficial de permissões de operador e visitante ainda precisa ser confirmada com a atividade antes da validação final desses perfis.

### Ataque específico da Variante B — reutilização de token
- Cenário: redefinir a senha com token válido e tentar reutilizá-lo.
- Resultado esperado: primeira redefinição aceita; segunda recusada.
- Implementação: consulta exige `utilizado_em IS NULL`, trava a linha e marca o token como utilizado na mesma transação.
- Teste automatizado: `token usado não pode ser reutilizado`.

## 3. Inventário preliminar de dados pessoais

| Dado | Finalidade | Base legal preliminar | Retenção | Controle de acesso |
|---|---|---|---|---|
| Nome de usuário | Identificação e funcionamento da conta. | Execução da relação/serviço — validar com o controlador. | Enquanto a conta estiver ativa; após exclusão, conforme política de retenção. | Usuário autenticado; consulta administrativa conforme permissão. |
| E-mail | Cadastro, identificação e recuperação de conta. | Execução da relação/serviço — validar com o controlador. | Enquanto necessário à conta e às obrigações aplicáveis. | Acesso restrito; CSV de auditoria mascara o e-mail. |
| Hash de senha | Verificação de credenciais sem armazenar senha em texto puro. | Segurança e execução do serviço — validar com o controlador. | Enquanto a conta existir; substituído na redefinição. | Nunca exposto em respostas ou auditoria. |
| Endereço IP | Segurança, rate limit e rastreabilidade de eventos. | Legítimo interesse/segurança — validar necessidade e balanceamento. | Prazo definido pela política de retenção a aprovar. | Restrito; exportação CSV mascara o IP. |
| Eventos de auditoria | Segurança, responsabilização e investigação de incidentes. | Legítimo interesse/segurança e exercício regular de direitos — validar com o controlador. | Prazo documentado a definir; evitar retenção indefinida. | Consulta e exportação exigem permissões específicas. |

**Nota:** as bases legais e prazos acima são propostas preliminares para discussão acadêmica; a definição final depende do controlador e da política institucional. Não registrar senha, token em texto puro ou segredo em dados de auditoria.

## 4. Medida de minimização implementada
A exportação CSV mascara e-mails (ex.: primeira letra + asteriscos + domínio) e endereços IP. Os objetos `dados_antes` e `dados_depois` também passam por mascaramento recursivo de campos de e-mail.

## 5. Verificações pendentes
- Executar `npm audit --audit-level=high` no pipeline e registrar o resultado.
- Fazer varredura de segredos no histórico Git e guardar evidência.
- Confirmar a matriz oficial dos perfis operador e visitante.
- A consulta de auditoria com 10 mil eventos mediu 2,79 ms em uma execução CI concluída (limite: 500 ms).
