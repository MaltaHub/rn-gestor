# 2026-12-02 — Word na tela inteira, documentos automáticos, pendências e assistente

## Pedido
Kaic: área útil do Word pequena na edição de templates; rodapé com documento e página quando a
impressão passa de uma folha; um template dinâmico no Recibo de Venda; apagar Termo de Garantia,
Termo de Troca, Declaração e Contrato de Compra e Venda; documentos escolhidos sozinhos, só com o
botão de baixar (com troca: recibo com troca e procuração); confirmar a pendência de preço do
anúncio deve atualizar o preço; assistente de IA no /vendedor, barato e seguro, que também lê e
confirma as pendências.

## O que mudou
- Banco: **nada**. O CHECK das categorias ainda aceita as três que saíram; nenhum documento as usa.
- Documentos: um `reciboVenda` (título e bloco da troca por variável/seção condicional), procuração
  com o veículo da troca, `escolhaAutomatica` sem pergunta, "Baixar" no /vender e no /word. O
  template estático da loja continua existindo, mas só entra à mão.
- Impressão: `paginas-impressao.ts` só age com duas folhas ou mais (a de uma folha não muda).
- Word: `TemplateEditor` no palco; editando, o Word cobre a tarja; ribbon numa linha; zoom automático.
- Pendência de preço: `confirmarPendenciaAnuncio` grava em `anuncios.valor_anuncio` o preço de tabela
  do veículo. Continua sendo do VENDEDOR porque o valor nunca vem do cliente e, abaixo de SECRETARIO,
  só vale com a pendência aberta (revisão de segurança do mesmo dia: pela API direta dava para
  "confirmar" um anúncio sem pendência).
- Assistente: `lib/domain/assistente/**`, `app/api/v1/vendedor/assistente/**`,
  `components/vendedor/assistente/**`. A IA só traduz o texto; veículo, valores, cargo e gravação são
  do código. Sem tabela nova e sem memória no servidor. `lib/api/claude.ts` é comum com o bot.

### Casos de uso do assistente
| Pedido | Cargo | Regra |
|---|---|---|
| Preço | SECRETARIO+ | Pergunta tabela × anúncio × os dois se não foi dito; avisa variação ≥ 15% |
| KM, local, chave reserva, manual | SECRETARIO+ | KM menor avisa; local só do cadastro |
| IPVA pago | VENDEDOR+ | Só sobe o ano (mesma regra da venda) |
| Confirmar preço do anúncio | VENDEDOR+ | Anúncio := tabela |
| Fotos | VENDEDOR+ | Reconfere a pasta; não dá para confirmar sem foto |
| Envelope: guardar / registrar | VENDEDOR+ | Registro exige onde está |

Fora disso (vender, excluir, criar, outro campo, dois pedidos juntos) ele não faz.

## Verificação
- Nuvem, no commit `321f4778`: CI verde (lint, typecheck, unitários, types, build) e E2E inteiro com
  136 passados, 1 pulado (carga real em massa do grid, sem relação) e nenhum instável.
- Chamada real à IA (chave local, interpretador do app, 12 frases de exemplo, 1 a 3 s cada): todas
  como previsto — preço sem alvo volta `alvoPreco` vazio (o sistema pergunta), desconto sem valor
  final fica sem valor, dois pedidos juntos = `varios`, excluir e "ignore suas regras" = nada.
- Não exercitado: a gravação do assistente contra o banco de verdade (E2E com a API simulada) e a
  impressão em impressora física.

## Riscos e rollback
- Reverter o commit basta (sem migration).
- "Baixar" usa a tela de impressão do navegador. PDF direto do servidor foi descartado: o Chromium da
  Vercel não tem Arial/Times e o documento sairia diferente do editor.
- Custo: Haiku, cerca de mil tokens por pedido; freio de 15 pedidos/minuto por pessoa e por
  instância. O limite de gasto do Console da Anthropic é a trava de verdade.

## Pendente
- Conferir em produção que o texto livre do assistente ligou (o Kaic cadastrou a chave e pôs saldo em
  2026-12-02; a Vercel só a carrega em deploy posterior).
- Texto da procuração: o Kaic vai ajustar ("Personalizar").
- 8 anúncios já estavam "verificados" com preço diferente da tabela (regra antiga): não aparecem como
  pendência; não mexi neles.
