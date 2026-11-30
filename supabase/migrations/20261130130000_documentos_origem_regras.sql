-- Origem do veiculo (decisao do Kaic, 2026-11-30): fica em documentos, com regras no banco.
--  - Venda de origem (origem_venda_id / origem_finalizado_id) informada => origem TROCA sozinha.
--  - Fornecedor (remetente_id) informado sem origem => origem COMPRA sozinha.
--  - Fornecedor so existe na COMPRA; veiculo com venda de origem e sempre TROCA.
-- Como na trigger do CRLV, as regras so barram quando origem/fornecedor/venda mudam
-- nesta gravacao (editar a observacao de uma linha antiga nao trava).

create or replace function public.fn_documentos_origem_regras()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_origem_mudou boolean;
  v_remetente_mudou boolean;
  v_venda_mudou boolean;
  v_tem_venda boolean;
begin
  if tg_op = 'INSERT' then
    v_origem_mudou := new.origem is not null;
    v_remetente_mudou := new.remetente_id is not null;
    v_venda_mudou := new.origem_venda_id is not null or new.origem_finalizado_id is not null;
  else
    v_origem_mudou := new.origem is distinct from old.origem;
    v_remetente_mudou := new.remetente_id is distinct from old.remetente_id;
    v_venda_mudou := new.origem_venda_id is distinct from old.origem_venda_id
                  or new.origem_finalizado_id is distinct from old.origem_finalizado_id;
  end if;

  if not (v_origem_mudou or v_remetente_mudou or v_venda_mudou) then
    return new;
  end if;

  v_tem_venda := new.origem_venda_id is not null or new.origem_finalizado_id is not null;

  if v_venda_mudou and v_tem_venda and not v_origem_mudou then
    new.origem := 'TROCA';
  elsif v_remetente_mudou and new.remetente_id is not null and new.origem is null and not v_origem_mudou then
    new.origem := 'COMPRA';
  end if;

  if new.remetente_id is not null and new.origem is distinct from 'COMPRA' then
    raise exception 'REGRA: O fornecedor só existe quando a origem é COMPRA. Tire o fornecedor ou mude a origem para COMPRA.'
      using errcode = 'P0001';
  end if;

  if v_tem_venda and new.origem is distinct from 'TROCA' then
    raise exception 'REGRA: Veículo com venda de origem entrou na TROCA. A origem fica TROCA enquanto a venda de origem estiver informada.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_documentos_origem_regras on public.documentos;
create trigger trg_documentos_origem_regras
  before insert or update on public.documentos
  for each row execute function public.fn_documentos_origem_regras();

comment on column public.documentos.remetente_id is
  'Fornecedor (remetentes). So existe com origem COMPRA; informar sem origem faz a origem virar COMPRA.';
comment on column public.documentos.origem_venda_id is
  'Veiculo de TROCA: a venda em que ele entrou (ponto de entrada). Informar faz a origem virar TROCA.';
