-- "Sem passagem" só muda à mão (Kaic, 2026-12-02): nem a venda (que põe FECHANDO)
-- nem o nome de um arquivo classificado alteram o envelope. Os demais seguem iguais.
-- `create or replace` preserva os grants (só service_role executa); o revoke fica por segurança.

CREATE OR REPLACE FUNCTION public.fn_carros_sold_set_envelope_fechando()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.estado_venda = 'VENDIDO'
     and (tg_op = 'INSERT' or old.estado_venda is distinct from new.estado_venda) then
    insert into public.documentos as d (carro_id, envelope)
    values (new.id, 'FECHANDO')
    on conflict (carro_id) do update set envelope = 'FECHANDO', updated_at = now()
    where d.envelope is distinct from 'SEM PASSAGEM';
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_documentos_reparse_carro(p_carro_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_placa text;
  v_root_folder uuid;
  v_paused boolean;
  v_file record;
  v_tokens jsonb;
  v_rank int := 0;
  v_file_rank int;
  v_crlv text;
  v_envelope text;
  v_rank_atual int;
begin
  select c.placa::text into v_placa from public.carros c where c.id = p_carro_id;
  if v_placa is null then return; end if;

  select folder_id, automation_paused into v_root_folder, v_paused
    from public.arquivo_automacao_folders
   where automation_key = 'vehicle_documents' and carro_id = p_carro_id and archived_at is null
   limit 1;
  if v_root_folder is null then return; end if;
  if coalesce(v_paused, false) then return; end if;

  for v_file in
    with recursive subtree(folder_id) as (
      select v_root_folder
      union all
      select f.id from public.arquivos_pastas f join subtree s on f.parent_folder_id = s.folder_id
    )
    select a.id, a.nome_arquivo
      from public.arquivos_arquivos a join subtree s on s.folder_id = a.pasta_id
     order by a.created_at asc, a.id asc
  loop
    v_tokens := public.fn_documentos_parse_token(v_file.nome_arquivo, v_placa);

    -- Mais forte vence: PROCURACAO (2) > BRANCO (1). CRLV VIRADO classificado
    -- NAO vira sozinho (Kaic, 2026-11-07): o titular vem do OCR ou a mao.
    if v_tokens ? 'crlv' and v_tokens->>'crlv' <> 'VIRADO' then
      v_file_rank := case v_tokens->>'crlv' when 'VIRADO' then 3 when 'PROCURACAO' then 2 else 1 end;
      if v_file_rank > v_rank then
        v_rank := v_file_rank;
        v_crlv := v_tokens->>'crlv';
      end if;
    end if;
    if v_tokens ? 'envelope' then v_envelope := v_tokens->>'envelope'; end if;

    if v_tokens ? 'nota' then
      insert into public.notas_fiscais (carro_id, tipo, arquivo_id)
      values (p_carro_id, v_tokens->>'nota', v_file.id)
      on conflict (arquivo_id) do nothing;
    end if;
    if v_tokens ? 'pericia' then
      insert into public.pericias (carro_id, arquivo_id)
      values (p_carro_id, v_file.id)
      on conflict (arquivo_id) do nothing;
    end if;
  end loop;

  -- "Sem passagem" só muda à mão (Kaic, 2026-12-02): nome de arquivo não altera.
  if exists (select 1 from public.documentos d where d.carro_id = p_carro_id and d.envelope = 'SEM PASSAGEM') then
    v_envelope := null;
  end if;

  if v_crlv is null and v_envelope is null then return; end if;

  select case d.estado_transferencia when 'VIRADO' then 3 when 'PROCURACAO' then 2 when 'BRANCO' then 1 else 0 end
    into v_rank_atual
    from public.documentos d where d.carro_id = p_carro_id;

  insert into public.documentos as d (carro_id, estado_transferencia, envelope)
  values (p_carro_id, coalesce(v_crlv, 'AGUARDANDO'), v_envelope)
  on conflict (carro_id) do update set
    -- Arquivo nunca rebaixa a situacao (so sobe).
    estado_transferencia = case when v_crlv is not null and v_rank > coalesce(v_rank_atual, 0) then v_crlv else d.estado_transferencia end,
    envelope = coalesce(v_envelope, d.envelope),
    updated_at = now()
  where (v_crlv is not null and v_rank > coalesce(v_rank_atual, 0))
     or (v_envelope is not null and d.envelope is distinct from v_envelope);
end;
$function$;

revoke execute on function public.fn_carros_sold_set_envelope_fechando() from public, anon, authenticated;
revoke execute on function public.fn_documentos_reparse_carro(uuid) from public, anon, authenticated;
