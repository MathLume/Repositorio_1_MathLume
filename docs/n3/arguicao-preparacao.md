# Preparação para a arguição oral — N3 MathLume

A arguição dura 15 minutos: 5 minutos de leitura de código, 5 minutos de perguntas conceituais e 5 minutos de mudança ao vivo. O objetivo é explicar decisões e consequências, não decorar frases.

## Leitura de código: trechos que você precisa dominar

- `server.js`: `exigeLogin()` retorna 401 quando não há sessão; `exigePermissao()` consulta a permissão no banco e retorna 403 quando ela falta.
- `db.js`: operações sensíveis abrem transação, leem o estado anterior, atualizam, gravam auditoria e fazem COMMIT. Em erro, executam ROLLBACK.
- `seguranca.js`: geração aleatória e hash do token de recuperação.
- `validacoes.js`: validação de usuário, senha, token e dados recebidos pela API.
- `001_n3_up.sql` e `002_n3_matrix_up.sql`: estrutura e matriz de permissões; os DOWN devem reverter na ordem inversa.

## Perguntas conceituais — respostas em linguagem simples

### 1. O que é normalização e por que usar 3FN?
Normalização organiza os dados para evitar repetição e inconsistência. Na terceira forma normal, atributos não-chave dependem da chave, da chave toda e de nada além dela. No módulo, perfis e permissões ficam em tabelas próprias, ligadas por uma relação N:N, evitando repetir a lista de permissões em cada usuário.

### 2. Por que criar índices?
Índices ajudam o banco a localizar registros sem percorrer a tabela inteira em consultas frequentes. Eles melhoram leitura, mas ocupam espaço e aumentam o custo de escrita. Por isso é preciso comparar o EXPLAIN antes e depois, e não afirmar que um índice melhorou sem medir.

### 3. O que é uma transação?
É um conjunto de operações tratado como uma unidade. Ou todas são confirmadas com COMMIT, ou, se uma falhar, as mudanças são desfeitas com ROLLBACK. Aqui, alteração do usuário e evento de auditoria precisam permanecer juntos.

### 4. Por que a auditoria deve estar na mesma transação?
Para impedir que uma alteração sensível seja salva sem seu registro de auditoria. Se a gravação do evento falhar, o banco desfaz também a alteração principal.

### 5. Qual a diferença entre 401 e 403?
401 significa que a requisição não tem autenticação válida. 403 significa que o usuário está autenticado, mas não possui a permissão necessária.

### 6. O que é RBAC?
Role-Based Access Control: controle de acesso baseado em papéis. O usuário recebe um perfil, e o perfil está associado a permissões. A API verifica a permissão no servidor em cada rota protegida.

### 7. O que é SQL injection e como evitar?
É quando uma entrada maliciosa tenta alterar a estrutura de uma consulta SQL. A defesa é usar consultas parametrizadas, validação e nunca concatenar diretamente valores fornecidos pelo usuário no SQL.

### 8. O que é IDOR?
É uma falha em que alguém troca um identificador na requisição e acessa o registro de outra pessoa. A aplicação não pode confiar no ID recebido: deve verificar autenticação, autorização e propriedade do recurso no servidor.

### 9. O que é STRIDE?
É um modelo para classificar ameaças: Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service e Elevation of Privilege. Ajuda a identificar riscos e associar cada um a uma mitigação verificável.

### 10. Por que guardar hash do token, não o token?
Se o banco for exposto, o hash não revela diretamente o token original. Na recuperação, o sistema calcula o hash do token apresentado e compara com o armazenado. A validade de 30 minutos e a marcação de uso impedem reutilização.

### 11. Como funciona a CI?
A Integração Contínua executa automaticamente etapas de instalação, banco de teste, migrations, seed, testes, cobertura, rollback/reaplicação, auditoria de dependências e varredura de segredos. Ela ajuda a detectar regressões antes da integração.

### 12. O que é uma migration UP/DOWN?
UP aplica uma mudança no schema; DOWN desfaz essa mudança. A reversão deve ser testada e executada na ordem inversa das migrations. Nunca testar DOWN em produção.

## Pontos do projeto que precisam de atenção antes da arguição

- As senhas novas e redefinidas usam bcrypt com custo 12 sobre pré-hash SHA-256. Hashes legados scrypt são aceitos somente para compatibilidade e migrados para bcrypt após login válido.
- A EP definida é usuários. O comando `npm run db:seed --prefix MathLume/Backend` cria 20 usuários sintéticos, além de pontuações e eventos de auditoria.
- A matriz do operador e visitante deve ser demonstrada com chamadas reais, não apenas com a tabela no README.
- O PDF exige três comentários de autorrevisão na própria PR, cada um com decisão, alternativa descartada e justificativa.
- A PR precisa permanecer aberta, em draft, sem merge. A tag `n3-entrega` deve apontar para o último commit enviado.
- A pessoa responsável deve conseguir explicar o código e as alterações. Não decorar uma resposta que não corresponda ao código.

## Estrutura para uma mudança ao vivo

Quando o professor pedir uma alteração pequena:

1. Repita o requisito para confirmar o que será alterado.
2. Localize a camada correta: validação, autorização, persistência, migration ou teste.
3. Faça a menor mudança possível.
4. Acrescente ou ajuste um teste para o caso esperado e para um caso proibido/limite.
5. Execute o teste relacionado e explique o resultado.
6. Explique o impacto no banco e se exige migration UP/DOWN.
