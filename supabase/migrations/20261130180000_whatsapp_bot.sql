-- Bot de WhatsApp (MVP, aprovado pelo Kaic em 2026-11-30): lista seleta de numeros cadastrada
-- pelo ADMINISTRADOR; cada pedido (CRLV, nota, pericia, fotos, estoque) fica registrado.
--
-- usuarios_acesso.whatsapp_id: numero CONFIRMADO do bot (so digitos, com DDI, ex. 5511999998888).
--   Diferente de `telefone` (contato digitado pela propria pessoa no /perfil).
-- whatsapp_pedidos: registro + limite por hora. Guarda o que foi pedido e o resultado, nunca o
--   conteudo dos documentos. Fora do backup do Sheets e da auditoria (ele ja e o registro).
--   Retencao: 90 dias.
-- Rollback: drop table public.whatsapp_pedidos; alter table public.usuarios_acesso drop column whatsapp_id;
--   select cron.unschedule('rn-gestor-whatsapp-retencao');

alter table public.usuarios_acesso
  add column if not exists whatsapp_id text;

alter table public.usuarios_acesso
  drop constraint if exists usuarios_acesso_whatsapp_id_formato;
alter table public.usuarios_acesso
  add constraint usuarios_acesso_whatsapp_id_formato check (whatsapp_id ~ '^[0-9]{10,15}$');

create unique index if not exists uq_usuarios_acesso_whatsapp_id
  on public.usuarios_acesso (whatsapp_id) where whatsapp_id is not null;

create table if not exists public.whatsapp_pedidos (
  id uuid primary key default gen_random_uuid(),
  mensagem_id text not null unique,
  numero text not null,
  usuario_id uuid references public.usuarios_acesso (id) on delete set null,
  texto text check (char_length(texto) <= 500),
  acao text check (acao in ('crlv', 'nota', 'pericia', 'fotos', 'estoque', 'ajuda')),
  placa text,
  interpretado_por text check (interpretado_por in ('regra', 'llm')),
  status text not null default 'recebido'
    check (status in ('recebido', 'entregue', 'negado', 'nao_entendido', 'nao_encontrado', 'erro', 'limite')),
  detalhe text check (char_length(detalhe) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists ix_whatsapp_pedidos_usuario_recentes
  on public.whatsapp_pedidos (usuario_id, created_at desc);
create index if not exists ix_whatsapp_pedidos_created_at
  on public.whatsapp_pedidos (created_at);

alter table public.whatsapp_pedidos enable row level security;
revoke all on table public.whatsapp_pedidos from anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'rn-gestor-whatsapp-retencao';
select cron.schedule(
  'rn-gestor-whatsapp-retencao',
  '23 6 * * *',
  $$delete from public.whatsapp_pedidos where created_at < now() - interval '90 days'$$
);
