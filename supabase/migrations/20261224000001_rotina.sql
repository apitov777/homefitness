-- Rotina do dia a dia: treino com ficha e carga, pesagem, água, suplementos e alarmes para tudo.
-- Treino: um treino_plano pode ter exercícios (vira ficha); a sessão feita guarda cada série com carga e repetições
-- e vale mais que o planejado na meta do dia. Alarmes: refeição, treino e suplemento têm horário próprio; pesagem,
-- medidas, água, compras, resumo da semana e os personalizados ficam em alarme. avisos_devidos junta tudo.

-- ---------------------------------------------------------------------------
-- Exercícios: catálogo (familia_id nulo) e os da família
-- ---------------------------------------------------------------------------

create table public.exercicio (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid references public.familia(id) on delete cascade,
  codigo text unique,                 -- só no catálogo; o app monta as fichas por ele
  nome text not null,
  grupo text not null check (grupo in ('peito', 'costas', 'ombros', 'biceps', 'triceps', 'quadriceps', 'posterior', 'gluteos', 'panturrilha', 'core')),
  secundarios text[] not null default '{}',
  equipamento text not null check (equipamento in ('barra', 'halteres', 'maquina', 'cabo', 'corpo', 'outro')),
  medida text not null default 'reps' check (medida in ('reps', 'segundos')),
  incremento_kg numeric not null default 2 check (incremento_kg >= 0), -- menor aumento de carga que faz sentido
  dica text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check ((familia_id is null) = (codigo is not null))
);
create index on public.exercicio (familia_id);
alter table public.exercicio enable row level security;
create policy "le catalogo e da familia" on public.exercicio for select to authenticated
  using (familia_id is null or public.eh_membro(familia_id));
create policy "familia insere" on public.exercicio for insert to authenticated
  with check (familia_id is not null and public.eh_membro(familia_id));
create policy "familia edita" on public.exercicio for update to authenticated
  using (familia_id is not null and public.eh_membro(familia_id))
  with check (familia_id is not null and public.eh_membro(familia_id));

-- ---------------------------------------------------------------------------
-- Ficha: o treino do plano ganha nome, aviso e exercícios
-- ---------------------------------------------------------------------------

alter table public.treino_plano
  add column nome text,
  add column ordem smallint not null default 0,
  add column avisar boolean not null default true,
  add column antecedencia_min smallint not null default 30 check (antecedencia_min between 0 and 240);

create table public.treino_exercicio (
  id uuid primary key default gen_random_uuid(),
  treino_plano_id uuid not null references public.treino_plano(id) on delete cascade,
  exercicio_id uuid not null references public.exercicio(id),
  ordem smallint not null default 0,
  series smallint not null check (series between 1 and 12),
  reps_min smallint not null check (reps_min between 1 and 600), -- repetições, ou segundos quando exercicio.medida = 'segundos'
  reps_max smallint not null check (reps_max between 1 and 600),
  descanso_s smallint not null default 90 check (descanso_s between 0 and 600),
  observacao text,
  check (reps_max >= reps_min)
);
create index on public.treino_exercicio (treino_plano_id);
create index on public.treino_exercicio (exercicio_id);
alter table public.treino_exercicio enable row level security;
create policy "segue o treino" on public.treino_exercicio for all to authenticated
  using (exists (select 1 from public.treino_plano t where t.id = treino_plano_id and public.pessoa_da_minha_familia(t.pessoa_id)))
  with check (exists (select 1 from public.treino_plano t where t.id = treino_plano_id and public.pessoa_da_minha_familia(t.pessoa_id)));

-- ---------------------------------------------------------------------------
-- Sessão: o treino que aconteceu (ou foi pulado) num dia, com as séries
-- ---------------------------------------------------------------------------

