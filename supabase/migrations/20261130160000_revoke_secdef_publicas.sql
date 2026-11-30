-- SEGURANCA (curadoria 2026-11-30, aprovado pelo Kaic): funcoes SECURITY DEFINER do
-- schema public sao chamaveis pelo REST (/rest/v1/rpc/...) com a chave anon, que e
-- publica. grid_column_facets aceitava qualquer tabela/coluna e ignorava o RLS
-- (listava CPF, e-mail, telefone...); dispatch_backup_payload disparava POST ao
-- Apps Script. O app so as usa pelo servidor (service_role), que continua com acesso.
-- Rollback: grant execute on function ... to anon, authenticated;

revoke execute on function public.grid_column_facets(text, text, integer) from public, anon, authenticated;
revoke execute on function public.dispatch_backup_payload(jsonb) from public, anon, authenticated;
revoke execute on function public.backup_row_webhook() from public, anon, authenticated;
revoke execute on function public.fn_venda_entradas_ponto_de_entrada() from public, anon, authenticated;

grant execute on function public.grid_column_facets(text, text, integer) to service_role;
grant execute on function public.dispatch_backup_payload(jsonb) to service_role;
