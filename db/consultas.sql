-- Q1: auditoria com usuário, perfil e EP afetada (JOIN de 4 tabelas).
SELECT a.id,a.action,u.usuario,p.nome AS perfil,ep.id AS ep_id,ep.pontos,a.occurred_at
FROM n3_audit a
LEFT JOIN usuarios u ON u.id=a.actor_user_id
LEFT JOIN n3_user_profiles up ON up.user_id=u.id
LEFT JOIN n3_profiles p ON p.id=up.profile_id
LEFT JOIN pontuacoes ep ON ep.id=a.entity_id
ORDER BY a.occurred_at DESC LIMIT 100;

-- Q2: usuários com mais de N alterações no mesmo dia (aqui N = 5;
-- troque o 5 do HAVING pelo limiar desejado).
SELECT actor_user_id, (occurred_at AT TIME ZONE 'UTC')::date AS dia, COUNT(*) AS alteracoes
FROM n3_audit
WHERE action='update'
GROUP BY actor_user_id,(occurred_at AT TIME ZONE 'UTC')::date
HAVING COUNT(*) > 5
ORDER BY dia DESC,alteracoes DESC;

-- Q3: ranking de perfis por volume de ações nos últimos 7 dias.
WITH acoes AS (
 SELECT up.profile_id,COUNT(*) AS total
 FROM n3_audit a JOIN n3_user_profiles up ON up.user_id=a.actor_user_id
 WHERE a.occurred_at >= now()-interval '7 days'
 GROUP BY up.profile_id
), ranking AS (
 SELECT p.nome,COALESCE(a.total,0) AS total,
        RANK() OVER(ORDER BY COALESCE(a.total,0) DESC) AS posicao
 FROM n3_profiles p LEFT JOIN acoes a ON a.profile_id=p.id
)
SELECT nome,total,posicao FROM ranking ORDER BY posicao,nome;
