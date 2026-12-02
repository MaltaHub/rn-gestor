-- Painel do administrador (campos aprovados pelo Kaic em 2026-12-02).
-- 1) assistente_revisoes: pedido do assistente retido até o ADMINISTRADOR decidir, ou tentativa de
--    manipular a IA (já nasce RECUSADA, sem proposta: não há o que aprovar).
-- 2) ia_consumo: uma linha por chamada à IA (tokens e custo).
-- 3) metricas_api: agregado por hora e rota (velocidade e erros); 30 dias.
-- 4) fn_painel_metricas: leitura única do painel (API, erros, IA, banco, rotinas).
-- Só o servidor (service_role) lê/grava: RLS ligado sem políticas, como as demais.

create table public.assistente_revisoes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  usuario_id uuid references public.usuarios_acesso(id) on delete set null,
  texto text not null check (char_length(texto) <= 300),
  motivos text[] not null check (cardinality(motivos) > 0),
  proposta jsonb,
  situacao text not null default 'PENDENTE' check (situacao in ('PENDENTE', 'APROVADA', 'RECUSADA', 'EXPIRADA')),
  decidido_por uuid references public.usuarios_acesso(id) on delete set null,
  decidido_em timestamptz
);

comment on table public.assistente_revisoes is 'Pedidos do assistente retidos para o ADMINISTRADOR e tentativas de manipular a IA.';
comment on column public.assistente_revisoes.proposta is 'Proposta "de -> para" montada pelo servidor, com a ação a executar se aprovada; vazia em tentativa de manipulação.';
comment on column public.assistente_revisoes.situacao is 'PENDENTE vale 24 h; depois vira EXPIRADA sem gravar nada.';

create index assistente_revisoes_situacao_idx on public.assistente_revisoes (situacao, criado_em desc);
create index assistente_revisoes_usuario_idx on public.assistente_revisoes (usuario_id);
create index assistente_revisoes_decidido_por_idx on public.assistente_revisoes (decidido_por);

create table public.ia_consumo (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  origem text not null check (origem in ('assistente', 'whatsapp')),
  usuario_id uuid references public.usuarios_acesso(id) on delete set null,
  modelo text not null,
  tokens_entrada integer not null default 0,
  tokens_saida integer not null default 0,
  custo_usd numeric(12, 6) not null default 0,
  duracao_ms integer not null default 0,
  ok boolean not null default true
);

comment on table public.ia_consumo is 'Uma linha por chamada à API da IA: tokens, custo estimado pela tabela de preços e duração.';

create index ia_consumo_criado_em_idx on public.ia_consumo (criado_em desc);
create index ia_consumo_usuario_idx on public.ia_consumo (usuario_id);

create table public.metricas_api (
  hora timestamptz not null,
  rota text not null check (char_length(rota) <= 120),
  metodo text not null,
  chamadas integer not null default 0,
  erros integer not null default 0,
  soma_ms bigint not null default 0,
  max_ms integer not null default 0,
  lentas integer not null default 0,
  primary key (hora, rota, metodo)
);

comment on table public.metricas_api is 'Velocidade e erros (5xx) das APIs por hora e rota. Retenção de 30 dias.';
comment on column public.metricas_api.lentas is 'Chamadas com mais de 1 segundo.';

alter table public.assistente_revisoes enable row level security;
alter table public.ia_consumo enable row level security;
alter table public.metricas_api enable row level security;

create or replace function public.fn_metricas_api_registrar(p_rota text, p_metodo text, p_ms integer, p_erro boolean)
returns void
language sql
set search_path to ''
as $function$
  insert into public.metricas_api as m (hora, rota, metodo, chamadas, erros, soma_ms, max_ms, lentas)
  values (
    date_trunc('hour', now()), p_rota, p_metodo, 1,
    case when p_erro then 1 else 0 end, p_ms, p_ms,
    case when p_ms > 1000 then 1 else 0 end
  )
  on conflict (hora, rota, metodo) do update set
    chamadas = m.chamadas + 1,
    erros = m.erros + excluded.erros,
    soma_ms = m.soma_ms + excluded.soma_ms,
    max_ms = greatest(m.max_ms, excluded.max_ms),
    lentas = m.lentas + excluded.lentas;
$function$;

