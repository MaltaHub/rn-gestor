-- Notificações (Web Push) do app do vendedor.
-- 1) push_inscricoes: um registro por aparelho que aceitou notificação (campos aprovados pelo Kaic em 2026-12-01).
-- 2) trg_carros_push_vendedor: carro entrou na vitrine ou mudou de preço → pg_net chama
--    POST /api/v1/internal/push (token interno). A rota decide o evento (regra em TS) e envia.
--    Assíncrono (pg_net roda depois do commit) e à prova de falha: nunca barra a gravação do carro.
-- Liga/desliga: internal.app_settings.push_vendedor_ativo.

create table public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios_acesso(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  criado_em timestamptz not null default now(),
  ultimo_envio_em timestamptz
);

comment on table public.push_inscricoes is 'Aparelhos que aceitaram notificações do app do vendedor (Web Push).';
comment on column public.push_inscricoes.endpoint is 'URL do serviço de push do navegador; única por aparelho/navegador.';
comment on column public.push_inscricoes.ultimo_envio_em is 'Último push aceito pelo serviço; aparelho que responde 404/410 é apagado.';

create index push_inscricoes_usuario_idx on public.push_inscricoes (usuario_id);

-- Só o servidor (service_role) lê/grava: RLS ligado sem políticas, como as demais.
alter table public.push_inscricoes enable row level security;

insert into internal.app_settings (key, value) values ('push_vendedor_ativo', 'true') on conflict (key) do nothing;

create or replace function public.fn_carros_push_vendedor()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_token text;
begin
  -- Só interessa carro na vitrine (a rota confere o estado de venda).
  if not (coalesce(new.em_estoque, false) and new.proposito = 'VENDA') then
    return null;
  end if;
  if tg_op = 'UPDATE'
     and old.estado_venda is not distinct from new.estado_venda
     and old.em_estoque is not distinct from new.em_estoque
     and old.proposito is not distinct from new.proposito
     and old.preco_original is not distinct from new.preco_original then
    return null;
  end if;
  if not exists (select 1 from internal.app_settings s where s.key = 'push_vendedor_ativo' and s.value = 'true') then
    return null;
  end if;
  if not exists (select 1 from public.push_inscricoes) then
    return null;
  end if;

  select s.value into v_token from internal.app_settings s where s.key = 'token_cron_finalizacao';
  if v_token is null then
    return null;
  end if;

  begin
    perform net.http_post(
      url := 'https://rn-gestor.vercel.app/api/v1/internal/push',
      body := jsonb_build_object(
        'carro_id', new.id,
        'antes', case when tg_op = 'INSERT' then null else jsonb_build_object(
          'estado_venda', old.estado_venda,
          'em_estoque', old.em_estoque,
          'proposito', old.proposito,
          'preco_original', old.preco_original
        ) end
      ),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', v_token),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Notificação é acessório: falha no disparo não pode desfazer a gravação do carro.
    raise warning 'push do vendedor nao disparado: %', sqlerrm;
  end;
  return null;
end;
$function$;

create trigger trg_carros_push_vendedor
after insert or update of estado_venda, em_estoque, proposito, preco_original on public.carros
for each row execute function public.fn_carros_push_vendedor();

-- SECURITY DEFINER em public vira RPC pública: só o banco (trigger) usa.
revoke all on function public.fn_carros_push_vendedor() from public, anon, authenticated;
