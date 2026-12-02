/**
 * Modelos EMBUTIDOS dos documentos da venda — UM por categoria, com as
 * cláusulas prontas e as seções condicionais. Servem quando a loja ainda não
 * tem template próprio da categoria (e de base para "Personalizar", que copia
 * o modelo para um template editável).
 *
 * São um ponto de partida curado (ver docs/processo-documental.md, "Documentos
 * da venda"): revise o texto com o jurídico/contador da loja ao personalizar.
 * O cabeçalho reaproveita o do recibo da loja (logo + telefones).
 */
import type { CategoriaDocumento } from "@/lib/domain/venda-documentos/categorias";

/** Nó do documento (mesmo formato JSON do Tiptap, sem depender do editor). */
export type DocNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
};

export type ModeloDocumento = {
  /** "modelo:<categoria>" — distingue dos templates do banco (uuid). */
  id: string;
  categoria: CategoriaDocumento;
  titulo: string;
  descricao: string;
  conteudo: DocNode;
};

export const LOJA_NOME = "ROBERTO AUTOMÓVEIS";
const LOJA_TELEFONES = "Telefone: (13) 3474-4560 / Loja 1 - (13) 3591-8798 / Loja 2 - (13) 97412-7848";

const ARIAL = { type: "textStyle", attrs: { fontFamily: "Arial" } };
const BOLD = { type: "bold" };

const t = (text: string): DocNode => ({ type: "text", text, marks: [ARIAL] });
const b = (text: string): DocNode => ({ type: "text", text, marks: [ARIAL, BOLD] });
const v = (token: string, bold = false): DocNode => ({
  type: "variable",
  attrs: { token },
  marks: bold ? [ARIAL, BOLD] : [ARIAL]
});

type Align = "left" | "center" | "right" | "justify";
const p = (align: Align, ...content: DocNode[]): DocNode => ({ type: "paragraph", attrs: { textAlign: align }, content });
const vazio = (): DocNode => ({ type: "paragraph" });
const secao = (text: string): DocNode => p("center", b(text));
/** "RÓTULO: ${token}" lado a lado, separados por " | ". */
const campos = (...pares: Array<[string, string]>): DocNode =>
  p(
    "left",
    ...pares.flatMap(([label, token], index) => [...(index > 0 ? [t(" | ")] : []), b(`${label}: `), v(token)])
  );
const condicional = (condicao: string, ...content: DocNode[]): DocNode => ({
  type: "conditionalBlock",
  attrs: { condicao },
  content
});

const tituloCom = (conteudo: DocNode): DocNode => ({
  type: "heading",
  attrs: { level: 1, textAlign: "center" },
  content: [{ ...conteudo, marks: [{ type: "textStyle", attrs: { fontFamily: "Arial", fontSize: "18pt" } }, { type: "underline" }] }]
});
const titulo = (text: string): DocNode => tituloCom({ type: "text", text });
const tituloComVariavel = (token: string): DocNode => tituloCom({ type: "variable", attrs: { token } });

function cabecalho(): DocNode[] {
  return [
    vazio(),
    { type: "image", attrs: { src: "/logo.png", width: "740.812px", floating: true, locked: true, left: 0, top: -38.3 } },
    vazio(),
    vazio(),
    vazio(),
    {
      type: "paragraph",
      attrs: { textAlign: "center" },
      content: [{ type: "text", text: LOJA_TELEFONES, marks: [{ type: "textStyle", attrs: { fontFamily: "Arial", fontSize: "14pt" } }, BOLD] }]
    }
  ];
}

function assinatura(...rotulo: DocNode[]): DocNode {
  return { type: "signatureLine", attrs: { floating: false, locked: false, left: 0, top: 0 }, content: rotulo };
}

function assinaturas(esquerda: DocNode[], direita: DocNode[]): DocNode {
  return {
    type: "columnBlock",
    content: [
      { type: "column", content: [vazio(), assinatura(...esquerda), vazio()] },
      { type: "column", content: [vazio(), assinatura(...direita), vazio()] }
    ]
  };
}

