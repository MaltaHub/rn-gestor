import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActorContext } from "@/lib/api/auth";
import { matchDocumentType } from "@/components/files/document-slots";
import type { ArquivoAssistente, DocumentoPedido, LinkAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";
import { resumoVeiculo, type VeiculoAssistente } from "@/lib/domain/assistente/veiculos";
import { listVehicleDocuments, listVehiclePhotos } from "@/lib/domain/carros/media";
import { createCarroShareToken } from "@/lib/domain/carros/share";
import { isEstadoVendaDisponivel } from "@/lib/domain/carros/service";
import { createVendedorShareToken } from "@/lib/domain/usuarios/share";
import { ACOES_COM_PLACA, extrairPlaca, interpretarPorRegra, normalizarTexto } from "@/lib/domain/whatsapp/interpretar";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;
type Contexto = { supabase: DomainSupabase; actor: ActorContext };

/** Tipos do catálogo que respondem a cada pedido. Vazio = todos os da pasta. */
const TIPOS: Record<Exclude<DocumentoPedido, "fotos" | "catalogo">, { chaves: string[]; rotulo: string }> = {
  todos: { chaves: [], rotulo: "Documentos" },
  crlv: { chaves: ["crlv_virado", "crlv_branco"], rotulo: "CRLV" },
  nota_entrada: { chaves: ["nota_entrada"], rotulo: "Nota de entrada" },
  nota_saida: { chaves: ["nota_saida"], rotulo: "Nota de saída" },
  pericia: { chaves: ["pericia"], rotulo: "Perícia" },
  procuracao: { chaves: ["procuracao"], rotulo: "Procuração" }
};

const PEDE = /^(me |por favor |pfv )?(manda|mande|envia|envie|quero|preciso|baixar?|baixe|cade|mostra|mostre|traz|traga|link|crlv|crv|notas?|nf|nfe|pericia|laudo|fotos?|documentos?)\b/;
const NAO_E_PEDIDO = /\b(ja|confirm\w*|tirei|subi|troquei|chegou|chegaram|pront[oa]s?)\b/;

/** "CRLV ABC1D23" não gasta IA: as mesmas palavras do bot de WhatsApp, só com placa e só quando é pedido. */
export function documentoPorRegra(texto: string): { documento: DocumentoPedido; placa: string } | null {
  const limpo = normalizarTexto(texto);
  const placa = extrairPlaca(texto);
  if (!placa || !PEDE.test(limpo) || NAO_E_PEDIDO.test(limpo)) return null;
  const pedido = interpretarPorRegra(texto.replace(/documentos/gi, "documento"));
  if (!pedido || !ACOES_COM_PLACA.has(pedido.acao)) return null;
  // "documentos ABC1D23" = a pasta toda; a palavra genérica do bot vale CRLV.
  if (pedido.acao === "crlv") return { documento: /\b(crlv|crv|licenciamento)\b/.test(limpo) ? "crlv" : "todos", placa };
  if (pedido.acao === "nota") return { documento: pedido.termo === "saida" ? "nota_saida" : "nota_entrada", placa };
  return { documento: pedido.acao === "pericia" ? "pericia" : "fotos", placa };
}

const sufixoDoVendedor = (actor: ActorContext) => (actor.userId ? `?v=${encodeURIComponent(createVendedorShareToken(actor.userId))}` : "");

/** Catálogo da loja com o WhatsApp de quem compartilha (o mesmo link do Início). */
export function responderCatalogo(actor: ActorContext): RespostaAssistente {
  return {
    tipo: "arquivos",
    titulo: "Catálogo da Roberto Automóveis",
    texto: "O catálogo com o seu contato:",
    arquivos: [],
    fotos: [],
    links: [{ rotulo: "Catálogo", detalhe: "Todos os veículos disponíveis", url: `/catalogo${sufixoDoVendedor(actor)}`, compartilhavel: true }]
  };
}

function linkDaGaleria(actor: ActorContext, veiculo: VeiculoAssistente): LinkAssistente {
  return {
    rotulo: "Galeria de fotos",
    detalhe: "Link fixo: para sozinho quando o veículo for vendido",
    url: `/galeria/${createCarroShareToken(veiculo.id)}${sufixoDoVendedor(actor)}`,
    compartilhavel: true
  };
}

async function linkDoWord(supabase: DomainSupabase, carroId: string): Promise<LinkAssistente[]> {
  const { data, error } = await supabase.from("vendas").select("id").eq("carro_id", carroId).in("estado_venda", ["aberta", "concluida"]).limit(1).maybeSingle();
  if (error) console.error("[ASSISTENTE_VENDA_FAILED]", { carroId, error });
  return data ? [{ rotulo: "Documentos da venda", detalhe: "Recibo e procuração, no Word", url: `/vendedor/word?carro=${carroId}`, compartilhavel: false }] : [];
}

/** Os arquivos e links do veículo. Só leitura, o mesmo que a ficha do /vendedor já mostra. */
export async function responderDocumentos({ supabase, actor }: Contexto, veiculo: VeiculoAssistente, documento: Exclude<DocumentoPedido, "catalogo">): Promise<RespostaAssistente> {
  const resumo = resumoVeiculo(veiculo);
  const titulo = `${resumo.placa} · ${resumo.titulo}`;
  const vazio = (texto: string): RespostaAssistente => ({ tipo: "mensagem", texto });

  if (documento === "fotos") {
    const { photos } = await listVehiclePhotos(supabase, veiculo.id);
    if (photos.length === 0) return vazio(`O ${resumo.placa} ainda não tem fotos.`);
    const fotos: ArquivoAssistente[] = photos.map((foto) => ({ id: foto.id, nome: foto.fileName, rotulo: "Foto", abrirUrl: foto.previewUrl, baixarUrl: foto.downloadUrl }));
    const links = isEstadoVendaDisponivel(veiculo.estadoVenda) ? [linkDaGaleria(actor, veiculo)] : [];
    return { tipo: "arquivos", titulo, texto: `${titulo}: ${fotos.length} foto${fotos.length > 1 ? "s" : ""}.`, arquivos: [], fotos, links };
  }

  const tipo = TIPOS[documento];
  const [{ files }, links] = await Promise.all([
    listVehicleDocuments(supabase, veiculo.id),
    documento === "todos" ? linkDoWord(supabase, veiculo.id) : Promise.resolve([])
  ]);
  const arquivos = files
    .filter((file) => !file.isMissing && (file.previewUrl || file.downloadUrl))
    .map((file) => ({ file, tipo: matchDocumentType(file.fileName, veiculo.placa) }))
    .filter((item) => tipo.chaves.length === 0 || (item.tipo && tipo.chaves.includes(item.tipo.key)))
    .map<ArquivoAssistente>(({ file, tipo: doCatalogo }) => ({
      id: file.id,
      nome: file.fileName,
      rotulo: doCatalogo?.label ?? "Outro",
      abrirUrl: file.previewUrl,
      baixarUrl: file.downloadUrl
    }));
  if (arquivos.length === 0 && links.length === 0) {
    return vazio(documento === "todos" ? `Nenhum documento na pasta do ${resumo.placa}.` : `O ${resumo.placa} não tem ${tipo.rotulo.toLowerCase()} na pasta. Peça “documentos ${resumo.placa}” para ver o que há.`);
  }
  return { tipo: "arquivos", titulo: `${tipo.rotulo} · ${titulo}`, texto: `${tipo.rotulo} · ${titulo}`, arquivos, fotos: [], links };
}
