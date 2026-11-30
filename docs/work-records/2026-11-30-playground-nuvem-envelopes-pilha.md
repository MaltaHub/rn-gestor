# 2026-11-30 — Playground na nuvem, envelopes em pilha, origem, tirou_fotos e impressões

## Pedido
Lista do Kaic: Playground salvo na nuvem por usuário com as páginas locais identificadas; título
ancorado por fragmento (célula de cima); `tem_fotos` → `tirou_fotos`; regras de origem/fornecedor em
Documentos (avaliar Documentos × Carros); Procuração no controle de envelopes (só com procuração) e
registros em pilha mantendo o botão "No envelope"; Impressões tratando colunas que sumiram, com botão
de restaurar.

Decisões dele: `tirou_fotos` = só renomear (mesmo cálculo); envelopes = pilha (vale o último por item;
Procuração pelo `estado_transferencia`); origem fica em **Documentos**; Playground = marcar a origem em
cada aba; campos de `playground_workbooks` aprovados (sem auditoria e sem backup no Sheets).

## O que mudou
- `20261130120000_carros_tirou_fotos_expand.sql`: `carros.tirou_fotos` + trigger que mantém igual a
  `tem_fotos` enquanto as duas existem. App, grid, Finalizados e o registro do backup usam `tirou_fotos`.
- `20261130130000_documentos_origem_regras.sql`: `fn_documentos_origem_regras` (venda de origem ⇒ TROCA;
  fornecedor sem origem ⇒ COMPRA; fornecedor só na COMPRA; venda de origem ⇒ sempre TROCA; `REGRA:`).
- `20261130140000_controle_envelopes_pilha.sql`: item `procuracao`, status `no_envelope`, sem o índice
  único de retirada aberta, view `controle_envelopes_atual` (security_invoker), trigger da procuração;
  os 3 "devolvidos" viraram duas linhas da pilha. Painel em `components/ui-grid/envelope-dialog.tsx`
  (saiu do `vehicle-shortcuts.tsx`); o nome de quem está com o item vem do servidor.
- `20261130150000_playground_workbooks.sql`: 1 linha por usuário, `revisao` como trava otimista.
  API `/api/v1/playground/workbook` (só usuário com cadastro em `usuarios_acesso`); regras puras em
  `components/playground/domain/cloud-sync.ts`; páginas `localOnly` ficam fora da nuvem até "Enviar".
- Impressões: `print-composer/missing-columns.ts` + `use-print-missing-columns.ts` (aviso, restaurar
  estrangeira, seguir sem a coluna).
- Playground: `titleAnchor` no fragmento; título na célula de cima, sem pisar em outra área (a
  sobreposição vira problema na bolinha).
- `scripts/db/run-supabase-sql.js`: endpoint `/database/query` (o antigo dava 404).

## Verificação
- Cada migration rodou antes numa transação com casos de teste e `rollback` (origem: 6 casos; pilha:
  contagens 24 com usuário / 3 no envelope e as regras da procuração; tirou_fotos: sync nos 2 sentidos).
- `tsc`, lint e `npm run test:unit` (766+ testes) verdes; CI verde nos commits.
- E2E/visual: roda no GitHub Actions; a referência `playground-base` deve mudar pelo indicador da nuvem.

## Riscos e rollback
- Envelopes: o app antigo recusaria retirar os 3 itens convertidos durante o deploy (janela de minutos).
  Voltar = reverter o commit; os dados da pilha continuam válidos no modelo novo.
- Playground: conflito entre abas aparece como aviso com as duas opções; a cópia local segue como reserva.
- Regras de origem podem barrar gravação antiga incoerente — só quando origem/fornecedor/venda mudam.

## Pendente (CONTRACT, migrations separadas depois do deploy confirmado)
- Apagar `carros.tem_fotos` + `trg_carros_tirou_fotos_sync` (+ tirar `tem_fotos` do registro do backup).
- Tirar `devolvido` do CHECK de `controle_envelopes.status` e apagar `devolvido_em`.
- Regerar a referência visual `playground-base` se o E2E acusar.