const LOJA_E_COMPRADOR = () => assinaturas([t(LOJA_NOME)], [v("comprador.nome")]);
const dataDoDocumento = () => p("right", v("hoje"));
const doc = (...content: DocNode[]): DocNode => ({ type: "doc", attrs: { pageMargin: "normal" }, content });

function reciboSinal(): DocNode {
  return doc(
    ...cabecalho(),
    titulo("RECIBO DE SINAL"),
    p(
      "justify",
      t("Recebemos de "),
      v("comprador.qualificacao", true),
      t(" a importância de "),
      v("entrada", true),
      t(" "),
      v("entrada.extenso"),
      t(", a título de sinal e princípio de pagamento, para a reserva do veículo abaixo.")
    ),
    p("left", b("VEÍCULO: "), v("veiculo.descricao")),
    p("left", b("VALOR NEGOCIADO: "), v("valor_final"), t(" "), v("valor_final.extenso")),
    secao("CONDIÇÕES DE PAGAMENTO"),
    p("justify", v("pagamento")),
    p(
      "justify",
      t(
        "O sinal será abatido do valor total na conclusão da compra. Se o comprador desistir do negócio, o sinal fica retido pela loja; se a desistência for da loja, o sinal será devolvido em dobro (Código Civil, arts. 417 a 420)."
      )
    ),
    dataDoDocumento(),
    LOJA_E_COMPRADOR()
  );
}

/** UM recibo para toda venda: o título, o bloco da troca, o IPVA e os débitos saem conforme ela. */
function reciboVenda(): DocNode {
  return doc(
    ...cabecalho(),
    tituloComVariavel("recibo.titulo"),
    campos(["NOME", "comprador.nome"]),
    campos(["CPF", "comprador.cpf"], ["RG", "comprador.rg"]),
    campos(["ENDEREÇO", "comprador.endereço"], ["TELEFONE", "comprador.telefone"]),
    campos(["CIDADE", "comprador.cidade_estado"], ["CEP", "comprador.cep"]),
    secao("VEÍCULO ADQUIRIDO"),
    campos(["MODELO", "modelo"], ["RENAVAM", "renavam"]),
    campos(["ANO/MOD", "ano"], ["COR", "cor"]),
    campos(["PLACA", "placa"], ["CHASSI", "chassi"]),
    p("left", b("VALOR: "), v("valor_final"), t(" "), v("valor_final.extenso")),
    condicional(
      "tem_troca",
      secao("VEÍCULO RECEBIDO NA TROCA"),
      campos(["MODELO", "troca.modelo"], ["RENAVAM", "troca.renavam"]),
      campos(["ANO/MOD", "troca.ano"], ["COR", "troca.cor"]),
      campos(["PLACA", "troca.placa"], ["CHASSI", "troca.chassi"]),
      campos(["KM", "troca.km"]),
      p("left", b("VALOR DA TROCA: "), v("troca.valor"), t(" "), v("troca.valor.extenso")),
      p(
        "justify",
        t(
          "O(A) COMPRADOR(A) declara que o veículo dado na troca é de sua propriedade, está livre de ônus, alienação fiduciária e restrições, e responde por multas, tributos e débitos com fato gerador até a data da entrega dele à loja."
        )
      )
    ),
    condicional("troca_tem_debitos", p("left", b("DÉBITOS DO VEÍCULO DA TROCA: "), v("troca.debitos"))),
    secao("FORMA DE PAGAMENTO"),
    p("justify", v("pagamento")),
    p("justify", v("transferencia.clausula")),
    condicional("ipva_pago", p("left", v("ipva", true))),
    condicional("tem_debitos", p("left", b("DÉBITOS: "), v("debitos"))),
    dataDoDocumento(),
    LOJA_E_COMPRADOR()
  );
}

