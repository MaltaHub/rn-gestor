# Assistente: vários veículos de uma vez

## Pedido

Alterar vários veículos num pedido só, com a permissão do administrador; pedido novo desabilita o que ficou sem resposta.

## O que mudou

- A IA devolve uma lista de itens; o código acha cada veículo, pergunta na dúvida e monta o "de → para" (`lote.ts`). Até 20 alterações; pendência e envelope seguem um por vez. Com vários itens, as placas inteiras da IA têm de ser as do texto.
- Vários veículos = sempre retido (motivo `VARIOS`) num pedido só, menos para o ADMINISTRADOR, que confirma e grava. Vários dados de um veículo seguem a regra comum, e cada gravação conta no limite de 10 minutos.
- Aprovar grava um por um, com os valores conferidos de novo. O que falhar é listado e não volta para a fila; só volta se nada foi gravado.
- Sem mudança de schema: `assistente_revisoes.proposta` guarda `{ itens }`; o formato antigo ainda é lido.
- Pedido entendido desabilita perguntas e propostas em aberto. Texto não entendido não derruba nada.

## Riscos e rollback

- Lote parcialmente gravado: não é uma transação. A resposta e o aviso dizem que ficou parte de fora.
- Rollback: reverter o commit. Pedidos em lote ainda pendentes deixam de ser lidos pelo código antigo; decida-os antes.
