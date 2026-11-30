# 2026-11-30 — Bot de WhatsApp (lista seleta) + PDF do estoque no servidor

**Estado:** código no ar; falta conectar o app da Meta (número de teste) e pôr os segredos na Vercel.

## O que faz
Vendedor da lista manda "CRLV ABC1D23", "nota ABC1D23" (ou "nota de saída"), "perícia ABC1D23",
"fotos ABC1D23" ou "estoque [nome do template]" e recebe o arquivo no WhatsApp.

## Segurança (decisões do Kaic)
- **Lista seleta:** só números em `usuarios_acesso.whatsapp_id`, cadastrados pelo ADMINISTRADOR em
  `/admin/usuarios`. Conta aprovada + cargo VENDEDOR ou acima, checados a CADA pedido (banir corta na hora).
  Quem não passa não recebe resposta. VENDEDOR recebe documentos (faz o processo de venda).
- **Webhook** (`/api/v1/whatsapp/webhook`) é público por natureza; autenticação = HMAC
  `X-Hub-Signature-256` do corpo cru com o segredo do app. Só mensagens do nosso `phone_number_id`.
- **LLM** (Claude Haiku, opcional via `ANTHROPIC_API_KEY`): só quando as regras não entendem; devolve
  `{acao, placa, termo}` validado com zod. Não vê dados, não tem ferramentas, não decide acesso.
- **Registro** em `whatsapp_pedidos` (sem conteúdo de documento), idempotente por `mensagem_id`,
  limite de 30 pedidos/hora, retenção 90 dias. Fora do backup do Sheets e da auditoria.
- Documentos saem por URL assinada do Storage (a Meta busca o arquivo); o PDF do estoque sobe pela API de mídia.
- Brasil: wa_id sem o nono dígito casa com o cadastro (`canonizarNumeroWhatsapp`).

## PDF do estoque
Mesma impressão do botão do grid de carros: `buildPrintableHtml` (extraído de `print-job.ts`) roda no
navegador e no servidor; dados pelo `listGridRows` com o cargo de quem pediu; âncora, filtros, rótulos de
FK e colunas estrangeiras pelas mesmas funções puras. Chromium: `@sparticuz/chromium` na Vercel, Chrome
local em dev. Templates: os de `print_templates` (sheet `carros`); "estoque" = o template ESTOQUE.

## Testado
Unitários (regras, número, assinatura, fluxo com dependências falsas, rota, escolha do template); PDF real
gerado localmente dos 2 templates com os dados de produção (só leitura). **Não testado:** Meta de verdade,
Chromium dentro da Vercel.

## Variáveis (Vercel, Sensitive, só Production)
`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
`WHATSAPP_GRAPH_VERSION` (padrão v25.0), `ANTHROPIC_API_KEY` (opcional).

## Riscos / rollback
- Chip clonado de um vendedor da lista = acesso aos documentos: limite/hora, registro e corte no admin.
- Rollback: tirar as variáveis da Vercel (webhook responde 503) e reverter a migration `20261130180000`
  (comentário no topo do arquivo).
