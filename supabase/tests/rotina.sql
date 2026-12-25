-- Teste da rotina: fichas, sessões com carga, meta com o treino feito, pesagem, água, suplementos e alarmes.
-- Rode depois dos stubs e das migrations. Qualquer diferença para com erro; no fim aparece "ok: rotina".
\set ON_ERROR_STOP 1
insert into auth.users values
  ('00000000-0000-0000-0000-0000000000a1','a1@x.com'), ('00000000-0000-0000-0000-0000000000a2','a2@x.com'), ('00000000-0000-0000-0000-0000000000a9','a9@x.com');
create or replace function pg_temp.como(u text, e text) returns void language plpgsql as $$ begin
 perform set_config('request.jwt.claim.sub', u, false);
 perform set_config('request.jwt.claims', json_build_object('sub',u,'email',e)::text, false); end $$;
create or replace function pg_temp.confere(o_que text, obtido anyelement, esperado anyelement) returns void language plpgsql as $$ begin
 if obtido is distinct from esperado then raise exception 'FALHA %: veio %, esperado %', o_que, obtido, esperado; end if;
 raise notice 'ok: %', o_que; end $$;
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','a1@x.com');
select public.criar_familia('Casa rotina', 'A1') as fam \gset
select id as pa from pessoa where user_id = auth.uid() \gset
insert into meta (pessoa_id, inicio, tmb_kcal, tdee_kcal, kcal, proteina_g, carboidrato_g, gordura_g, agua_ml)
  values (:'pa', '2026-12-01', 1800, 2400, 2000, 150, 200, 60, 2400);
insert into medida_corporal (pessoa_id, data, peso_kg) values (:'pa', '2026-12-01', 80);

-- Catálogo: todo mundo lê, ninguém edita.
select pg_temp.confere('catálogo cobre os 10 grupos', (select count(distinct grupo) from exercicio)::int, 10);
update exercicio set nome = 'x' where codigo = 'prancha';
select pg_temp.confere('catálogo não é editável', (select nome from exercicio where codigo = 'prancha'), 'Prancha');
do $$ begin insert into exercicio (codigo, nome, grupo, equipamento) values ('meu', 'Meu', 'core', 'corpo'); raise exception 'FALHA: entrou no catálogo';
  exception when insufficient_privilege then raise notice 'ok: ninguém insere no catálogo'; end $$;
insert into exercicio (familia_id, nome, grupo, equipamento) values (:'fam', 'Remada cavalinho', 'costas', 'barra') returning id as cavalinho \gset
select id as supino from exercicio where codigo = 'supino_reto_barra' \gset
select id as prancha from exercicio where codigo = 'prancha' \gset

-- Ficha A: segunda (28/12/2026 é segunda) e quinta às 18:00, aviso 30 min antes.
select public.salvar_ficha(null, :'pa', '{"nome":"A · Peito e costas","atividade":"Musculação moderada","met":3.5,"minutos":60,"dias":[4,1],"hora":"18:00","avisar":true,"antecedencia_min":30}',
  jsonb_build_array(jsonb_build_object('exercicio_id', :'supino', 'series', 3, 'reps_min', 8, 'reps_max', 12, 'descanso_s', 90),
                    jsonb_build_object('exercicio_id', :'cavalinho', 'series', 3, 'reps_min', 8, 'reps_max', 12),
                    jsonb_build_object('exercicio_id', :'prancha', 'series', 2, 'reps_min', 40, 'reps_max', 40, 'descanso_s', 45))) as ficha \gset
