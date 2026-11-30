-- EXPAND: carros.tem_fotos passa a se chamar tirou_fotos (pedido do Kaic, 2026-11-30).
-- Mesmo significado: a pasta de fotos do veiculo tem arquivos (o app recalcula).
-- Enquanto o codigo antigo ainda pode estar no ar, as duas colunas andam juntas:
-- quem mudar uma, muda a outra. O CONTRACT (migration separada, depois do deploy)
-- apaga tem_fotos e esta trigger.

alter table public.carros
  add column if not exists tirou_fotos boolean not null default false;

comment on column public.carros.tirou_fotos is
  'A pasta de fotos do veiculo tem arquivos (recalculado pelo app). Substitui tem_fotos.';

update public.carros
   set tirou_fotos = tem_fotos
 where tirou_fotos is distinct from tem_fotos;

create or replace function public.fn_carros_tirou_fotos_sync()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.tirou_fotos := coalesce(new.tirou_fotos, false) or coalesce(new.tem_fotos, false);
    new.tem_fotos := new.tirou_fotos;
  elsif new.tirou_fotos is distinct from old.tirou_fotos then
    new.tem_fotos := new.tirou_fotos;
  elsif new.tem_fotos is distinct from old.tem_fotos then
    new.tirou_fotos := new.tem_fotos;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_carros_tirou_fotos_sync on public.carros;
create trigger trg_carros_tirou_fotos_sync
  before insert or update of tem_fotos, tirou_fotos on public.carros
  for each row execute function public.fn_carros_tirou_fotos_sync();
