import type { SupabaseClient } from "@supabase/supabase-js";
import { isApprovedAccessStatus } from "@/lib/api/access-users";
import { listVehicleDocuments, listVehiclePhotos } from "@/lib/domain/carros/media";
import { enviarWhatsapp, type WhatsappConfig } from "@/lib/domain/whatsapp/cloud-api";
import { interpretarPorLlm } from "@/lib/domain/whatsapp/llm";
import type { WhatsappDeps } from "@/lib/domain/whatsapp/service";
import type { Database } from "@/lib/supabase/database.types";

type DomainSupabase = SupabaseClient<Database>;

/** Implementação real das dependências do bot (Supabase + Cloud API + Haiku). */
export function criarWhatsappDeps(
  supabase: DomainSupabase,
  config: WhatsappConfig,
  extras: Pick<WhatsappDeps, "gerarEstoque">
): WhatsappDeps {
  return {
    async registrarRecebido({ id, numero, texto }) {
      const { data, error } = await supabase
        .from("whatsapp_pedidos")
        .upsert({ mensagem_id: id, numero, texto }, { onConflict: "mensagem_id", ignoreDuplicates: true })
        .select("id");
      if (error) throw new Error(`WHATSAPP_REGISTRO_FAILED ${error.code ?? ""}`);
      return (data ?? []).length > 0;
    },

    async concluir(mensagemId, dados) {
      const { error } = await supabase
        .from("whatsapp_pedidos")
        .update({
          usuario_id: dados.usuarioId ?? null,
          acao: dados.acao ?? null,
          placa: dados.placa ?? null,
          interpretado_por: dados.interpretadoPor ?? null,
          status: dados.status,
          detalhe: dados.detalhe?.slice(0, 500) ?? null
        })
        .eq("mensagem_id", mensagemId);
      if (error) console.error("[WHATSAPP_CONCLUIR_FAILED]", { mensagemId, code: error.code });
    },

    async buscarUsuarioPorNumero(numero) {
      const { data, error } = await supabase
        .from("usuarios_acesso")
        .select("id, nome, cargo, status")
        .eq("whatsapp_id", numero)
        .maybeSingle();
      if (error) throw new Error(`WHATSAPP_USUARIO_FAILED ${error.code ?? ""}`);
      return data;
    },

    async contarPedidosUltimaHora(usuarioId) {
      const { count, error } = await supabase
        .from("whatsapp_pedidos")
        .select("id", { count: "exact", head: true })
        .eq("usuario_id", usuarioId)
        .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
      if (error) throw new Error(`WHATSAPP_LIMITE_FAILED ${error.code ?? ""}`);
      return (count ?? 0) + 1;
    },

    usuarioAprovado: isApprovedAccessStatus,
    interpretarPorLlm,

    async buscarCarroPorPlaca(placa) {
      const { data, error } = await supabase.from("carros").select("id, placa").eq("placa", placa).limit(1).maybeSingle();
      if (error) throw new Error(`WHATSAPP_CARRO_FAILED ${error.code ?? ""}`);
      return data;
    },

    async listarDocumentos(carroId) {
      const { files } = await listVehicleDocuments(supabase, carroId);
      return files
        .filter((file) => !file.isMissing && (file.previewUrl || file.downloadUrl))
        .map((file) => ({ fileName: file.fileName, url: (file.previewUrl ?? file.downloadUrl)!, sortOrder: file.sortOrder }));
    },

    async listarFotos(carroId) {
      const { cover, photos } = await listVehiclePhotos(supabase, carroId);
      const ordenadas = cover ? [cover, ...photos.filter((photo) => photo.id !== cover.id)] : photos;
      return ordenadas
        .filter((photo) => photo.previewUrl)
        .map((photo) => ({ fileName: photo.fileName, url: photo.previewUrl!, sortOrder: photo.sortOrder }));
    },

    gerarEstoque: extras.gerarEstoque,

    enviar: (para, envio) => enviarWhatsapp(config, para, envio)
  };
}