select pg_temp.confere('ficha com 3 exercícios', (select count(*) from treino_exercicio where treino_plano_id = :'ficha')::int, 3);
select pg_temp.confere('dias em ordem', (select dias from treino_plano where id = :'ficha'), '{1,4}'::smallint[]);
select public.salvar_ficha(:'ficha', :'pa', '{"nome":"A · Peito e costas","atividade":"Musculação moderada","met":3.5,"minutos":60,"dias":[1,4],"hora":"18:00"}',
  jsonb_build_array(jsonb_build_object('exercicio_id', :'supino', 'series', 3, 'reps_min', 8, 'reps_max', 12),
                    jsonb_build_object('exercicio_id', :'cavalinho', 'series', 3, 'reps_min', 8, 'reps_max', 12))) = :'ficha' as mesma;
select pg_temp.confere('editar troca os exercícios', (select count(*) from treino_exercicio where treino_plano_id = :'ficha')::int, 2);
do $$ begin perform public.salvar_ficha(null, (select id from pessoa limit 1), '{"atividade":"Corrida","met":8,"minutos":30,"dias":[]}'); raise exception 'FALHA: sem dia';
  exception when raise_exception then if sqlerrm like 'FALHA%' then raise; end if; raise notice 'ok: ficha sem dia recusada'; end $$;

