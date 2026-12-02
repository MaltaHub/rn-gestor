import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActorContext } from "@/lib/api/auth";
import { desconfirmarPrecoAnuncio } from "@/lib/domain/anuncios/pendencias";
import type { DesfazerPendencia } from "@/lib/domain/assistente/tipos";
import { desfazerGuardado, ENVELOPE_ITEM_LABEL } from "@/lib/domain/controle-envelopes/service";
import { formatBRL } from "@/lib/domain/venda-documentos/formato";
import type { Database } from "@/lib/supabase/database.types";

const ORIGEM = "pelo assistente";

/**
 * Desconfirma a pendência: só quem confirmou, em até 24 h e se nada mudou depois. O valor que
 * volta vem do banco (nunca da tela), então não é um atalho para gravar outro preço.
 */
export async function desfazerPendencia(
  { supabase, actor }: { supabase: SupabaseClient<Database>; actor: ActorContext },
  alvo: DesfazerPendencia
): Promise<{ texto: string }> {
  if (alvo.tipo === "pendencia_preco") {
    const { valor } = await desconfirmarPrecoAnuncio({ supabase, actor, anuncioId: alvo.anuncioId, origem: ORIGEM });
    return { texto: valor == null ? "Pendência desconfirmada: ela volta para a lista." : `Pendência desconfirmada: o anúncio voltou para ${formatBRL(valor)}.` };
  }
  await desfazerGuardado(supabase, actor, { carroId: alvo.carroId, item: alvo.item, origem: ORIGEM });
  return { texto: `Pendência desconfirmada: ${ENVELOPE_ITEM_LABEL[alvo.item].toLowerCase()} voltou para a lista.` };
}
