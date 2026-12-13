# Roteiro de gravação — demonstração N3 (5 a 8 minutos)

**Formato:** gravação de tela com narração da responsável.  
**Duração planejada:** aproximadamente 7 minutos.  
**Antes de gravar:** usar somente ambiente de teste; esconder connection strings, tokens e senhas; mostrar a matriz oficial de permissões já aplicada.

| Tempo | Tela / demonstração | Narração sugerida |
|---|---|---|
| 0:00–0:40 | GitHub: repositório, branch `n3/Mariazzy13cstos`, PR aberto. | “Esta é a entrega individual N3 do MathLume. O trabalho foi desenvolvido em branch separada, sem commits na main e sem mesclar a PR.” |
| 0:40–1:20 | README e arquitetura/DER. | “O backend Node.js acessa PostgreSQL. O módulo acrescenta perfis, permissões, exclusão lógica e auditoria, preservando as entidades de usuários e pontuações.” |
| 1:20–2:20 | Entrar como administrador; listar perfis e permissões. Mostrar respostas 401/403 em chamadas sem sessão e sem permissão. | “A autorização é verificada no servidor. A interface não é considerada uma barreira de segurança.” |
| 2:20–3:20 | CRUD: criar usuário, alterar dados/perfil, excluir logicamente e restaurar. | “As operações sensíveis registram o ator, ação, entidade, data, IP e os dados anteriores/posteriores. A exclusão lógica preserva o histórico e revoga sessões.” |
| 3:20–4:10 | Consulta de auditoria com filtro de período/usuário/ação; exportar CSV. | “A consulta é paginada e a exportação exige permissão específica. E-mails e IPs são mascarados e os campos sensíveis são redigidos.” |
| 4:10–5:00 | Recuperação de senha em ambiente de teste. Mostrar apenas a tela e estado do token; nunca expor token real. | “A Variante B usa token aleatório, hash persistido, validade de 30 minutos e uso único. Após redefinir, as sessões anteriores são invalidadas e a troca é auditada.” |
| 5:00–5:50 | Mostrar migrations, seed e benchmark SQL. | “As migrations têm UP e DOWN. O seed cria dados sintéticos e o EXPLAIN compara os planos antes e depois dos índices com 10 mil eventos.” |
| 5:50–6:40 | GitHub Actions: testes, cobertura, rollback/reaplicação, Gitleaks e npm audit. | “A pipeline executa PostgreSQL, migrations, testes automatizados, cobertura mínima, reversibilidade, varredura de segredos e auditoria de dependências.” |
| 6:40–7:10 | Mostrar limitações conhecidas e encerrar. | “O envio de e-mail permanece simulado no ambiente acadêmico. A matriz final dos perfis operador e visitante foi conferida com a atividade. Esta é a entrega N3.” |

## Checklist antes de gravar

- [ ] Matriz oficial de permissões confirmada e aplicada.
- [ ] CI verde no commit final.
- [ ] PR aberta para main e não mesclada.
- [ ] Tag `n3-entrega` criada no último commit.
- [ ] Nenhuma aba com `.env`, DATABASE_URL, senha ou token em texto puro.
- [ ] Dados demonstrados são sintéticos.
- [ ] Vídeo entre 5 e 8 minutos, com tela e voz.