revoke all on function public.fn_metricas_api_registrar(text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.fn_metricas_api_registrar(text, text, integer, boolean) to service_role;

-- SECURITY DEFINER porque pg_stat_*, cron e net não são do service_role. Das consultas lentas sai só
-- "operação + tabela": o texto da consulta nunca vai para a tela.
create or replace function public.fn_painel_metricas()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_api jsonb;
  v_horas jsonb;
  v_rotas jsonb;
  v_erros jsonb;
  v_ia jsonb;
  v_banco jsonb;
  v_lentas jsonb;
  v_tabelas jsonb;
  v_rotinas jsonb;
begin
  select jsonb_build_object(
    'chamadas', coalesce(sum(chamadas), 0),
    'erros', coalesce(sum(erros), 0),
    'lentas', coalesce(sum(lentas), 0),
    'media_ms', round(sum(soma_ms)::numeric / nullif(sum(chamadas), 0)),
    'max_ms', max(max_ms)
  ) into v_api from public.metricas_api where hora > now() - interval '24 hours';

  select coalesce(jsonb_agg(to_jsonb(x) order by x.hora), '[]'::jsonb) into v_horas from (
    select h.hora, coalesce(sum(m.chamadas), 0) as chamadas, coalesce(sum(m.erros), 0) as erros,
           round(sum(m.soma_ms)::numeric / nullif(sum(m.chamadas), 0)) as media_ms
    from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') as h(hora)
    left join public.metricas_api as m on m.hora = h.hora
    group by h.hora
  ) as x;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rotas from (
    select rota, metodo, sum(chamadas) as chamadas, sum(erros) as erros,
           round(sum(soma_ms)::numeric / nullif(sum(chamadas), 0)) as media_ms, max(max_ms) as max_ms
    from public.metricas_api where hora > now() - interval '24 hours'
    group by rota, metodo
    order by sum(soma_ms)::numeric / nullif(sum(chamadas), 0) desc nulls last
    limit 8
  ) as x;

  select jsonb_build_object(
    'api_24h', coalesce((select sum(erros) from public.metricas_api where hora > now() - interval '24 hours'), 0),
    'api_7d', coalesce((select sum(erros) from public.metricas_api where hora > now() - interval '7 days'), 0),
    'tela_24h', (select count(*) from public.client_errors where created_at > now() - interval '24 hours'),
    'tela_7d', (select count(*) from public.client_errors where created_at > now() - interval '7 days'),
    'ia_24h', (select count(*) from public.ia_consumo where not ok and criado_em > now() - interval '24 hours'),
    'ia_7d', (select count(*) from public.ia_consumo where not ok and criado_em > now() - interval '7 days'),
    'rotinas_24h', (select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '24 hours'),
    'rotinas_7d', (select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '7 days')
  ) into v_erros;

  select jsonb_build_object(
    'total_usd', coalesce(sum(custo_usd), 0),
    'mes_usd', coalesce(sum(custo_usd) filter (where criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'), 0),
    'dia_usd', coalesce(sum(custo_usd) filter (where criado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'), 0),
    'chamadas', count(*),
    'falhas', count(*) filter (where not ok),
    'tokens_entrada', coalesce(sum(tokens_entrada), 0),
    'tokens_saida', coalesce(sum(tokens_saida), 0),
    'media_ms', round(avg(duracao_ms) filter (where ok)),
    'assistente', count(*) filter (where origem = 'assistente'),
    'whatsapp', count(*) filter (where origem = 'whatsapp')
  ) into v_ia from public.ia_consumo;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_lentas from (
    select operacao, tabela, sum(calls) as chamadas, round((sum(total_exec_time) / sum(calls))::numeric) as media_ms
    from (
      select s.calls, s.total_exec_time,
             upper(m.partes[1]) as operacao, m.partes[2] as tabela
      from extensions.pg_stat_statements as s
      join pg_catalog.pg_database as d on d.oid = s.dbid and d.datname = current_database()
      cross join lateral (
        select regexp_match(s.query, '(SELECT|UPDATE|INSERT|DELETE)\M.*?"public"\."([a-z0-9_]+)"', 'i') as partes
      ) as m
      where s.query like '%pgrst_source%' and m.partes is not null
    ) as c
    group by operacao, tabela
    having sum(calls) >= 20
    order by sum(total_exec_time) / sum(calls) desc
    limit 6
  ) as x;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_tabelas from (
    select t.relname as tabela, round(pg_total_relation_size(t.relid) / 1048576.0, 1) as mb, t.n_live_tup as linhas
    from pg_catalog.pg_stat_user_tables as t
    where t.schemaname in ('public', 'internal')
    order by pg_total_relation_size(t.relid) desc
    limit 6
  ) as x;

  select jsonb_build_object(
    'tamanho_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'cache_pct', (select round(100.0 * blks_hit / nullif(blks_hit + blks_read, 0), 2) from pg_catalog.pg_stat_database where datname = current_database()),
    'conexoes', (select count(*) from pg_catalog.pg_stat_activity where datname = current_database()),
    'conexoes_max', current_setting('max_connections')::integer,
    'desde', (select stats_reset from extensions.pg_stat_statements_info),
    'lentas', v_lentas,
    'tabelas', v_tabelas
  ) into v_banco;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.nome), '[]'::jsonb) into v_rotinas from (
    select j.jobname as nome, j.active as ativa, u.start_time as ultima, u.status as situacao
    from cron.job as j
    left join lateral (
      select r.start_time, r.status from cron.job_run_details as r where r.jobid = j.jobid order by r.start_time desc limit 1
    ) as u on true
  ) as x;

  return jsonb_build_object(
    'api', v_api, 'horas', v_horas, 'rotas', v_rotas, 'erros', v_erros,
    'ia', v_ia, 'banco', v_banco, 'rotinas', v_rotinas
  );
end;
$function$;

-- SECURITY DEFINER em public vira RPC pública: só o servidor usa.
revoke all on function public.fn_painel_metricas() from public, anon, authenticated;
grant execute on function public.fn_painel_metricas() to service_role;

select cron.schedule(
  'rn-gestor-metricas-retencao',
  '37 5 * * *',
  $cron$delete from public.metricas_api where hora < now() - interval '30 days'$cron$
);
