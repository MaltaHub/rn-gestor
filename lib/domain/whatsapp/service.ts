import { matchDocumentType } from "@/components/files/document-slots";
import { hasRequiredRole, parseAppRole } from "@/lib/domain/access";
import { ACOES_COM_PLACA, TEXTO_AJUDA, interpretarPorRegra, type PedidoWhatsapp } from "@/lib/domain/whatsapp/interpretar";
import { canonizarNumeroWhatsapp } from "@/lib/domain/whatsapp/numero";
import type { EnvioWhatsapp, MensagemRecebida } from "@/lib/domain/whatsapp/cloud-api";

/**
 * Um pedido do bot, do recebimento à entrega. Regras de acesso (iguais às do site):
 *  - o número precisa estar na lista (usuarios_acesso.whatsapp_id, cadastrado pelo ADMINISTRADOR);
 *  - a conta precisa estar aprovada e ter cargo VENDEDOR ou acima;
 *  - quem não passa NÃO recebe resposta (o bot não confirma que existe).
 * Tudo vira uma linha em whatsapp_pedidos (registro + limite por hora).
 */
export const LIMITE_PEDIDOS_POR_HORA = 30;
const MAX_FOTOS = 10;

export type StatusPedido = "entregue" | "negado" | "nao_entendido" | "nao_encontrado" | "erro" | "limite";

export type UsuarioBot = { id: string; nome: string; cargo: string; status: string };
export type ArquivoBot = { fileName: string; url: string; sortOrder: number };
export type EstoquePdf = { bytes: Uint8Array; nomeArquivo: string; titulo: string; linhas: number };

/** Acesso a dados/rede do pedido: a implementação real fica em repo.ts; os testes usam uma falsa. */
export type WhatsappDeps = {
  /** false = mensagem já processada (a Meta reenvia em caso de demora). */
  registrarRecebido(mensagem: { id: string; numero: string; texto: string | null }): Promise<boolean>;
  concluir(mensagemId: string, dados: {
    usuarioId?: string | null;
    acao?: string | null;
    placa?: string | null;
    interpretadoPor?: "regra" | "llm" | null;
    status: StatusPedido;
    detalhe?: string | null;
  }): Promise<void>;
  buscarUsuarioPorNumero(numeroCanonico: string): Promise<UsuarioBot | null>;
  contarPedidosUltimaHora(usuarioId: string): Promise<number>;
  usuarioAprovado(status: string): boolean;
  interpretarPorLlm(texto: string, usuarioId: string): Promise<PedidoWhatsapp | null>;
  buscarCarroPorPlaca(placa: string): Promise<{ id: string; placa: string } | null>;
  listarDocumentos(carroId: string): Promise<ArquivoBot[]>;
  listarFotos(carroId: string): Promise<ArquivoBot[]>;
  /** null = o recurso ainda não está disponível (ex.: PDF do estoque). */
  gerarEstoque(termo: string | null, usuario: UsuarioBot): Promise<{ pdf: EstoquePdf } | { opcoes: string[] } | null>;
  enviar(para: string, envio: EnvioWhatsapp): Promise<void>;
};

const TIPOS_POR_ACAO: Record<"crlv" | "nota" | "nota_saida" | "pericia", { chaves: string[]; rotulo: string }> = {
  // CRLV: o virado (já transferido) vale mais que o em branco.
  crlv: { chaves: ["crlv_virado", "crlv_branco"], rotulo: "o CRLV" },
  nota: { chaves: ["nota_entrada"], rotulo: "a nota de entrada" },
  nota_saida: { chaves: ["nota_saida"], rotulo: "a nota de saída" },
  pericia: { chaves: ["pericia"], rotulo: "a perícia" }
};

/** O arquivo mais recente do primeiro tipo (na ordem de preferência) que existir. */
export function escolherDocumento(arquivos: ArquivoBot[], placa: string, chaves: string[]): ArquivoBot | null {
  for (const chave of chaves) {
    const doTipo = arquivos.filter((arquivo) => matchDocumentType(arquivo.fileName, placa)?.key === chave);
    if (doTipo.length > 0) return doTipo.reduce((maior, atual) => (atual.sortOrder > maior.sortOrder ? atual : maior));
  }
  return null;
}