-- Meta pelo treino: planejado, feito (vale o real) e pulado (zero).
update pessoa set meta_pelo_treino = true where id = :'pa';
-- planejado seg: (3,5 − 1) × 80 × 1 h = 200 kcal → (1800 × 1,2 + 200) × 2000/2400 = 1.967
select pg_temp.confere('meta com treino planejado', (select kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-28', '2026-12-28')), 1967::numeric);
select gen_random_uuid() as s1 \gset
select public.salvar_sessao(:'s1', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-28', 'status', 'andamento', 'nome', 'A'));
select pg_temp.confere('em andamento ainda vale o planejado', (select treino_kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-28', '2026-12-28')), 200::numeric);
select public.salvar_sessao(:'s1', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-28', 'status', 'feito', 'nome', 'A', 'minutos', 90, 'met', 3.5, 'esforco', 8),
  jsonb_build_array(jsonb_build_object('exercicio_id', :'supino', 'ordem', 0, 'serie', 1, 'carga_kg', 60, 'reps', 10),
                    jsonb_build_object('exercicio_id', :'supino', 'ordem', 0, 'serie', 2, 'carga_kg', 62.5, 'reps', 8),
                    jsonb_build_object('exercicio_id', :'prancha', 'ordem', 1, 'serie', 1, 'segundos', 40)));
select pg_temp.confere('feito vale os minutos reais', (select treino_kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-28', '2026-12-28')), 300::numeric);
-- Reenviar a mesma sessão (celular sem sinal) não duplica nada.
select public.salvar_sessao(:'s1', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-28', 'status', 'feito', 'nome', 'A', 'minutos', 90, 'met', 3.5),
  jsonb_build_array(jsonb_build_object('exercicio_id', :'supino', 'ordem', 0, 'serie', 1, 'carga_kg', 60, 'reps', 10),
                    jsonb_build_object('exercicio_id', :'supino', 'ordem', 0, 'serie', 2, 'carga_kg', 62.5, 'reps', 8)));
select pg_temp.confere('reenviar não duplica sessão', (select count(*) from treino_sessao)::int, 1);
select pg_temp.confere('reenviar não duplica séries', (select count(*) from treino_serie)::int, 2);
-- O aviso de "começou" que chega atrasado não apaga o treino pronto.
select public.salvar_sessao(:'s1', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-28', 'status', 'andamento', 'nome', 'A'));
select pg_temp.confere('começo atrasado não mexe no treino feito', (select status || ' ' || (select count(*) from treino_serie) from treino_sessao where id = :'s1'), 'feito 2');
select pg_temp.confere('última vez do supino: 2 séries', (select count(*) from ultimas_series(:'pa', array[:'supino', :'cavalinho']::uuid[]))::int, 2);
-- 1RM: 60 × (1 + 10/30) = 80; 62,5 × (1 + 8/30) = 79,2
select pg_temp.confere('1RM estimada', (select um_rm from evolucao_exercicio(:'pa', :'supino')), 80.0::numeric);
select pg_temp.confere('volume do supino', (select volume_kg from evolucao_exercicio(:'pa', :'supino')), 1100::numeric);
select pg_temp.confere('séries de peito na semana', (select series from series_por_grupo(:'pa', '2026-12-28', '2027-01-03') where grupo = 'peito'), 2::bigint);
-- Pular a quinta zera o treino; depois fazer troca o pulado.
select gen_random_uuid() as s2 \gset
select public.salvar_sessao(:'s2', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-31', 'status', 'pulado', 'nome', 'A'));
select pg_temp.confere('pulado zera o gasto', (select treino_kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-31', '2026-12-31')), 0::numeric);
select gen_random_uuid() as s3 \gset
select public.salvar_sessao(:'s3', :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2026-12-31', 'status', 'feito', 'nome', 'A', 'minutos', 60, 'kcal_informada', 350));
select pg_temp.confere('feito troca o pulado', (select string_agg(status, ',') from treino_sessao where data = '2026-12-31'), 'feito');
select pg_temp.confere('relógio vale mais que o MET', (select treino_kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-31', '2026-12-31')), 350::numeric);
-- Treino avulso soma ao dia sem treino.
select public.salvar_sessao(gen_random_uuid(), :'pa', '{"data":"2026-12-29","status":"feito","nome":"Corrida","minutos":30,"met":9}');
select pg_temp.confere('avulso soma', (select treino_kcal from metas_do_periodo(array[:'pa']::uuid[], '2026-12-29', '2026-12-29')), 320::numeric);
-- Treino apagado com sessão ainda só no celular: guarda sem o vínculo.
select public.salvar_sessao(gen_random_uuid(), :'pa', jsonb_build_object('treino_plano_id', gen_random_uuid(), 'data', '2026-12-20', 'status', 'feito', 'nome', 'Antigo', 'minutos', 45, 'met', 3.5)) as antiga \gset
select pg_temp.confere('sessão de treino apagado', (select treino_plano_id from treino_sessao where id = :'antiga'), null::uuid);

-- Alarmes, água, suplementos.
insert into alarme (pessoa_id, tipo, horas, dias) values (:'pa', 'pesagem', '{07:00}', '{1,4}'), (:'pa', 'agua', '{09:00,11:00}', '{0,1,2,3,4,5,6}'),
  (:'pa', 'semana', '{20:00}', '{0}'), (:'pa', 'compras', '{09:00}', '{6}');
insert into alarme (pessoa_id, tipo, nome, horas) values (:'pa', 'personalizado', 'Marcar exame', '{14:00}');
do $$ begin insert into alarme (pessoa_id, tipo, horas) values ((select id from pessoa limit 1), 'pesagem', '{08:00}'); raise exception 'FALHA: dois alarmes de pesagem';
  exception when unique_violation then raise notice 'ok: um alarme de pesagem por pessoa'; end $$;
do $$ begin insert into alarme (pessoa_id, tipo, horas) values ((select id from pessoa limit 1), 'personalizado', '{08:00}'); raise exception 'FALHA: sem nome';
  exception when check_violation then raise notice 'ok: personalizado precisa de nome'; end $$;
insert into suplemento_uso (pessoa_id, nome, dose, unidade, horas) values (:'pa', 'Creatina', 5, 'g', '{08:00}') returning id as creatina \gset
insert into suplemento_uso (pessoa_id, nome, horas) values (:'pa', 'Vitamina D', '{08:00}') returning id as vitd \gset
insert into suplemento_uso (pessoa_id, nome, horas, fim) values (:'pa', 'Encerrado', '{08:00}', '2026-12-10');
insert into agua_registro (pessoa_id, data, ml) values (:'pa', '2027-01-04', 1500);
-- Quinta 07/01/2027: já pesou, então o alarme de pesagem não toca.
insert into medida_corporal (pessoa_id, data, peso_kg, cintura_cm) values (:'pa', '2027-01-07', 79.4, 90);
reset role;
insert into push_inscricao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://x/1', 'k', 'a');

-- Horários de São Paulo (UTC−3). Segunda 04/01/2027.
set role service_role;
create or replace function pg_temp.avisos(quando timestamptz) returns text language sql as $$
  select coalesce(string_agg(titulo || ' | ' || corpo || ' | ' || destino, ' ## ' order by titulo), '') from public.avisos_devidos(quando) where user_id = '00000000-0000-0000-0000-0000000000a1' $$;
select pg_temp.confere('pesagem 07:00', pg_temp.avisos('2027-01-04 10:00+00'), 'Hora de se pesar | Em jejum, depois de ir ao banheiro. Última: 80 kg em 01/12. | peso');
select pg_temp.confere('não repete no minuto seguinte', pg_temp.avisos('2027-01-04 10:01+00'), '');
select pg_temp.confere('insiste 20 min depois', pg_temp.avisos('2027-01-04 10:20+00'), 'Ainda dá tempo: Hora de se pesar | Em jejum, depois de ir ao banheiro. Última: 80 kg em 01/12. | peso');
select pg_temp.confere('suplementos juntos, sem o encerrado', pg_temp.avisos('2027-01-04 11:00+00'), 'Suplementos · 08:00 | Creatina 5 g, Vitamina D. | hoje');
select pg_temp.confere('água com o que já bebeu', pg_temp.avisos('2027-01-04 12:00+00'), 'Beba água | 1.500 de 2.400 mL hoje. Um copo agora? | hoje');
select pg_temp.confere('personalizado', pg_temp.avisos('2027-01-04 17:00+00'), 'Marcar exame | Lembrete que você criou no app. | hoje');
select pg_temp.confere('treino 30 min antes', pg_temp.avisos('2027-01-04 20:30+00'), 'Treino em 30 min · A · Peito e costas | Supino reto com barra 3×8–12, Remada cavalinho 3×8–12. 60 min. | treino');
reset role;
set role authenticated;
insert into suplemento_tomado (suplemento_id, data, hora) values (:'creatina', '2027-01-04', '08:00');
insert into agua_registro (pessoa_id, data, ml) values (:'pa', '2027-01-04', 900);
select public.salvar_sessao(gen_random_uuid(), :'pa', jsonb_build_object('treino_plano_id', :'ficha', 'data', '2027-01-04', 'status', 'andamento', 'nome', 'A'));
reset role;
set role service_role;
select pg_temp.confere('insiste só no que falta tomar', pg_temp.avisos('2027-01-04 11:20+00'), 'Ainda dá tempo: Suplementos · 08:00 | Vitamina D. | hoje');
select pg_temp.confere('água batida não avisa mais', pg_temp.avisos('2027-01-04 14:00+00'), '');
select pg_temp.confere('treino em andamento não cobra', pg_temp.avisos('2027-01-04 20:50+00'), '');
select pg_temp.confere('já pesou hoje: sem alarme', pg_temp.avisos('2027-01-07 10:00+00'), '');
insert into alarme (pessoa_id, tipo, horas, dias) values (:'pa', 'medidas', '{07:30}', '{0}');
select pg_temp.confere('mediu há 3 dias: sem alarme de medidas', pg_temp.avisos('2027-01-10 10:30+00'), '');
select pg_temp.confere('mediu há 17 dias: alarme de medidas', pg_temp.avisos('2027-01-24 10:30+00') like 'Dia de tirar as medidas%', true);
select pg_temp.confere('compras no sábado', pg_temp.avisos('2027-01-09 12:00+00'), 'Beba água | 0 de 2.400 mL hoje. Um copo agora? | hoje ## Compra da semana | A lista da próxima semana está pronta no app, somando as dietas da casa. | compras');
select pg_temp.confere('resumo do domingo', pg_temp.avisos('2027-01-10 23:00+00'), 'Resumo da sua semana | Treinos: 0 de 2. Dias na meta: 0 de 7. Peso médio: 79,4 kg. | semana');
reset role;
-- Sem insistir: um aviso só.
update pessoa set aviso_insistir_min = null where id = :'pa';
set role service_role;
select pg_temp.confere('primeiro aviso', pg_temp.avisos('2027-01-11 10:00+00') <> '', true);
select pg_temp.confere('não insiste quando desligado', pg_temp.avisos('2027-01-11 10:20+00'), '');
reset role;

-- Resumo do período na semana de 28/12: 3 treinos feitos (2 fichas + corrida), 180 min.
set role authenticated;
select pg_temp.confere('treinos feitos na semana', (select treinos_feitos from resumo_periodo(:'pa', '2026-12-28', '2027-01-03')), 3);
select pg_temp.confere('minutos de treino', (select minutos_treino from resumo_periodo(:'pa', '2026-12-28', '2027-01-03')), 180);
select pg_temp.confere('água média', (select agua_media_ml from resumo_periodo(:'pa', '2027-01-04', '2027-01-10')), 2400::numeric);
select pg_temp.confere('avisos da família', (select aparelhos from avisos_da_familia() where pessoa_id = :'pa'), 1::bigint);

-- Alguém de fora não vê nem grava nada.
select pg_temp.como('00000000-0000-0000-0000-0000000000a9','a9@x.com');
select public.criar_familia('Outra casa', 'A9') as fam9 \gset
select pg_temp.confere('fora não vê sessões', (select count(*) from treino_sessao)::int, 0);
select pg_temp.confere('fora não vê séries', (select count(*) from treino_serie)::int, 0);
select pg_temp.confere('fora não vê fichas', (select count(*) from treino_exercicio)::int, 0);
select pg_temp.confere('fora não vê alarmes', (select count(*) from alarme)::int, 0);
select pg_temp.confere('fora não vê água', (select count(*) from agua_registro)::int, 0);
select pg_temp.confere('fora não vê tomados', (select count(*) from suplemento_tomado)::int, 0);
select pg_temp.confere('fora não vê exercício da família', (select count(*) from exercicio where familia_id is not null)::int, 0);
select pg_temp.confere('fora não vê avisos da outra família', (select count(*) from avisos_da_familia())::int, 1);
select set_config('t.pa', :'pa', false), set_config('t.s1', :'s1', false);
do $$ begin perform public.salvar_sessao(gen_random_uuid(), current_setting('t.pa')::uuid, '{"data":"2027-01-01","status":"feito","nome":"X","minutos":10}'); raise exception 'FALHA: fora gravou sessão';
  exception when insufficient_privilege then raise notice 'ok: fora não grava sessão'; end $$;
do $$ begin perform public.salvar_sessao(current_setting('t.s1')::uuid, (select id from pessoa limit 1), '{"data":"2027-01-01","status":"feito","nome":"X","minutos":10}'); raise exception 'FALHA: fora tomou a sessão';
  exception when insufficient_privilege or raise_exception then if sqlerrm like 'FALHA%' then raise; end if; raise notice 'ok: fora não toma sessão alheia'; end $$;
do $$ begin perform public.avisos_devidos(now()); raise exception 'FALHA: avisos_devidos aberto';
  exception when insufficient_privilege then raise notice 'ok: avisos_devidos é só do servidor'; end $$;
reset role;

-- Mudar de família leva os exercícios próprios que a pessoa usa.
update pessoa set familia_id = :'fam9' where id = :'pa';
select pg_temp.confere('ficha aponta para a cópia da nova família',
  (select e.familia_id from treino_exercicio te join exercicio e on e.id = te.exercicio_id where te.treino_plano_id = :'ficha' and e.nome = 'Remada cavalinho'), :'fam9'::uuid);
select 'ok: rotina' as resultado;