/** Transferência do veículo vendido e, com troca, também a do veículo que a loja recebeu. */
function procuracaoTransferencia(): DocNode {
  const atos =
    ", podendo requerer, assinar requerimentos e declarações, pagar taxas e emolumentos, retirar o CRLV e praticar os demais atos necessários a este fim.";
  return doc(
    titulo("PROCURAÇÃO"),
    p("justify", b("OUTORGANTE: "), v("comprador.qualificacao"), t(".")),
    p("justify", b("OUTORGADA: "), t(`${LOJA_NOME}, por seus representantes e pelos despachantes que indicar.`)),
    condicional(
      "transfere_veiculo_vendido",
      p(
        "justify",
        b("PODERES: "),
        t(
          "representar o(a) OUTORGANTE perante o DETRAN e os demais órgãos de trânsito na transferência de propriedade e no registro, em nome do(a) OUTORGANTE, do veículo "
        ),
        v("veiculo.descricao"),
        t(atos)
      )
    ),
    condicional(
      "tem_troca",
      p(
        "justify",
        b("PODERES (VEÍCULO DA TROCA): "),
        t(
          "representar o(a) OUTORGANTE, proprietário(a), perante o DETRAN e os demais órgãos de trânsito na transferência de propriedade, para a OUTORGADA ou para quem ela indicar, do veículo "
        ),
        v("troca.descricao"),
        t(atos)
      )
    ),
    dataDoDocumento(),
    vazio(),
    assinatura(v("comprador.nome")),
    p("center", t("(firma reconhecida em cartório quando o órgão exigir)"))
  );
}

function termoEntrega(): DocNode {
  return doc(
    ...cabecalho(),
    titulo("TERMO DE ENTREGA DE VEÍCULO"),
    p(
      "justify",
      t(`A ${LOJA_NOME} entrega a `),
      v("comprador.qualificacao", true),
      t(", que declara receber, o veículo "),
      v("veiculo.descricao"),
      t(".")
    ),
    p("left", b("DATA DA ENTREGA: "), v("data_entrega"), t(" | "), b("HORA: "), t("____:____")),
    p("left", b("QUILOMETRAGEM NA ENTREGA: "), v("km"), t(" km")),
    p("left", b("CHAVE RESERVA: "), v("veiculo.chave_reserva"), t(" | "), b("MANUAL: "), v("veiculo.manual")),
    p(
      "justify",
      t("O(A) COMPRADOR(A) declara ter vistoriado o veículo e recebê-lo em funcionamento e no estado de conservação negociado.")
    ),
    p(
      "justify",
      t(
        "A partir da data e hora desta entrega, o(a) COMPRADOR(A) assume a responsabilidade civil, criminal e administrativa pelo veículo, inclusive por multas e infrações de trânsito, tributos e demais despesas."
      )
    ),
    condicional(
      "transferencia_cliente",
      p(
        "justify",
        t("O(A) COMPRADOR(A) se compromete a transferir o veículo para o seu nome em até 30 (trinta) dias (Código de Trânsito Brasileiro, art. 123).")
      )
    ),
    p("justify", v("garantia")),
    dataDoDocumento(),
    LOJA_E_COMPRADOR()
  );
}

type Fabrica = { titulo: string; descricao: string; criar: () => DocNode };

// Um modelo por categoria: o que muda de venda para venda são as cláusulas e as seções
// condicionais. "Outro" não tem modelo (começa em branco ou de um template da loja).
const FABRICAS: Partial<Record<CategoriaDocumento, Fabrica>> = {
  recibo_sinal: { titulo: "Recibo de Sinal", descricao: "Sinal da reserva, abatido na compra.", criar: reciboSinal },
  recibo_venda: {
    titulo: "Recibo de Venda",
    descricao: "Comprador, veículo, valor e forma de pagamento; com troca, inclui o veículo recebido.",
    criar: reciboVenda
  },
  procuracao_transferencia: {
    titulo: "Procuração para Transferência",
    descricao: "Poderes para a loja transferir o veículo vendido e o recebido na troca.",
    criar: procuracaoTransferencia
  },
  termo_entrega: { titulo: "Termo de Entrega", descricao: "Data, KM e itens da entrega; responsabilidade a partir dela.", criar: termoEntrega }
};

/** O modelo do sistema da categoria (conteúdo novo a cada chamada — pode ser editado). */
export function modeloDaCategoria(categoria: CategoriaDocumento): ModeloDocumento | null {
  const fabrica = FABRICAS[categoria];
  if (!fabrica) return null;
  return { id: `modelo:${categoria}`, categoria, titulo: fabrica.titulo, descricao: fabrica.descricao, conteudo: fabrica.criar() };
}

export function isModeloId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("modelo:");
}
