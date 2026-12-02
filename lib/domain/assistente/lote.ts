import { PEDIDO_VAZIO } from "@/lib/domain/assistente/interpretar";
import { proporAlteracao, type ContextoProposta } from "@/lib/domain/assistente/propostas";
import { MAX_LOTE, type AcaoAssistente, type ItemPedido, type Pedido, type PropostaAssistente, type RespostaAssistente } from "@/lib/domain/assistente/tipos";
import { encontrarVeiculos, resumoVeiculo, temDescricao, type VeiculoAssistente } from "@/lib/domain/assistente/veiculos";

const mensagem = (texto: string): RespostaAssistente => ({ tipo: "mensagem", texto });

/** O veículo como fica depois da ação: o próximo "de → para" do mesmo carro parte daqui. */
export function aplicarNaCopia(veiculo: VeiculoAssistente, acao: AcaoAssistente): VeiculoAssistente {
  switch (acao.tipo) {
    case "preco":
      return {
        ...veiculo,
        preco: acao.alvo === "anuncio" ? veiculo.preco : acao.para,
        anuncio: veiculo.anuncio && acao.alvo !== "tabela" ? { ...veiculo.anuncio, valor: acao.para } : veiculo.anuncio
      };
    case "km":
      return { ...veiculo, km: acao.para };
    case "local":
      return { ...veiculo, local: acao.para };
    case "chave_reserva":
      return { ...veiculo, chaveReserva: acao.para };
    case "manual":
      return { ...veiculo, manual: acao.para };
    case "ipva_pago":
      return { ...veiculo, anoIpvaPago: acao.para };
    default:
      return veiculo;
  }
}

function descrever({ veiculo }: ItemPedido): string {
  return [veiculo.placa, veiculo.modelo, veiculo.cor, veiculo.ano, veiculo.km && `${veiculo.km} km`].filter(Boolean).join(" ") || "esse veículo";
}

const trocarItem = (pedido: Pedido, indice: number, dados: Partial<ItemPedido>): Pedido => ({
  ...pedido,
  itens: pedido.itens.map((item, atual) => (atual === indice ? { ...item, ...dados } : item))
});

function perguntarQual(pedido: Pedido, indice: number, achados: ReturnType<typeof encontrarVeiculos>): RespostaAssistente {
  const { exato, veiculos, total } = achados;
  const opcoes = veiculos.map((veiculo) => {
    const resumo = resumoVeiculo(veiculo);
    return { label: `${resumo.placa} · ${resumo.titulo}`, detalhe: resumo.detalhe, pedido: trocarItem(pedido, indice, { carroId: veiculo.id }) };
  });
  const todos = { label: `Todos os ${total}`, detalhe: "A mudança vale para cada um deles", pedido: trocarItem(pedido, indice, { todos: true }) };
  return {
    tipo: "escolher",
    texto: exato ? `Qual “${descrever(pedido.itens[indice])}”?` : `Não achei exatamente “${descrever(pedido.itens[indice])}”. É algum destes?`,
    opcoes: exato && total > 1 && total <= MAX_LOTE ? [...opcoes, todos] : opcoes
  };
}

/** Sem dizer qual preço, a pergunta é uma só para o lote inteiro. */
function perguntarPreco(pedido: Pedido): RespostaAssistente {
  const opcao = (alvoPreco: "ambos" | "tabela" | "anuncio", label: string, detalhe: string) => ({
    label,
    detalhe,
    pedido: { ...pedido, itens: pedido.itens.map((item) => (item.campo === "preco" && !item.alvoPreco ? { ...item, alvoPreco } : item)) }
  });
  return {
    tipo: "escolher",
    texto: "O preço é o de tabela, do anúncio ou os dois?",
    opcoes: [
      opcao("ambos", "Tabela e anúncio", "O anúncio na internet já está (ou vai ficar agora) com esse valor"),
      opcao("tabela", "Só a tabela", "O anúncio fica como pendência até alguém trocar e confirmar"),
      opcao("anuncio", "Só o anúncio", "A tabela não muda")
    ]
  };
}

/**
 * Vários veículos (ou vários dados) num pedido só. Tudo pelo CÓDIGO, com as mesmas propostas de um
 * veículo: o que não der para achar ou mudar vira aviso, e nada é gravado aqui.
 */
export function montarLote(pedido: Pedido, estoque: VeiculoAssistente[], ctx: ContextoProposta): RespostaAssistente {
  const porId = new Map(estoque.map((veiculo) => [veiculo.id, veiculo]));
  const avisos = new Set<string>();
  const alvos: Array<{ item: ItemPedido; carroId: string }> = [];

  for (const [indice, item] of pedido.itens.entries()) {
    if (!item.campo) {
      avisos.add(`Não entendi o que mudar em “${descrever(item)}”.`);
      continue;
    }
    if (item.carroId) {
      if (porId.has(item.carroId)) alvos.push({ item, carroId: item.carroId });
      else avisos.add("Um dos veículos escolhidos não está mais no estoque.");
      continue;
    }
    if (!temDescricao(item.veiculo)) return mensagem("De quais veículos? Diga o modelo, a cor ou as placas.");
    const achados = encontrarVeiculos(item.veiculo, estoque, item.todos ? MAX_LOTE : undefined);
    if (achados.total === 0 || (item.todos && !achados.exato)) {
      avisos.add(`Não achei “${descrever(item)}” no estoque.`);
    } else if (item.todos && achados.total > MAX_LOTE) {
      return mensagem(`“${descrever(item)}” são ${achados.total} veículos, e altero até ${MAX_LOTE} por vez. Diga a cor, o ano ou as placas.`);
    } else if (item.todos || (achados.exato && achados.total === 1)) {
      alvos.push(...achados.veiculos.map((veiculo) => ({ item, carroId: veiculo.id })));
    } else {
      return perguntarQual(pedido, indice, achados);
    }
  }
  if (alvos.length > MAX_LOTE) return mensagem(`São ${alvos.length} alterações, e faço até ${MAX_LOTE} por vez. Divida o pedido.`);
  if (alvos.some(({ item, carroId }) => item.campo === "preco" && !item.alvoPreco && typeof item.valor === "number" && porId.get(carroId)?.anuncio)) {
    return perguntarPreco(pedido);
  }

  const propostas: PropostaAssistente[] = [];
  for (const { item, carroId } of alvos) {
    const veiculo = porId.get(carroId);
    if (!veiculo) continue;
    const { campo, valor, alvoPreco } = item;
    const resposta = proporAlteracao({ ...PEDIDO_VAZIO, acao: "alterar", carroId, campo, valor, alvoPreco, texto: pedido.texto }, veiculo, ctx);
    if (resposta.tipo === "proposta") {
      propostas.push(resposta);
      porId.set(carroId, aplicarNaCopia(veiculo, resposta.acao));
    } else if (resposta.tipo === "mensagem") {
      avisos.add(resposta.texto);
    }
  }

  if (propostas.length === 0) return mensagem(Array.from(avisos).join("\n") || "Não há o que mudar.");
  if (propostas.length === 1) return { ...propostas[0], avisos: [...avisos, ...propostas[0].avisos] };
  const quantos = new Set(propostas.map((item) => item.veiculo.carroId)).size;
  return {
    tipo: "lote",
    texto: quantos === 1 ? `${propostas.length} alterações no mesmo veículo. Confira antes de confirmar:` : `${quantos} veículos. Confira e desmarque o que não for:`,
    itens: propostas,
    avisos: Array.from(avisos),
    confirmar: "Confirmar"
  };
}
