-- Garantia de fabrica e revisao (aprovado campo a campo pelo Kaic em 2026-12-02).
-- CARROS: dois sim/nao (vazio = nao informado). REVISOES: 1 linha por veiculo, a "Tabela de
-- Garantias" do Playground. A SITUACAO (ATRASADA / FAZER ATIVACAO / EM DIA) e calculada no app.

alter table public.carros
  add column if not exists garantia_fabrica boolean,
  add column if not exists revisado boolean;
comment on column public.carros.garantia_fabrica is 'Tem garantia de fabrica? Vazio = nao informado.';
comment on column public.carros.revisado is 'Foi revisado? Vazio = nao informado.';

create table if not exists public.revisoes (
  carro_id uuid primary key references public.carros(id) on update cascade on delete cascade,
  garantia_tipo text,
  garantia_situacao text,
  garantia_ativada_em date,
  garantia_ativada_km integer,
  ultima_revisao_em date,
  ultima_revisao_km integer,
  proxima_revisao_em date,
  proxima_revisao_km integer,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint revisoes_garantia_tipo_check check (garantia_tipo is null or garantia_tipo in ('CORREIA', 'FABRICA')),
  constraint revisoes_garantia_situacao_check check (garantia_situacao is null or garantia_situacao in ('ATIVA', 'NAO_ATIVA', 'SEM_INFORMACAO')),
  constraint revisoes_km_check check (
    coalesce(garantia_ativada_km, 0) >= 0 and coalesce(ultima_revisao_km, 0) >= 0 and coalesce(proxima_revisao_km, 0) >= 0
  )
);

alter table public.revisoes enable row level security;
comment on table public.revisoes is
  'Garantia e revisao do veiculo (1 por veiculo): garantia de CORREIA ou de FABRICA, ultima revisao e previsao (data e/ou km).';

create trigger trg_revisoes_timestamps before insert or update on public.revisoes
  for each row execute function public.fn_set_timestamps();
create trigger trg_00_auditoria after insert or update or delete on public.revisoes
  for each row execute function public.fn_auditoria_registrar('carro_id', '', '');
create trigger trg_backup_row_webhook after insert or delete or update on public.revisoes
  for each row execute function public.backup_row_webhook();