export async function processarMensagemWhatsapp(mensagem: MensagemRecebida, deps: WhatsappDeps): Promise<StatusPedido | "duplicada"> {
  const texto = mensagem.texto?.trim().slice(0, 500) ?? null;
  if (!(await deps.registrarRecebido({ id: mensagem.id, numero: mensagem.de, texto }))) return "duplicada";

  const numero = canonizarNumeroWhatsapp(mensagem.de);
  const usuario = numero ? await deps.buscarUsuarioPorNumero(numero) : null;
  if (!usuario) {
    await deps.concluir(mensagem.id, { status: "negado", detalhe: "Número fora da lista." });
    return "negado";
  }
  const cargo = parseAppRole(usuario.cargo);
  if (!cargo || !hasRequiredRole(cargo, "VENDEDOR") || !deps.usuarioAprovado(usuario.status)) {
    await deps.concluir(mensagem.id, { usuarioId: usuario.id, status: "negado", detalhe: "Conta sem aprovação ou cargo." });
    return "negado";
  }

  const responder = (envio: EnvioWhatsapp) => deps.enviar(mensagem.de, envio);
  const concluir = (dados: Parameters<WhatsappDeps["concluir"]>[1]) => deps.concluir(mensagem.id, { usuarioId: usuario.id, ...dados });

  try {
    // O próprio pedido já está registrado: conta os anteriores + ele.
    if ((await deps.contarPedidosUltimaHora(usuario.id)) > LIMITE_PEDIDOS_POR_HORA) {
      await concluir({ status: "limite", detalhe: `Mais de ${LIMITE_PEDIDOS_POR_HORA} pedidos na última hora.` });
      await responder({ tipo: "texto", texto: "Muitos pedidos na última hora. Tente de novo daqui a pouco." });
      return "limite";
    }

    if (!texto) {
      await concluir({ status: "nao_entendido", detalhe: `Mensagem do tipo ${mensagem.tipo}.` });
      await responder({ tipo: "texto", texto: `Só entendo mensagens de texto.\n\n${TEXTO_AJUDA}` });
      return "nao_entendido";
    }

    let pedido = interpretarPorRegra(texto);
    let interpretadoPor: "regra" | "llm" = "regra";
    if (!pedido) {
      pedido = await deps.interpretarPorLlm(texto, usuario.id);
      interpretadoPor = "llm";
    }
    if (!pedido) {
      await concluir({ status: "nao_entendido", interpretadoPor: null });
      await responder({ tipo: "texto", texto: `Não entendi o pedido.\n\n${TEXTO_AJUDA}` });
      return "nao_entendido";
    }

    const base = { acao: pedido.acao, placa: pedido.placa, interpretadoPor };
    const primeiroNome = usuario.nome.split(/\s+/)[0] || usuario.nome;

    if (pedido.acao === "ajuda") {
      await concluir({ ...base, status: "entregue" });
      await responder({ tipo: "texto", texto: `Olá, ${primeiroNome}! ${TEXTO_AJUDA}` });
      return "entregue";
    }

    if (ACOES_COM_PLACA.has(pedido.acao) && !pedido.placa) {
      await concluir({ ...base, status: "nao_entendido", detalhe: "Sem placa." });
      await responder({ tipo: "texto", texto: "Qual a placa? Ex.: *CRLV ABC1D23*." });
      return "nao_entendido";
    }

    if (pedido.acao === "estoque") return await entregarEstoque(pedido, usuario, base, deps, concluir, responder);

    const carro = await deps.buscarCarroPorPlaca(pedido.placa!);
    if (!carro) {
      await concluir({ ...base, status: "nao_encontrado", detalhe: "Placa sem veículo." });
      await responder({ tipo: "texto", texto: `Não achei veículo com a placa *${pedido.placa}*.` });
      return "nao_encontrado";
    }

    if (pedido.acao === "fotos") {
      const fotos = (await deps.listarFotos(carro.id)).slice(0, MAX_FOTOS);
      if (fotos.length === 0) {
        await concluir({ ...base, status: "nao_encontrado", detalhe: "Sem fotos." });
        await responder({ tipo: "texto", texto: `O *${carro.placa}* ainda não tem fotos.` });
        return "nao_encontrado";
      }
      for (const [indice, foto] of fotos.entries()) {
        await responder({ tipo: "imagem", url: foto.url, legenda: indice === 0 ? `${carro.placa} (${fotos.length} foto${fotos.length > 1 ? "s" : ""})` : undefined });
      }
      await concluir({ ...base, status: "entregue", detalhe: `${fotos.length} foto(s).` });
      return "entregue";
    }

    const tipo = TIPOS_POR_ACAO[pedido.acao === "nota" && pedido.termo === "saida" ? "nota_saida" : (pedido.acao as "crlv" | "nota" | "pericia")];
    const arquivo = escolherDocumento(await deps.listarDocumentos(carro.id), carro.placa, tipo.chaves);
    if (!arquivo) {
      await concluir({ ...base, status: "nao_encontrado", detalhe: `Sem ${tipo.chaves.join("/")}.` });
      await responder({ tipo: "texto", texto: `Não achei ${tipo.rotulo} do *${carro.placa}* na pasta de documentos.` });
      return "nao_encontrado";
    }
    await responder({ tipo: "documento", url: arquivo.url, nomeArquivo: arquivo.fileName, legenda: carro.placa });
    await concluir({ ...base, status: "entregue", detalhe: arquivo.fileName.slice(0, 200) });
    return "entregue";
  } catch (error) {
    const detalhe = error instanceof Error ? error.message : String(error);
    console.error("[WHATSAPP_PEDIDO_FAILED]", { mensagemId: mensagem.id, detalhe });
    await concluir({ status: "erro", detalhe: detalhe.slice(0, 500) }).catch(() => undefined);
    await responder({ tipo: "texto", texto: "Deu um erro ao atender o pedido. Tente de novo em instantes." }).catch(() => undefined);
    return "erro";
  }
}