create table public.treino_sessao (
  id uuid primary key default gen_random_uuid(),  -- gerado no celular: reenviar depois de ficar sem sinal não duplica
  pessoa_id uuid not null references public.pessoa(id) on delete cascade,
  treino_plano_id uuid references public.treino_plano(id) on delete set null,
  data date not null,
  status text not null check (status in ('andamento', 'feito', 'pulado')),
  nome text not null,
  inicio timestamptz,
  fim timestamptz,
  minutos int check (minutos between 1 and 600),
  met numeric check (met > 1 and met < 25),
  kcal_informada numeric check (kcal_informada > 0),
  esforco smallint check (esforco between 1 and 10),
  observacao text,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.treino_sessao (pessoa_id, data);
create index on public.treino_sessao (treino_plano_id, data);
create trigger treino_sessao_updated_at before update on public.treino_sessao
  for each row execute function public.tocar_updated_at();

create table public.treino_serie (
  id uuid primary key default gen_random_uuid(),
  sessao_id uuid not null references public.treino_sessao(id) on delete cascade,
  exercicio_id uuid not null references public.exercicio(id),
  ordem smallint not null,            -- ordem do exercício na sessão
  serie smallint not null check (serie >= 1),
  carga_kg numeric check (carga_kg >= 0 and carga_kg <= 1000),
  reps smallint check (reps between 0 and 1000),
  segundos smallint check (segundos between 0 and 7200),
  check (reps is not null or segundos is not null)
);
create index on public.treino_serie (sessao_id);
create index on public.treino_serie (exercicio_id);

alter table public.treino_sessao enable row level security;
alter table public.treino_serie enable row level security;
create policy "familia gerencia" on public.treino_sessao for all to authenticated
  using (public.pessoa_da_minha_familia(pessoa_id)) with check (public.pessoa_da_minha_familia(pessoa_id));
create policy "segue a sessao" on public.treino_serie for all to authenticated
  using (exists (select 1 from public.treino_sessao s where s.id = sessao_id and public.pessoa_da_minha_familia(s.pessoa_id)))
  with check (exists (select 1 from public.treino_sessao s where s.id = sessao_id and public.pessoa_da_minha_familia(s.pessoa_id)));

-- Cria ou altera um treino do plano com os exercícios de uma vez.
-- p_treino: {nome, atividade, met, minutos, kcal_informada, dias, hora, avisar, antecedencia_min, ordem}
-- p_exercicios: [{exercicio_id, series, reps_min, reps_max, descanso_s, observacao}]
create or replace function public.salvar_ficha(p_id uuid, p_pessoa uuid, p_treino jsonb, p_exercicios jsonb default '[]'::jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_dias smallint[] := array(select jsonb_array_elements_text(p_treino -> 'dias')::smallint order by 1);
  ex jsonb;
  n smallint := 0;
begin
  if cardinality(v_dias) = 0 then
    raise exception 'escolha pelo menos um dia da semana';
  end if;
  if v_id is null then
    insert into public.treino_plano (pessoa_id, nome, atividade, met, minutos, kcal_informada, dias, hora, avisar, antecedencia_min, ordem)
      values (p_pessoa, nullif(trim(p_treino ->> 'nome'), ''), p_treino ->> 'atividade', (p_treino ->> 'met')::numeric,
              (p_treino ->> 'minutos')::int, (p_treino ->> 'kcal_informada')::numeric, v_dias, (p_treino ->> 'hora')::time,
              coalesce((p_treino ->> 'avisar')::boolean, true), coalesce((p_treino ->> 'antecedencia_min')::smallint, 30),
              coalesce((p_treino ->> 'ordem')::smallint, 0))
      returning id into v_id;
  else
    update public.treino_plano
      set nome = nullif(trim(p_treino ->> 'nome'), ''), atividade = p_treino ->> 'atividade', met = (p_treino ->> 'met')::numeric,
          minutos = (p_treino ->> 'minutos')::int, kcal_informada = (p_treino ->> 'kcal_informada')::numeric, dias = v_dias,
          hora = (p_treino ->> 'hora')::time, avisar = coalesce((p_treino ->> 'avisar')::boolean, true),
          antecedencia_min = coalesce((p_treino ->> 'antecedencia_min')::smallint, 30),
          ordem = coalesce((p_treino ->> 'ordem')::smallint, ordem)
      where id = v_id and pessoa_id = p_pessoa;
    if not found then
      raise exception 'treino não encontrado';
    end if;
    delete from public.treino_exercicio where treino_plano_id = v_id;
  end if;
  for ex in select * from jsonb_array_elements(coalesce(p_exercicios, '[]'::jsonb)) loop
    insert into public.treino_exercicio (treino_plano_id, exercicio_id, ordem, series, reps_min, reps_max, descanso_s, observacao)
      values (v_id, (ex ->> 'exercicio_id')::uuid, n, (ex ->> 'series')::smallint, (ex ->> 'reps_min')::smallint,
              (ex ->> 'reps_max')::smallint, coalesce((ex ->> 'descanso_s')::smallint, 90), nullif(trim(ex ->> 'observacao'), ''));
    n := n + 1;
  end loop;
  return v_id;
end $$;

-- Grava a sessão inteira (cabeçalho e séries). Repetir com o mesmo id substitui, então o celular pode reenviar.
-- p_sessao: {treino_plano_id, data, status, nome, inicio, fim, minutos, met, kcal_informada, esforco, observacao}
-- p_series: [{exercicio_id, ordem, serie, carga_kg, reps, segundos}]
create or replace function public.salvar_sessao(p_id uuid, p_pessoa uuid, p_sessao jsonb, p_series jsonb default '[]'::jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_treino uuid := (p_sessao ->> 'treino_plano_id')::uuid;
  v_data date := (p_sessao ->> 'data')::date;
begin
  -- O treino pode ter sido apagado enquanto a sessão estava só no celular: guarda a sessão sem o vínculo.
  if v_treino is not null and not exists (select 1 from public.treino_plano where id = v_treino and pessoa_id = p_pessoa) then
    v_treino := null;
  end if;
  -- Com sinal fraco, o aviso de "começou" pode chegar depois do treino pronto: não pode apagar as séries.
  if p_sessao ->> 'status' = 'andamento'
     and exists (select 1 from public.treino_sessao where id = p_id and pessoa_id = p_pessoa and status <> 'andamento') then
    return p_id;
  end if;
  insert into public.treino_sessao (id, pessoa_id, treino_plano_id, data, status, nome, inicio, fim, minutos, met, kcal_informada, esforco, observacao, criado_por)
    values (p_id, p_pessoa, v_treino, v_data, p_sessao ->> 'status', p_sessao ->> 'nome', (p_sessao ->> 'inicio')::timestamptz,
            (p_sessao ->> 'fim')::timestamptz, (p_sessao ->> 'minutos')::int, (p_sessao ->> 'met')::numeric,
            (p_sessao ->> 'kcal_informada')::numeric, (p_sessao ->> 'esforco')::smallint, nullif(trim(p_sessao ->> 'observacao'), ''),
            (select auth.uid()))
    on conflict (id) do update
      set treino_plano_id = excluded.treino_plano_id, data = excluded.data, status = excluded.status, nome = excluded.nome,
          inicio = excluded.inicio, fim = excluded.fim, minutos = excluded.minutos, met = excluded.met,
          kcal_informada = excluded.kcal_informada, esforco = excluded.esforco, observacao = excluded.observacao
      where public.treino_sessao.pessoa_id = p_pessoa;
  if not found then
    raise exception 'sessão de outra pessoa';
  end if;
  -- Um registro por treino e dia: fazer depois de marcar "não vou" (ou o contrário) troca o anterior.
  if v_treino is not null then
    delete from public.treino_sessao
      where treino_plano_id = v_treino and data = v_data and id <> p_id
        and (status in ('pulado', 'andamento') or p_sessao ->> 'status' = 'pulado');
  end if;
  delete from public.treino_serie where sessao_id = p_id;
  insert into public.treino_serie (sessao_id, exercicio_id, ordem, serie, carga_kg, reps, segundos)
    select p_id, (s ->> 'exercicio_id')::uuid, (s ->> 'ordem')::smallint, (s ->> 'serie')::smallint,
           (s ->> 'carga_kg')::numeric, (s ->> 'reps')::smallint, (s ->> 'segundos')::smallint
    from jsonb_array_elements(coalesce(p_series, '[]'::jsonb)) s;
  return p_id;
end $$;

-- As séries da última vez que a pessoa fez cada exercício, para mostrar ao lado das de hoje e sugerir a carga.
create or replace function public.ultimas_series(p_pessoa uuid, p_exercicios uuid[])
returns table (exercicio_id uuid, data date, serie smallint, carga_kg numeric, reps smallint, segundos smallint)
language sql stable security invoker set search_path = '' as $$
  with ultima as (
    select distinct on (ts.exercicio_id) ts.exercicio_id, s.id as sessao_id, s.data
    from public.treino_serie ts
    join public.treino_sessao s on s.id = ts.sessao_id
    where s.pessoa_id = p_pessoa and s.status = 'feito' and ts.exercicio_id = any (p_exercicios)
    order by ts.exercicio_id, s.data desc, s.created_at desc)
  select u.exercicio_id, u.data, ts.serie, ts.carga_kg, ts.reps, ts.segundos
  from ultima u
  join public.treino_serie ts on ts.sessao_id = u.sessao_id and ts.exercicio_id = u.exercicio_id
  order by u.exercicio_id, ts.serie;
$$;

-- Evolução de um exercício por dia: maior carga, 1RM estimada (Epley, até 12 repetições) e volume.
create or replace function public.evolucao_exercicio(p_pessoa uuid, p_exercicio uuid)
returns table (data date, carga_max numeric, um_rm numeric, volume_kg numeric, melhor_reps smallint, melhor_segundos smallint)
language sql stable security invoker set search_path = '' as $$
  select s.data, max(ts.carga_kg),
         round(max(ts.carga_kg * (1 + ts.reps / 30.0)) filter (where ts.reps between 1 and 12), 1),
         sum(ts.carga_kg * ts.reps), max(ts.reps), max(ts.segundos)
  from public.treino_serie ts
  join public.treino_sessao s on s.id = ts.sessao_id
  where s.pessoa_id = p_pessoa and s.status = 'feito' and ts.exercicio_id = p_exercicio
  group by s.data
  order by s.data;
$$;

-- Séries feitas por grupo muscular no período (o músculo principal de cada exercício).
create or replace function public.series_por_grupo(p_pessoa uuid, p_de date, p_ate date)
returns table (grupo text, series bigint)
language sql stable security invoker set search_path = '' as $$
  select e.grupo, count(*)
  from public.treino_serie ts
  join public.treino_sessao s on s.id = ts.sessao_id
  join public.exercicio e on e.id = ts.exercicio_id
  where s.pessoa_id = p_pessoa and s.status = 'feito' and s.data between p_de and p_ate
  group by e.grupo;
$$;

-- ---------------------------------------------------------------------------
-- Pesagem e medidas
-- ---------------------------------------------------------------------------

alter table public.pessoa
  add column peso_meta_kg numeric(5,2) check (peso_meta_kg between 30 and 350),
  -- Minutos até lembrar de novo do que ainda não foi marcado; nulo = avisa uma vez só.
  add column aviso_insistir_min smallint default 20 check (aviso_insistir_min between 5 and 120);
alter table public.medida_corporal
  add column peito_cm numeric(5,1),
  add column braco_cm numeric(5,1),
  add column coxa_cm numeric(5,1);

-- ---------------------------------------------------------------------------
-- Água
-- ---------------------------------------------------------------------------

create table public.agua_registro (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.pessoa(id) on delete cascade,
  data date not null,
  ml int not null check (ml between 10 and 5000),
  created_at timestamptz not null default now()
);
create index on public.agua_registro (pessoa_id, data);
alter table public.agua_registro enable row level security;
create policy "familia gerencia" on public.agua_registro for all to authenticated
  using (public.pessoa_da_minha_familia(pessoa_id)) with check (public.pessoa_da_minha_familia(pessoa_id));

-- ---------------------------------------------------------------------------
-- Suplementos e remédios com horário
-- ---------------------------------------------------------------------------

alter table public.suplemento_uso
  add column horas time[] not null default '{}',
  add column dias smallint[] not null default '{0,1,2,3,4,5,6}'
    check (cardinality(dias) > 0 and dias <@ '{0,1,2,3,4,5,6}'::smallint[]),
  add column avisar boolean not null default true;

create table public.suplemento_tomado (
  id uuid primary key default gen_random_uuid(),
  suplemento_id uuid not null references public.suplemento_uso(id) on delete cascade,
  data date not null,
  hora time not null,       -- o horário previsto que foi cumprido
  marcado_em timestamptz not null default now(),
  unique (suplemento_id, data, hora)
);
alter table public.suplemento_tomado enable row level security;
create policy "segue o suplemento" on public.suplemento_tomado for all to authenticated
  using (exists (select 1 from public.suplemento_uso s where s.id = suplemento_id and public.pessoa_da_minha_familia(s.pessoa_id)))
  with check (exists (select 1 from public.suplemento_uso s where s.id = suplemento_id and public.pessoa_da_minha_familia(s.pessoa_id)));

-- ---------------------------------------------------------------------------
-- Alarmes que não são de refeição, treino ou suplemento
-- ---------------------------------------------------------------------------

create table public.alarme (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.pessoa(id) on delete cascade,
  tipo text not null check (tipo in ('pesagem', 'medidas', 'agua', 'compras', 'semana', 'personalizado')),
  nome text,
  horas time[] not null check (cardinality(horas) between 1 and 24),
  dias smallint[] not null default '{0,1,2,3,4,5,6}'
    check (cardinality(dias) > 0 and dias <@ '{0,1,2,3,4,5,6}'::smallint[]),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (tipo <> 'personalizado' or nullif(trim(nome), '') is not null)
);
create index on public.alarme (pessoa_id);
-- Um alarme de cada tipo por pessoa; personalizados, quantos quiser.
create unique index alarme_um_por_tipo on public.alarme (pessoa_id, tipo) where tipo <> 'personalizado';
create trigger alarme_updated_at before update on public.alarme
  for each row execute function public.tocar_updated_at();
alter table public.alarme enable row level security;
create policy "familia gerencia" on public.alarme for all to authenticated
  using (public.pessoa_da_minha_familia(pessoa_id)) with check (public.pessoa_da_minha_familia(pessoa_id));

-- Quem da família já recebe avisos em algum aparelho (só a contagem, sem o endereço do aparelho).
create or replace function public.avisos_da_familia()
returns table (pessoa_id uuid, aparelhos bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, (select count(*) from public.push_inscricao i where i.user_id = p.user_id)
  from public.pessoa p
  join public.familia_membro m on m.familia_id = p.familia_id and m.user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Meta do dia: o treino que aconteceu vale mais que o planejado
-- ---------------------------------------------------------------------------

-- Feito: gasto da sessão (relógio, ou MET × minutos reais). Pulado: zero. Sem registro: o planejado para o dia.
create or replace function public.metas_do_periodo(p_pessoas uuid[], p_de date, p_ate date)
returns table (pessoa_id uuid, data date, kcal numeric, proteina_g numeric, carboidrato_g numeric, gordura_g numeric,
               tmb_kcal numeric, gasto_kcal numeric, treino_kcal numeric, pelo_treino boolean)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select p.id as pessoa_id, d::date as data, p.fator_rotina, p.meta_pelo_treino,
           m.kcal, m.tmb_kcal, m.tdee_kcal, m.proteina_g, m.carboidrato_g, m.gordura_g,
           (select mc.peso_kg from public.medida_corporal mc
             where mc.pessoa_id = p.id and mc.data <= d::date and mc.peso_kg is not null
             order by mc.data desc limit 1) as peso
    from public.pessoa p
    cross join generate_series(p_de, p_ate, interval '1 day') d
    left join public.meta m on m.pessoa_id = p.id and d::date >= m.inicio and (m.fim is null or d::date <= m.fim)
    where p.id = any (p_pessoas) and p_ate - p_de <= 62
  ),
  com_treino as (
    select b.*,
           coalesce((select sum(coalesce(t.kcal_informada, (t.met - 1) * b.peso * t.minutos / 60.0))
                     from public.treino_plano t
                     where t.pessoa_id = b.pessoa_id and t.ativo
                       and extract(dow from b.data)::smallint = any (t.dias)
                       and not exists (select 1 from public.treino_sessao s
                                       where s.treino_plano_id = t.id and s.data = b.data and s.status in ('feito', 'pulado'))), 0)
           + coalesce((select sum(coalesce(s.kcal_informada, (s.met - 1) * b.peso * s.minutos / 60.0))
                       from public.treino_sessao s
                       where s.pessoa_id = b.pessoa_id and s.data = b.data and s.status = 'feito'), 0) as treino,
           b.meta_pelo_treino and b.tmb_kcal is not null and b.tdee_kcal > 0 and b.kcal is not null as pelo
    from base b
  ),
  dia as (
    select c.*,
           case when c.pelo then c.tmb_kcal * c.fator_rotina + c.treino else c.tdee_kcal end as gasto,
           case when c.pelo then greatest(c.tmb_kcal, (c.tmb_kcal * c.fator_rotina + c.treino) * c.kcal / c.tdee_kcal)
                else c.kcal end as kcal_dia
    from com_treino c
  )
  select pessoa_id, data, round(kcal_dia), proteina_g,
         case when pelo then greatest(0, round(carboidrato_g + (kcal_dia - kcal) / 4)) else carboidrato_g end,
         gordura_g, round(tmb_kcal), round(gasto), round(treino), pelo
  from dia
  order by pessoa_id, data;
$$;

-- Resumo de um período (a semana, no app e no aviso de domingo). O peso é a média do período contra a média do
-- período anterior do mesmo tamanho: a balança de um dia só engana.
create or replace function public.resumo_periodo(p_pessoa uuid, p_de date, p_ate date)
returns table (dias_registrados int, dias_na_meta int, kcal_media numeric, kcal_meta_media numeric, proteina_media numeric,
               proteina_meta numeric, treinos_feitos int, treinos_previstos int, minutos_treino int, agua_media_ml numeric,
               pesagens int, peso_medio numeric, peso_medio_anterior numeric)
language sql stable security invoker set search_path = '' as $$
  with dias as (
    select md.data, md.kcal as meta, md.proteina_g as meta_p, v.kcal, v.proteina_g
    from public.metas_do_periodo(array[p_pessoa], p_de, p_ate) md
    left join public.v_dia_vs_meta v on v.pessoa_id = p_pessoa and v.data = md.data
  )
  select count(kcal) filter (where kcal > 0)::int,
         count(*) filter (where kcal between meta * 0.9 and meta * 1.1)::int,
         round(avg(kcal) filter (where kcal > 0)), round(avg(meta)),
         round(avg(proteina_g) filter (where kcal > 0)), round(max(meta_p)),
         (select count(*) from public.treino_sessao s where s.pessoa_id = p_pessoa and s.status = 'feito' and s.data between p_de and p_ate)::int,
         (select count(*) from public.treino_plano t
            join generate_series(p_de, p_ate, interval '1 day') d on extract(dow from d)::smallint = any (t.dias)
                 and d::date >= (t.created_at at time zone 'America/Sao_Paulo')::date
            where t.pessoa_id = p_pessoa and t.ativo)::int,
         (select coalesce(sum(s.minutos), 0) from public.treino_sessao s where s.pessoa_id = p_pessoa and s.status = 'feito' and s.data between p_de and p_ate)::int,
         (select round(avg(x.ml)) from (select sum(a.ml) as ml from public.agua_registro a where a.pessoa_id = p_pessoa and a.data between p_de and p_ate group by a.data) x),
         (select count(*) from public.medida_corporal m where m.pessoa_id = p_pessoa and m.peso_kg is not null and m.data between p_de and p_ate)::int,
         (select round(avg(m.peso_kg), 2) from public.medida_corporal m where m.pessoa_id = p_pessoa and m.data between p_de and p_ate),
         (select round(avg(m.peso_kg), 2) from public.medida_corporal m
            where m.pessoa_id = p_pessoa and m.data between p_de - (p_ate - p_de + 1) and p_de - 1)
  from dias;
$$;

-- ---------------------------------------------------------------------------
-- Avisos: tudo que vence agora, com a tela que abre ao tocar (destino)
-- ---------------------------------------------------------------------------

create or replace function public._mil(n numeric) returns text language sql immutable set search_path = '' as $$
  select replace(to_char(coalesce(n, 0), 'FM999,990'), ',', '.');
$$;

-- Cada evento avisa no horário; o que dá para marcar (insiste) avisa de novo depois de pessoa.aviso_insistir_min
-- se continuar pendente. O que já foi feito nem entra na lista. Tolerância de 15 min para atraso do cron.
drop function public.avisos_devidos(timestamptz);
create function public.avisos_devidos(p_agora timestamptz default now())
returns table (chave text, user_id uuid, titulo text, corpo text, destino text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with local as (
    select p.id as pessoa_id, p.user_id, p.aviso_resumo, p.aviso_insistir_min as insistir,
           (p_agora at time zone p.fuso)::date as dia,
           extract(dow from (p_agora at time zone p.fuso))::smallint as dow,
           (p_agora at time zone p.fuso)::timestamp as agora
    from public.pessoa p
    where p.user_id is not null
  ),
  refeicoes as (
    select 'refeicao:' || pr.id as id, l.pessoa_id, l.dia + pr.hora as quando, true as insiste,
           coalesce(pr.nome, case pr.tipo
             when 'cafe' then 'Café da manhã' when 'lanche_manha' then 'Lanche da manhã'
             when 'almoco' then 'Almoço' when 'lanche_tarde' then 'Lanche da tarde'
             when 'jantar' then 'Jantar' when 'ceia' then 'Ceia' when 'pre_treino' then 'Pré-treino'
             when 'pos_treino' then 'Pós-treino' else 'Refeição' end) || ' · ' || to_char(pr.hora, 'HH24:MI') as titulo,
           coalesce((
             select string_agg(split_part(al.nome, ',', 1) || ' ' || trim(to_char(i.quantidade_g, 'FM999990')) || ' g', ', ' order by i.ordem)
             from (
               select di.alimento_id, di.quantidade_g, di.ordem from public.plano_dia_item di
               join public.plano_dia pd on pd.id = di.plano_dia_id
               where pd.plano_refeicao_id = pr.id and pd.data = l.dia
               union all
               select pi.alimento_id, pi.quantidade_g, pi.ordem from public.plano_item pi
               where pi.plano_refeicao_id = pr.id
                 and not exists (select 1 from public.plano_dia pd where pd.plano_refeicao_id = pr.id and pd.data = l.dia)
             ) i
             join public.alimento al on al.id = i.alimento_id), 'Hora de comer') ||
           '. Abra o app e marque se fez.' as corpo,
           'hoje' as destino
    from public.plano_refeicao pr
    join local l on l.pessoa_id = pr.pessoa_id
    where pr.ativo and pr.avisar and l.dow = any (pr.dias)
      and not exists (select 1 from public.plano_checagem c where c.plano_refeicao_id = pr.id and c.data = l.dia)
  ),
  treinos as (
    select 'treino:' || t.id as id, l.pessoa_id, l.dia + t.hora - make_interval(mins => t.antecedencia_min::int) as quando, true as insiste,
           'Treino' || case when t.antecedencia_min > 0 then ' em ' || t.antecedencia_min || ' min' else ' agora' end ||
             ' · ' || coalesce(t.nome, t.atividade) as titulo,
           coalesce((select string_agg(e.nome || ' ' || te.series || '×' || case when te.reps_min = te.reps_max then te.reps_min::text else te.reps_min || '–' || te.reps_max end ||
                                       case when e.medida = 'segundos' then ' s' else '' end, ', ' order by te.ordem)
                     from (select * from public.treino_exercicio x where x.treino_plano_id = t.id order by x.ordem limit 3) te
                     join public.exercicio e on e.id = te.exercicio_id) ||
                    case when (select count(*) from public.treino_exercicio x where x.treino_plano_id = t.id) > 3 then '…' else '.' end || ' ', '') ||
             t.minutos || ' min.' as corpo,
           'treino' as destino
    from public.treino_plano t
    join local l on l.pessoa_id = t.pessoa_id
    where t.ativo and t.avisar and t.hora is not null and l.dow = any (t.dias)
      and not exists (select 1 from public.treino_sessao s where s.treino_plano_id = t.id and s.data = l.dia)
  ),
  suplementos as (
    select 'suplemento:' || l.pessoa_id || ':' || h.hora as id, l.pessoa_id, l.dia + h.hora as quando, true as insiste,
           'Suplementos · ' || to_char(h.hora, 'HH24:MI') as titulo,
           string_agg(s.nome || coalesce(' ' || trim(to_char(s.dose, 'FM999990.##'), '.') || ' ' || s.unidade, ''), ', ' order by s.nome) || '.' as corpo,
           'hoje' as destino
    from public.suplemento_uso s
    join local l on l.pessoa_id = s.pessoa_id
    cross join lateral unnest(s.horas) as h(hora)
    where s.avisar and l.dow = any (s.dias) and (s.inicio is null or s.inicio <= l.dia) and (s.fim is null or s.fim >= l.dia)
      and not exists (select 1 from public.suplemento_tomado x where x.suplemento_id = s.id and x.data = l.dia and x.hora = h.hora)
    group by l.pessoa_id, l.dia, h.hora
  ),
  proprios as (
    select 'alarme:' || a.id || ':' || h.hora as id, l.pessoa_id, l.dia + h.hora as quando, a.tipo in ('pesagem', 'medidas') as insiste,
           case a.tipo when 'pesagem' then 'Hora de se pesar' when 'medidas' then 'Dia de tirar as medidas'
             when 'agua' then 'Beba água' when 'compras' then 'Compra da semana' when 'semana' then 'Resumo da sua semana'
             else a.nome end as titulo,
           case a.tipo
             when 'pesagem' then 'Em jejum, depois de ir ao banheiro.' || coalesce(' Última: ' || replace(trim(to_char(up.peso_kg, 'FM990.99'), '.'), '.', ',') || ' kg em ' || to_char(up.data, 'DD/MM') || '.', '')
             when 'medidas' then 'Cintura na altura do umbigo, sem apertar a fita, sempre no mesmo horário.'
             when 'agua' then public._mil(ag.ml) || coalesce(' de ' || public._mil(mt.agua_ml), '') || ' mL hoje. Um copo agora?'
             when 'compras' then 'A lista da próxima semana está pronta no app, somando as dietas da casa.'
             when 'semana' then
               'Treinos: ' || rs.treinos_feitos || case when rs.treinos_previstos > 0 then ' de ' || rs.treinos_previstos else '' end ||
               '. Dias na meta: ' || rs.dias_na_meta || ' de 7' ||
               coalesce('. Peso médio: ' || replace(trim(to_char(rs.peso_medio, 'FM990.9'), '.'), '.', ',') || ' kg' ||
                 coalesce(' (' || case when rs.peso_medio >= rs.peso_medio_anterior then '+' else '−' end ||
                   replace(to_char(abs(rs.peso_medio - rs.peso_medio_anterior), 'FM990.0'), '.', ',') || ')', ''), '') || '.'
             else 'Lembrete que você criou no app.' end as corpo,
           case a.tipo when 'pesagem' then 'peso' when 'medidas' then 'peso' when 'compras' then 'compras' when 'semana' then 'semana' else 'hoje' end as destino
    from public.alarme a
    join local l on l.pessoa_id = a.pessoa_id
    cross join lateral unnest(a.horas) as h(hora)
    left join lateral (select m.peso_kg, m.data from public.medida_corporal m
                       where a.tipo = 'pesagem' and m.pessoa_id = l.pessoa_id and m.peso_kg is not null and m.data <= l.dia
                       order by m.data desc limit 1) up on true
    left join lateral (select coalesce(sum(r.ml), 0) as ml from public.agua_registro r
                       where a.tipo = 'agua' and r.pessoa_id = l.pessoa_id and r.data = l.dia) ag on true
    left join lateral (select m.agua_ml from public.meta m
                       where a.tipo = 'agua' and m.pessoa_id = l.pessoa_id and l.dia >= m.inicio and (m.fim is null or l.dia <= m.fim) limit 1) mt on true
    -- O resumo da semana só é calculado na hora de mandar.
    left join lateral (select * from public.resumo_periodo(l.pessoa_id, l.dia - 6, l.dia)
                       where a.tipo = 'semana' and l.agora >= l.dia + h.hora and l.agora < l.dia + h.hora + interval '15 minutes') rs on a.tipo = 'semana'
    where a.ativo and l.dow = any (a.dias)
      and not (a.tipo = 'pesagem' and up.data = l.dia)
      -- Medidas de duas em duas semanas: menos que isso a fita não mostra diferença.
      and not (a.tipo = 'medidas' and exists (select 1 from public.medida_corporal m where m.pessoa_id = l.pessoa_id and m.data > l.dia - 13 and m.data <= l.dia and m.cintura_cm is not null))
      and not (a.tipo = 'agua' and ag.ml >= coalesce(mt.agua_ml, 100000))
  ),
  resumos as (
    select 'resumo:' || l.pessoa_id as id, l.pessoa_id, l.dia + l.aviso_resumo as quando, false as insiste,
           case
             when m.kcal is null then 'Resumo do dia'
             when coalesce(v.kcal, 0) between m.kcal * 0.9 and m.kcal * 1.1 then 'Meta do dia batida ✅'
             else 'Meta do dia não batida'
           end as titulo,
           public._mil(v.kcal) ||
             coalesce(' de ' || public._mil(m.kcal) || ' kcal (' || round(100 * coalesce(v.kcal, 0) / m.kcal) || '%)', ' kcal') ||
             coalesce(', proteína ' || round(coalesce(v.proteina_g, 0)) || ' de ' || round(m.proteina_g) || ' g', '') ||
             case when pl.total > 0 then '. ' || pl.feitas || ' de ' || pl.total || ' refeições do plano feitas' else '' end ||
             case when tr.feitos > 0 then '. Treino feito' when tr.previstos > 0 then '. Treino do dia ficou sem marcar' else '' end || '.' as corpo,
           'hoje' as destino
    from local l
    left join lateral public.metas_do_periodo(array[l.pessoa_id], l.dia, l.dia) m on true
    left join public.v_dia_vs_meta v on v.pessoa_id = l.pessoa_id and v.data = l.dia
    cross join lateral (
      select count(*) as total, count(*) filter (where c.status in ('feita', 'trocada')) as feitas
      from public.plano_refeicao pr
      left join public.plano_checagem c on c.plano_refeicao_id = pr.id and c.data = l.dia
      where pr.pessoa_id = l.pessoa_id and pr.ativo and l.dow = any (pr.dias)
    ) pl
    cross join lateral (
      select (select count(*) from public.treino_sessao s where s.pessoa_id = l.pessoa_id and s.data = l.dia and s.status = 'feito') as feitos,
             (select count(*) from public.treino_plano t where t.pessoa_id = l.pessoa_id and t.ativo and l.dow = any (t.dias)
                and not exists (select 1 from public.treino_sessao s where s.treino_plano_id = t.id and s.data = l.dia and s.status = 'pulado')) as previstos
    ) tr
    where l.aviso_resumo is not null
      and (m.kcal is not null or pl.total > 0)
      and l.agora >= l.dia + l.aviso_resumo and l.agora < l.dia + l.aviso_resumo + interval '15 minutes'
  ),
  eventos as (
    select * from refeicoes union all select * from treinos union all select * from suplementos
    union all select * from proprios union all select * from resumos
  ),
  devidos as (
    select e.id || ':' || l.dia as chave, l.user_id, e.titulo, e.corpo, e.destino
    from eventos e join local l on l.pessoa_id = e.pessoa_id
    where l.agora >= e.quando and l.agora < e.quando + interval '15 minutes'
    union all
    select e.id || ':' || l.dia || ':2', l.user_id, 'Ainda dá tempo: ' || e.titulo, e.corpo, e.destino
    from eventos e join local l on l.pessoa_id = e.pessoa_id
    where e.insiste and l.insistir is not null
      and l.agora >= e.quando + make_interval(mins => l.insistir::int) and l.agora < e.quando + make_interval(mins => l.insistir::int + 15)
  ),
  reservados as (
    insert into public.aviso_enviado (chave, enviado_em) select d.chave, p_agora from devidos d
    on conflict do nothing
    returning aviso_enviado.chave
  )
  select d.chave, d.user_id, d.titulo, d.corpo, d.destino from devidos d join reservados r on r.chave = d.chave;

  delete from public.aviso_enviado where enviado_em < p_agora - interval '3 days';
end $$;

-- ---------------------------------------------------------------------------
-- Mudança de família: os exercícios próprios vão junto, como já acontece com os alimentos
-- ---------------------------------------------------------------------------

create or replace function public._levar_exercicios()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_novo uuid;
begin
  for e in
    select ex.* from public.exercicio ex
    where ex.familia_id = old.familia_id and ex.id in (
      select te.exercicio_id from public.treino_exercicio te join public.treino_plano t on t.id = te.treino_plano_id where t.pessoa_id = new.id
      union
      select ts.exercicio_id from public.treino_serie ts join public.treino_sessao s on s.id = ts.sessao_id where s.pessoa_id = new.id)
  loop
    insert into public.exercicio (familia_id, nome, grupo, secundarios, equipamento, medida, incremento_kg, dica, ativo)
      values (new.familia_id, e.nome, e.grupo, e.secundarios, e.equipamento, e.medida, e.incremento_kg, e.dica, e.ativo)
      returning id into v_novo;
    update public.treino_exercicio te set exercicio_id = v_novo
      from public.treino_plano t where t.id = te.treino_plano_id and t.pessoa_id = new.id and te.exercicio_id = e.id;
    update public.treino_serie ts set exercicio_id = v_novo
      from public.treino_sessao s where s.id = ts.sessao_id and s.pessoa_id = new.id and ts.exercicio_id = e.id;
  end loop;
  return null;
end $$;
create trigger pessoa_leva_exercicios after update of familia_id on public.pessoa
  for each row when (old.familia_id is distinct from new.familia_id) execute function public._levar_exercicios();

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------

revoke execute on function
  public.salvar_ficha(uuid, uuid, jsonb, jsonb), public.salvar_sessao(uuid, uuid, jsonb, jsonb),
  public.ultimas_series(uuid, uuid[]), public.evolucao_exercicio(uuid, uuid), public.series_por_grupo(uuid, date, date),
  public.avisos_da_familia(), public.resumo_periodo(uuid, date, date)
  from public, anon;
grant execute on function
  public.salvar_ficha(uuid, uuid, jsonb, jsonb), public.salvar_sessao(uuid, uuid, jsonb, jsonb),
  public.ultimas_series(uuid, uuid[]), public.evolucao_exercicio(uuid, uuid), public.series_por_grupo(uuid, date, date),
  public.avisos_da_familia(), public.resumo_periodo(uuid, date, date)
  to authenticated, service_role;
revoke execute on function public.avisos_devidos(timestamptz), public._mil(numeric), public._levar_exercicios() from public, anon, authenticated;
grant execute on function public.avisos_devidos(timestamptz) to service_role;
