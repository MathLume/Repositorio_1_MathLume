-- Carga de 10.000 eventos para medir auditoria. Banco de teste apenas.
-- Requer ao menos um usuário. O CTE evita credenciais e não altera partidas.
INSERT INTO n3_audit(actor_user_id,action,entity_type,entity_id,occurred_at,ip_address,before_data,after_data)
SELECT u.id,
       (ARRAY['create','update','delete','restore','login','failed_login'])[1+(g%6)],
       'pontuacoes',NULL,now()-(g||' seconds')::interval,
       '198.51.100.'||(1+(g%200)),
       CASE WHEN g%2=0 THEN jsonb_build_object('pontos',g) ELSE NULL END,
       jsonb_build_object('pontos',g+1)
FROM generate_series(1,10000) g
CROSS JOIN LATERAL (SELECT id FROM usuarios ORDER BY id LIMIT 1) u;
ANALYZE n3_audit;
