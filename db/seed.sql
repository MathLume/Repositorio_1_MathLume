-- SEED DE TESTE. Execute somente em banco descartável de desenvolvimento.
-- Contas de carga têm senha_hash inválido para autenticação: não são usuários de produção.
INSERT INTO usuarios(id,usuario,email,senha_hash,papel)
SELECT 'n3seed'||lpad(g::text,4,'0'),'n3_usuario_'||g,'n3_usuario_'||g||'@example.invalid',
       'disabled-test-account','usuario'
FROM generate_series(1,10) g
ON CONFLICT(id) DO NOTHING;
-- Perfis de carga: n3seed0001=Administrador, n3seed0002=Visitante, demais=Operador.
INSERT INTO n3_user_profiles(user_id,profile_id)
SELECT u.id,p.id FROM usuarios u
JOIN n3_profiles p ON p.nome = CASE u.id
  WHEN 'n3seed0001' THEN 'Administrador'
  WHEN 'n3seed0002' THEN 'Visitante'
  ELSE 'Operador' END
WHERE u.id LIKE 'n3seed%'
ON CONFLICT(user_id) DO UPDATE SET profile_id=EXCLUDED.profile_id;
INSERT INTO pontuacoes(id,usuario_id,pontos,nivel,combo_max,acertos,modo,dificuldade,venceu)
SELECT 'n3ep'||lpad(g::text,4,'0'),
       'n3seed'||lpad(((g-1)%10+1)::text,4,'0'),
       g*10,1,0,g,'finito','medio',false
FROM generate_series(1,20) g
ON CONFLICT(id) DO NOTHING;
INSERT INTO n3_audit(actor_user_id,action,entity_type,entity_id,occurred_at,ip_address,before_data,after_data)
-- Os 8 primeiros eventos são 'update' do mesmo usuário no mesmo dia,
-- para a Consulta 2 (GROUP BY/HAVING > 5) retornar linha já com o seed.
SELECT CASE WHEN g<=8 THEN 'n3seed0003'
            ELSE 'n3seed'||lpad(((g-1)%10+1)::text,4,'0') END,
       CASE WHEN g<=8 THEN 'update'
            ELSE (ARRAY['login','create','update','failed_login','restore'])[1+((g-1)%5)] END,
       'pontuacoes','n3ep'||lpad(((g-1)%20+1)::text,4,'0'),
       now()-(g||' minutes')::interval,'192.0.2.'||(1+(g%200)),
       CASE WHEN g%2=0 THEN '{"pontos":10}'::jsonb ELSE NULL END,
       CASE WHEN g%2=0 THEN '{"pontos":20}'::jsonb ELSE '{"resultado":"ok"}'::jsonb END
FROM generate_series(1,30) g;