-- Finalizacao (90 dias apos a venda): a revisao vai para o snapshot e sai junto com o carro.
CREATE OR REPLACE FUNCTION public.fn_finalizar_veiculo(p_carro_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_carro public.carros%rowtype;
  v_doc public.documentos%rowtype;
  v_rem public.remetentes%rowtype;
  v_venda public.vendas%rowtype;
  v_nf_ent public.notas_fiscais%rowtype;
  v_nf_sai public.notas_fiscais%rowtype;
  v_modelo text;
  v_vendedor text;
  v_pasta uuid;
  v_trocas uuid[];
  v_origem_troca uuid;
  v_snapshot jsonb;
begin
  select * into v_carro from public.carros where id = p_carro_id for update;
  if not found then return null; end if;
  if v_carro.estado_venda is distinct from 'VENDIDO' or v_carro.data_venda is null then
    raise exception 'Veiculo % nao esta VENDIDO com data de venda.', v_carro.placa;
  end if;

  select m.modelo::text into v_modelo from public.modelos m where m.id = v_carro.modelo_id;
  select * into v_doc from public.documentos where carro_id = p_carro_id;
  if v_doc.remetente_id is not null then
    select * into v_rem from public.remetentes where id = v_doc.remetente_id;
  end if;
  select * into v_venda from public.vendas
   where carro_id = p_carro_id and estado_venda = 'concluida'
   order by data_venda desc nulls last, created_at desc
   limit 1;
  if v_venda.id is not null then
    select u.nome into v_vendedor from public.usuarios_acesso u where u.auth_user_id = v_venda.vendedor_auth_user_id limit 1;
  end if;
  select * into v_nf_ent from public.notas_fiscais where carro_id = p_carro_id and tipo = 'ENTRADA' order by created_at desc limit 1;
  select * into v_nf_sai from public.notas_fiscais where carro_id = p_carro_id and tipo = 'SAIDA' order by created_at desc limit 1;
  select folder_id into v_pasta from public.arquivo_automacao_folders
   where automation_key = 'vehicle_documents' and carro_id = p_carro_id and archived_at is null
   limit 1;

  select coalesce(array_agg(distinct e.carro_troca_id) filter (where e.carro_troca_id is not null), '{}')
    into v_trocas
    from public.venda_entradas e join public.vendas v on v.id = e.venda_id
   where v.carro_id = p_carro_id;
  v_origem_troca := coalesce(v_doc.origem_finalizado_id, (select v.carro_id from public.vendas v where v.id = v_doc.origem_venda_id));

  v_snapshot := jsonb_build_object(
    'carro', to_jsonb(v_carro),
    'modelo', v_modelo,
    'documentos', case when v_doc.carro_id is null then null else to_jsonb(v_doc) end,
    'fornecedor', case when v_rem.id is null then null else to_jsonb(v_rem) end,
    'vendas', (select coalesce(jsonb_agg(to_jsonb(v) order by v.created_at), '[]'::jsonb) from public.vendas v where v.carro_id = p_carro_id),
    'entradas', (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at), '[]'::jsonb)
                   from public.venda_entradas e join public.vendas v on v.id = e.venda_id where v.carro_id = p_carro_id),
    'notas_fiscais', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at), '[]'::jsonb) from public.notas_fiscais n where n.carro_id = p_carro_id),
    'pericias', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at), '[]'::jsonb) from public.pericias p where p.carro_id = p_carro_id),
    'revisao', (select to_jsonb(rv) from public.revisoes rv where rv.carro_id = p_carro_id),
    'anuncios', (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at), '[]'::jsonb) from public.anuncios a where a.carro_id = p_carro_id),
    'observacoes', (select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at), '[]'::jsonb) from public.observacoes o where o.carro_id = p_carro_id),
    'controle_envelopes', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb) from public.controle_envelopes c where c.carro_id = p_carro_id)
  );

  insert into public.finalizados as f (
    id, placa, modelo, ano_fab, ano_mod, hodometro, cor, chassi, renavam, ano_ipva_pago, crv,
    data_entrada, data_venda, data_entrega, vendedor, valor_venda, valor_entrada, valor_seguro, seguradora,
    valor_financiamento, banco_financiamento, forma_pagamento,
    comprador_nome, comprador_documento, comprador_telefone, comprador_email, comprador_endereco,
    origem, valor_compra, fornecedor_nome, fornecedor_documento, fornecedor_contato,
    nota_entrada_numero, nota_entrada_chave, nota_saida_numero, nota_saida_chave,
    origem_troca_carro_id, carros_troca_ids, documentos_pasta_id, documentos_expiram_em, snapshot, finalizado_em
  ) values (
    v_carro.id, v_carro.placa, coalesce(v_modelo, '-'), v_carro.ano_fab, v_carro.ano_mod, v_carro.hodometro, v_carro.cor,
    v_carro.chassi, v_carro.renavam, v_carro.ano_ipva_pago, v_carro.crv,
    v_carro.data_entrada, v_carro.data_venda, v_venda.data_entrega, v_vendedor, v_venda.valor_total, v_venda.valor_entrada,
    v_venda.seguro_valor, v_venda.seguro_seguradora, v_venda.financ_valor, v_venda.financ_banco, v_venda.forma_pagamento,
    v_venda.comprador_nome, v_venda.comprador_documento, v_venda.comprador_telefone, v_venda.comprador_email,
    nullif(concat_ws(' - ', v_venda.comprador_endereco, v_venda.comprador_cidade_estado, v_venda.comprador_cep), ''),
    v_doc.origem, v_doc.valor_compra, v_rem.nome, v_rem.cpf_cnpj, v_rem.contato,
    v_nf_ent.numero, v_nf_ent.chave_acesso, v_nf_sai.numero, v_nf_sai.chave_acesso,
    v_origem_troca, v_trocas, v_pasta, (v_carro.data_venda + interval '5 years')::date, v_snapshot, now()
  )
  on conflict (id) do update set
    placa = excluded.placa, modelo = excluded.modelo, ano_fab = excluded.ano_fab, ano_mod = excluded.ano_mod,
    hodometro = excluded.hodometro, cor = excluded.cor, chassi = excluded.chassi, renavam = excluded.renavam,
    ano_ipva_pago = excluded.ano_ipva_pago, crv = excluded.crv, data_entrada = excluded.data_entrada,
    data_venda = excluded.data_venda, data_entrega = excluded.data_entrega, vendedor = excluded.vendedor,
    valor_venda = excluded.valor_venda, valor_entrada = excluded.valor_entrada, valor_seguro = excluded.valor_seguro,
    seguradora = excluded.seguradora, valor_financiamento = excluded.valor_financiamento,
    banco_financiamento = excluded.banco_financiamento, forma_pagamento = excluded.forma_pagamento,
    comprador_nome = excluded.comprador_nome, comprador_documento = excluded.comprador_documento,
    comprador_telefone = excluded.comprador_telefone, comprador_email = excluded.comprador_email,
    comprador_endereco = excluded.comprador_endereco, origem = excluded.origem, valor_compra = excluded.valor_compra,
    fornecedor_nome = excluded.fornecedor_nome, fornecedor_documento = excluded.fornecedor_documento,
    fornecedor_contato = excluded.fornecedor_contato, nota_entrada_numero = excluded.nota_entrada_numero,
    nota_entrada_chave = excluded.nota_entrada_chave, nota_saida_numero = excluded.nota_saida_numero,
    nota_saida_chave = excluded.nota_saida_chave, origem_troca_carro_id = excluded.origem_troca_carro_id,
    carros_troca_ids = excluded.carros_troca_ids, documentos_pasta_id = excluded.documentos_pasta_id,
    documentos_expiram_em = excluded.documentos_expiram_em, snapshot = excluded.snapshot, finalizado_em = now();

  -- Ponteiros que apontavam para este veiculo passam para o snapshot (mesmo id).
  update public.documentos
     set origem_finalizado_id = p_carro_id, origem_venda_id = null
   where origem_venda_id in (select v.id from public.vendas v where v.carro_id = p_carro_id);
  update public.venda_entradas
     set carro_troca_finalizado_id = p_carro_id, carro_troca_id = null
   where carro_troca_id = p_carro_id;

  -- Pasta de documentos fica arquivada (5 anos); fotos ja sairam do storage.
  update public.arquivo_automacao_folders
     set archived_at = now(), carro_id = null
   where automation_key = 'vehicle_documents' and carro_id = p_carro_id;
  delete from public.arquivo_automacao_folders where automation_key = 'vehicle_photos' and carro_id = p_carro_id;

  -- Dados do veiculo (vendas primeiro: carros.id e restrict em vendas).
  delete from public.vendas where carro_id = p_carro_id;
  delete from public.carros where id = p_carro_id;

  return jsonb_build_object('finalizado_id', p_carro_id, 'placa', v_carro.placa::text, 'documentos_pasta_id', v_pasta);
