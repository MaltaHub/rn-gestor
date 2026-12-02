import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import { parseEnvelope } from "@/lib/api/http-client";
import type { PainelAdmin } from "@/lib/domain/painel/service";

const ROTA = "/api/v1/admin/painel";

export async function fetchPainel(auth: RequestAuth): Promise<PainelAdmin> {
  return parseEnvelope<PainelAdmin>(await fetchAuthed(ROTA, auth, { cache: "no-store" }));
}

export async function decidirPedido(auth: RequestAuth, id: string, aprovar: boolean): Promise<{ texto: string }> {
  return parseEnvelope<{ texto: string }>(await fetchAuthed(`${ROTA}/revisoes/${id}`, auth, { method: "POST", body: JSON.stringify({ aprovar }) }));
}
