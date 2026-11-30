import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { assinaturaValida, extrairMensagens, type EnvioWhatsapp, type MensagemRecebida } from "@/lib/domain/whatsapp/cloud-api";
import { LIMITE_PEDIDOS_POR_HORA, processarMensagemWhatsapp, type WhatsappDeps } from "@/lib/domain/whatsapp/service";

const VENDEDOR = { id: "u-1", nome: "Ana Souza", cargo: "VENDEDOR", status: "APROVADO" };

function criarDeps(over: Partial<WhatsappDeps> = {}) {
  const enviados: Array<{ para: string; envio: EnvioWhatsapp }> = [];
  const concluidos: Array<Record<string, unknown>> = [];
  const vistos = new Set<string>();
  const deps: WhatsappDeps = {
    registrarRecebido: async ({ id }) => (vistos.has(id) ? false : (vistos.add(id), true)),
    concluir: async (_id, dados) => void concluidos.push(dados),
    buscarUsuarioPorNumero: async (numero) => (numero === "5511999998888" ? VENDEDOR : null),
    contarPedidosUltimaHora: async () => 1,
    usuarioAprovado: (status) => status === "APROVADO",
    interpretarPorLlm: async () => null,
    buscarCarroPorPlaca: async (placa) => (placa === "ABC1D23" ? { id: "c-1", placa } : null),
    listarDocumentos: async () => [
      { fileName: "crlv_branco_abc1d23.pdf", url: "https://s/branco", sortOrder: 1 },
      { fileName: "crlv_virado_abc1d23.pdf", url: "https://s/virado", sortOrder: 2 },
      { fileName: "nota_entrada_abc1d23.pdf", url: "https://s/nota1", sortOrder: 3 },
      { fileName: "nota_entrada_abc1d23 (2).pdf", url: "https://s/nota2", sortOrder: 9 }
    ],
    listarFotos: async () => [
      { fileName: "1.jpg", url: "https://s/1", sortOrder: 1 },
      { fileName: "2.jpg", url: "https://s/2", sortOrder: 2 }
    ],
    gerarEstoque: async () => null,
    enviar: async (para, envio) => void enviados.push({ para, envio }),
    ...over
  };
  return { deps, enviados, concluidos };
}

// wa_id antigo (sem o nono dígito): precisa casar com o cadastro e a resposta volta para ELE.
const msg = (texto: string | null, id = "wamid.1", de = "551199998888"): MensagemRecebida => ({ id, de, tipo: texto ? "text" : "image", texto });

