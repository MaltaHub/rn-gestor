# 2026-12-02 — Relatórios REPETIDOS/DOCUMENTOS e layout compacto de impressão

## Pedido
Kaic (2026-12-01): gerente ver quem tirou foto; REPETIDOS e DOCUMENTOS (planilhas dele no Playground) dinâmicos e por API,
imprimíveis também pelo gerente; layout do Playground possível na impressão do grid, **sem trocar o padrão**.
Regra do REPETIDOS: disponíveis, agrupados pela 1ª palavra do modelo, todo grupo com 2+ carros; ordem modelo, ano, km, preço.

## O que mudou
- `lib/domain/relatorios/`: `repetidos.ts`, `documentos.ts` (puros), `compacto.ts` (folhas calculadas + HTML), `service.ts`.
- `GET /api/v1/relatorios/{repetidos,documentos}` — SECRETARIO+ (allow-list de ids).
- Grid: "Relatórios prontos" e "Layout: Padrão | Compacto" no diálogo de impressão (`buildCompactPrintReport`); o layout
  entra no template salvo (templates antigos = padrão). `preparePrintSections` serve aos dois layouts.
- Aba Gerente: repetidos, fotos da vitrine (`carros.tirou_fotos`, com/sem) e botões de impressão.

## Decisões
- "Disponível" = vitrine (em estoque, VENDA, DISPONÍVEL/NOVO); repasse fica fora.
- DOCUMENTOS usa o filtro da planilha: envelope AUSENTE, ABERTO ou PRONTO.
- Folhas calculadas (linha de 20px): colunas CSS deixavam folha em branco na impressão.
- A janela abre no clique (`openPendingPrintWindow`): depois de um `await` o navegador bloqueia o pop-up.
- As planilhas do Playground não são lidas nem alteradas; a regra foi reescrita no servidor.

## Verificação
Unitários do domínio; e2e do layout compacto, do relatório pronto e da aba Gerente (API mockada); PDFs conferidos com dados
reais; API: VENDEDOR 403, SECRETARIO/GERENTE 200, id inexistente 404.

## Rollback
Reverter o commit; não há migration.