async function entregarEstoque(
  pedido: PedidoWhatsapp,
  usuario: UsuarioBot,
  base: { acao: string; placa: string | null; interpretadoPor: "regra" | "llm" },
  deps: WhatsappDeps,
  concluir: (dados: Parameters<WhatsappDeps["concluir"]>[1]) => Promise<void>,
  responder: (envio: EnvioWhatsapp) => Promise<void>
): Promise<StatusPedido> {
  const resultado = await deps.gerarEstoque(pedido.termo, usuario);
  if (!resultado) {
    await concluir({ ...base, status: "nao_encontrado", detalhe: "Estoque em PDF ainda indisponível." });
    await responder({ tipo: "texto", texto: "O PDF do estoque ainda não está disponível por aqui." });
    return "nao_encontrado";
  }
  if ("opcoes" in resultado) {
    const lista = resultado.opcoes.map((titulo) => `• *estoque ${titulo.toLowerCase()}*`).join("\n");
    await concluir({ ...base, status: "nao_entendido", detalhe: pedido.termo ? `Template "${pedido.termo}" não encontrado.` : "Template não informado." });
    await responder({
      tipo: "texto",
      texto: resultado.opcoes.length > 0 ? `Qual impressão?\n${lista}` : "Não há modelos de impressão salvos para carros no site."
    });
    return "nao_entendido";
  }
  await responder({ tipo: "documento_bytes", bytes: resultado.pdf.bytes, mime: "application/pdf", nomeArquivo: resultado.pdf.nomeArquivo, legenda: `${resultado.pdf.titulo} (${resultado.pdf.linhas} veículos)` });
  await concluir({ ...base, status: "entregue", detalhe: resultado.pdf.titulo.slice(0, 200) });
  return "entregue";
}