describe("processarMensagemWhatsapp", () => {
  it("número fora da lista: nada é respondido", async () => {
    const { deps, enviados, concluidos } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("crlv ABC1D23", "w1", "5521988887777"), deps)).toBe("negado");
    expect(enviados).toHaveLength(0);
    expect(concluidos[0]).toMatchObject({ status: "negado" });
  });

  it("conta não aprovada ou cargo inválido: nada é respondido", async () => {
    for (const usuario of [{ ...VENDEDOR, status: "BANIDO" }, { ...VENDEDOR, cargo: "VISITANTE" }]) {
      const { deps, enviados } = criarDeps({ buscarUsuarioPorNumero: async () => usuario });
      expect(await processarMensagemWhatsapp(msg("crlv ABC1D23"), deps)).toBe("negado");
      expect(enviados).toHaveLength(0);
    }
  });

  it("mensagem repetida pela Meta é processada uma vez só", async () => {
    const { deps, enviados } = criarDeps();
    await processarMensagemWhatsapp(msg("crlv ABC1D23"), deps);
    expect(await processarMensagemWhatsapp(msg("crlv ABC1D23"), deps)).toBe("duplicada");
    expect(enviados).toHaveLength(1);
  });

  it("CRLV: manda o virado (preferido ao em branco) para o wa_id que pediu", async () => {
    const { deps, enviados, concluidos } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("CRLV ABC1D23"), deps)).toBe("entregue");
    expect(enviados).toEqual([
      { para: "551199998888", envio: { tipo: "documento", url: "https://s/virado", nomeArquivo: "crlv_virado_abc1d23.pdf", legenda: "ABC1D23" } }
    ]);
    expect(concluidos[0]).toMatchObject({ status: "entregue", acao: "crlv", placa: "ABC1D23", interpretadoPor: "regra", usuarioId: "u-1" });
  });

  it("nota: a mais recente", async () => {
    const { deps, enviados } = criarDeps();
    await processarMensagemWhatsapp(msg("nota ABC1D23"), deps);
    expect(enviados[0].envio).toMatchObject({ url: "https://s/nota2" });
  });

  it("perícia que não existe: avisa sem inventar", async () => {
    const { deps, enviados } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("pericia ABC1D23"), deps)).toBe("nao_encontrado");
    expect(enviados[0].envio).toMatchObject({ tipo: "texto" });
    expect((enviados[0].envio as { texto: string }).texto).toContain("perícia");
  });

  it("placa sem veículo", async () => {
    const { deps } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("crlv XYZ9A88"), deps)).toBe("nao_encontrado");
  });

  it("fotos: uma imagem por foto, legenda só na primeira", async () => {
    const { deps, enviados } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("fotos ABC1D23"), deps)).toBe("entregue");
    expect(enviados.map((item) => item.envio)).toEqual([
      { tipo: "imagem", url: "https://s/1", legenda: "ABC1D23 (2 fotos)" },
      { tipo: "imagem", url: "https://s/2", legenda: undefined }
    ]);
  });

  it("limite por hora", async () => {
    const { deps, enviados } = criarDeps({ contarPedidosUltimaHora: async () => LIMITE_PEDIDOS_POR_HORA + 1 });
    expect(await processarMensagemWhatsapp(msg("crlv ABC1D23"), deps)).toBe("limite");
    expect(enviados).toHaveLength(1);
  });

  it("texto que as regras não entendem vai para a LLM, que só devolve o pedido", async () => {
    const llm = vi.fn(async () => ({ acao: "fotos" as const, placa: "ABC1D23", termo: null }));
    const { deps, concluidos } = criarDeps({ interpretarPorLlm: llm });
    expect(await processarMensagemWhatsapp(msg("preciso ver como ta o carro abc1d23, manda ai"), deps)).toBe("entregue");
    expect(llm).toHaveBeenCalledOnce();
    expect(concluidos[0]).toMatchObject({ interpretadoPor: "llm", acao: "fotos" });
  });

  it("sem entender e sem LLM: responde a ajuda", async () => {
    const { deps, enviados } = criarDeps();
    expect(await processarMensagemWhatsapp(msg("qual o preço do onix?"), deps)).toBe("nao_entendido");
    expect((enviados[0].envio as { texto: string }).texto).toContain("CRLV ABC1D23");
  });

  it("mensagem que não é texto", async () => {
    const { deps } = criarDeps();
    expect(await processarMensagemWhatsapp(msg(null), deps)).toBe("nao_entendido");
  });

  it("estoque: lista os templates quando o nome não bate e manda o PDF quando bate", async () => {
    const pdf = { bytes: new Uint8Array([37, 80, 68, 70]), nomeArquivo: "estoque.pdf", titulo: "Vitrine", linhas: 12 };
    const { deps, enviados } = criarDeps({
      gerarEstoque: async (termo) => (termo === "vitrine" ? { pdf } : { opcoes: ["Vitrine", "Pátio"] })
    });
    expect(await processarMensagemWhatsapp(msg("estoque", "w1"), deps)).toBe("nao_entendido");
    expect((enviados[0].envio as { texto: string }).texto).toContain("*estoque vitrine*");
    expect(await processarMensagemWhatsapp(msg("estoque vitrine", "w2"), deps)).toBe("entregue");
    expect(enviados[1].envio).toMatchObject({ tipo: "documento_bytes", nomeArquivo: "estoque.pdf", legenda: "Vitrine (12 veículos)" });
  });

  it("falha no envio vira status erro, sem derrubar o webhook", async () => {
    const { deps, concluidos } = criarDeps({ enviar: async () => Promise.reject(new Error("WHATSAPP_SEND_FAILED 400")) });
    expect(await processarMensagemWhatsapp(msg("crlv ABC1D23"), deps)).toBe("erro");
    expect(concluidos.at(-1)).toMatchObject({ status: "erro" });
  });
});

describe("cloud-api", () => {
  const segredo = "segredo-de-teste";
  const assinar = (corpo: string) => `sha256=${createHmac("sha256", segredo).update(corpo).digest("hex")}`;

  it("aceita só a assinatura HMAC do corpo cru", () => {
    const corpo = JSON.stringify({ a: 1 });
    expect(assinaturaValida(corpo, assinar(corpo), segredo)).toBe(true);
    expect(assinaturaValida(`${corpo} `, assinar(corpo), segredo)).toBe(false);
    expect(assinaturaValida(corpo, null, segredo)).toBe(false);
    expect(assinaturaValida(corpo, "sha256=00", segredo)).toBe(false);
  });

  it("extrai só mensagens do nosso número", () => {
    const evento = (phone: string) => ({
      field: "messages",
      value: { metadata: { phone_number_id: phone }, messages: [{ id: `m-${phone}`, from: "5511999998888", type: "text", text: { body: "oi" } }] }
    });
    const corpo = { entry: [{ changes: [evento("123"), evento("999"), { field: "statuses", value: {} }] }] };
    expect(extrairMensagens(corpo, "123")).toEqual([{ id: "m-123", de: "5511999998888", tipo: "text", texto: "oi" }]);
  });
});
