-- Envelopes em PILHA (decisao do Kaic, 2026-11-30): cada linha diz "este item esta
-- com X desde retirado_em" (status com_usuario + usuario) ou "esta no envelope"
-- (status no_envelope). Vale a linha mais recente de cada veiculo + item.
-- Procuracao entra como item, so para veiculo com CRLV em PROCURACAO.
--
-- EXPAND: 'devolvido' continua aceito para o codigo antigo durante o deploy; o
-- CONTRACT (separado) tira 'devolvido' do CHECK e apaga devolvido_em.

alter table public.controle_envelopes drop constraint if exists controle_envelopes_item_check;
alter table public.controle_envelopes
  add constraint controle_envelopes_item_check
  check (item = any (array['envelope'::text, 'chave_reserva'::text, 'procuracao'::text]));

alter table public.controle_envelopes drop constraint if exists controle_envelopes_status_check;
alter table public.controle_envelopes
  add constraint controle_envelopes_status_check
  check (status = any (array['com_usuario'::text, 'no_envelope'::text, 'devolvido'::text]));

-- Na pilha o mesmo item tem varias linhas com_usuario (historico de posse).
drop index if exists public.uq_controle_envelopes_aberto;
create index if not exists ix_controle_envelopes_pilha
  on public.controle_envelopes (carro_id, item, retirado_em desc, created_at desc);

-- Uma retirada devolvida eram DOIS fatos: com o usuario desde retirado_em e no
-- envelope desde devolvido_em. Vira duas linhas da pilha.
insert into public.controle_envelopes (carro_id, item, status, usuario_auth_user_id, observacao, retirado_em)
select carro_id, item, 'no_envelope', null, null, coalesce(devolvido_em, updated_at)
  from public.controle_envelopes
 where status = 'devolvido';

update public.controle_envelopes
   set status = 'com_usuario'
 where status = 'devolvido';

comment on column public.controle_envelopes.status is
  'com_usuario (item com usuario_auth_user_id) | no_envelope. Vale a linha mais recente do veiculo + item.';
comment on column public.controle_envelopes.retirado_em is
  'Desde quando vale esta posse (ordem da pilha).';

-- Estado atual: a linha mais recente de cada veiculo + item.
create or replace view public.controle_envelopes_atual
with (security_invoker = true) as
select distinct on (e.carro_id, e.item)
       e.id, e.carro_id, e.item, e.status, e.usuario_auth_user_id, e.observacao,
       e.retirado_em, e.created_at, e.updated_at
  from public.controle_envelopes e
 order by e.carro_id, e.item, e.retirado_em desc, e.created_at desc;

comment on view public.controle_envelopes_atual is
  'Posse atual de cada item (linha mais recente da pilha controle_envelopes).';

revoke all on public.controle_envelopes_atual from anon, authenticated;

-- Procuracao: so para veiculo com CRLV em PROCURACAO. Quem ja tem procuracao na
-- pilha continua podendo movimenta-la (o CRLV pode ter virado depois).
create or replace function public.fn_controle_envelopes_procuracao()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.item = 'procuracao'
     and not exists (select 1 from public.documentos d
                      where d.carro_id = new.carro_id and d.estado_transferencia = 'PROCURACAO')
     and not exists (select 1 from public.controle_envelopes e
                      where e.carro_id = new.carro_id and e.item = 'procuracao'
                        and e.id is distinct from new.id) then
    raise exception 'REGRA: Procuração só existe no envelope de veículo com o CRLV em PROCURAÇÃO.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_controle_envelopes_procuracao on public.controle_envelopes;
create trigger trg_controle_envelopes_procuracao
  before insert or update of item, carro_id on public.controle_envelopes
  for each row execute function public.fn_controle_envelopes_procuracao();
