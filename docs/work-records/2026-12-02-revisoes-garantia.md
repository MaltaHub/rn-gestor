# 2026-12-02 — Garantia de fábrica e revisão

## Pedido
Kaic: registrar garantia de fábrica e revisado por veículo, e uma tabela de controle como a "Tabela de Garantias" do Playground.
Aprovado campo a campo (1 linha por veículo), mais o tipo da garantia: CORREIA e FÁBRICA são diferentes.

## O que mudou
- Migration `20261202170000_revisoes_garantia.sql`: `carros.garantia_fabrica`, `carros.revisado` (vazio = não informado), tabela
  `revisoes` (RLS, auditoria, backup, cascade com o carro), snapshot da finalização e carga dos 20 veículos da planilha.
- Grid REVISÕES (leitura VENDEDOR, escrita SECRETARIO, exclusão GERENTE); placa e SITUAÇÃO calculadas.
- SITUAÇÃO: FAZER ATIVAÇÃO (não ativa ou sem informação), ATRASADA (data passou ou hodômetro chegou no km), EM DIA, SEM PREVISÃO.

## Riscos e rollback
- **Publicar o Apps Script** (`apps-script/backup/backup-monolith.gs`): até lá as linhas de `revisoes` ficam na fila do backup, e as
  colunas novas de `carros` geram aviso.
- `TNZ4E00`/`TMP9C32`/`SSB5E29`: o que não cabia num campo foi para Observação.
- Rollback: `drop table public.revisoes` e as duas colunas, revertendo o commit antes.