end;
$function$;

revoke execute on function public.fn_finalizar_veiculo(uuid) from public, anon, authenticated;

-- Carga da planilha (20 veiculos).
insert into public.revisoes (carro_id, garantia_tipo, garantia_situacao, garantia_ativada_em, garantia_ativada_km,
  ultima_revisao_em, ultima_revisao_km, proxima_revisao_em, proxima_revisao_km, observacao)
select c.id, v.tipo, v.situacao, v.ativada_em::date, v.ativada_km::integer, v.ultima_em::date, v.ultima_km::integer,
  v.proxima_em::date, v.proxima_km::integer, v.obs
from (values
  ('UFZ1H05', 'CORREIA', 'ATIVA', null, null, '2026-04-22', 10118, '2027-04-22', 20000, null),
  ('SRX1C27', 'CORREIA', 'ATIVA', null, null, '2025-09-02', 7069, '2026-09-02', 17000, null),
  ('GFR4J47', 'CORREIA', 'ATIVA', null, null, '2025-09-01', 35379, '2026-09-01', 45000, null),
  ('GDB9I43', 'FABRICA', 'ATIVA', '2026-09-11', 67439, null, null, '2027-09-11', 77000, null),
  ('SHM1J05', 'FABRICA', 'ATIVA', '2026-09-15', 77416, null, null, '2027-09-15', 87000, null),
  ('RUT5H87', 'CORREIA', 'ATIVA', '2026-09-11', 70606, null, null, '2027-09-11', 80000, null),
  ('RVR6F71', 'FABRICA', 'ATIVA', null, null, '2026-05-18', 61357, '2027-05-18', 71000, 'Na planilha: última passagem'),
  ('QMZ9C45', 'CORREIA', 'NAO_ATIVA', null, null, '2025-04-09', 40407, null, null, null),
  ('SHC2D55', 'FABRICA', 'NAO_ATIVA', null, null, '2026-09-16', 42840, null, null, 'Se o manual não tiver carimbado todas as revisões dá para fazer a ativação (no site não tem a informação da revisão de 10 e 20 mil)'),
  ('RUY7C80', 'FABRICA', 'ATIVA', '2026-10-07', 71295, null, null, '2027-10-07', 81000, null),
  ('RVS2A30', null, 'SEM_INFORMACAO', null, null, null, null, null, null, 'Na planilha: sem informação na fábrica'),
  ('SCN2C26', null, 'SEM_INFORMACAO', null, null, null, null, null, null, 'Na planilha: sem informação na fábrica'),
  ('SSB5E29', 'CORREIA', 'ATIVA', null, null, '2025-09-22', 7136, null, null, 'Na planilha: ATRASADA, sem previsão'),
  ('SIO2C74', null, 'SEM_INFORMACAO', null, null, null, null, null, null, 'Na planilha: sem informação na fábrica'),
  ('FTD3H91', 'CORREIA', 'ATIVA', null, null, '2026-04-22', 10118, '2027-04-22', 20000, 'Na planilha: CORREIA OK'),
  ('TMP9C32', 'CORREIA', 'ATIVA', null, null, null, null, null, 10000, 'Na planilha: CORREIA OK; previsão janeiro de 2027'),
  ('TNZ4E00', null, null, null, null, null, null, '2027-02-27', 10000, null),
  ('TXC6D18', 'CORREIA', 'ATIVA', null, null, null, null, '2026-08-29', null, null),
  ('SXP0C32', 'CORREIA', 'ATIVA', null, null, '2025-09-29', 9475, '2026-09-29', 20000, null),
  ('TTT0F29', 'CORREIA', 'ATIVA', null, null, '2026-09-15', 20187, '2027-09-15', 30000, 'Na planilha: correia feita na última revisão')
) as v(placa, tipo, situacao, ativada_em, ativada_km, ultima_em, ultima_km, proxima_em, proxima_km, obs)
join public.carros c on c.placa = v.placa
on conflict (carro_id) do nothing;
