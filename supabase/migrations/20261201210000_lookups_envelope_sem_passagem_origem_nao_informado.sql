-- Pedido do Kaic (2026-12-01): envelope "Sem passagem" e origem "Não informado".
-- Só dados (public.lookups); o form de documentos passou a ler as opções do banco.
insert into public.lookups (domain, code, name, sort_order, is_active)
values
  ('estados_envelope', 'SEM PASSAGEM', 'Sem passagem', 25, true),
  ('origens_veiculo', 'NÃO INFORMADO', 'Não informado', 30, true)
on conflict (domain, code) do update
  set name = excluded.name,
      sort_order = excluded.sort_order,
      is_active = true,
      updated_at = now();
