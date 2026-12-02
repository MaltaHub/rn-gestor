import { NextRequest } from "next/server";
import { ApiHttpError } from "@/lib/api/errors";
import { executeAuthorizedApi } from "@/lib/api/execute";
import { apiOk } from "@/lib/api/response";
import { getRelatorio, isRelatorioId } from "@/lib/domain/relatorios/service";

// GET /api/v1/relatorios/:id (repetidos | documentos) -> relatório pronto para a
// impressão compacta, montado com os dados do momento. SECRETARIO+ (documentos
// têm renavam e titular; o VENDEDOR não imprime relatório da loja).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return executeAuthorizedApi(req, "SECRETARIO", async ({ requestId, supabase }) => {
    const { id } = await params;
    if (!isRelatorioId(id)) throw new ApiHttpError(404, "RELATORIO_INEXISTENTE", "Relatório não encontrado.");
    const data = await getRelatorio(supabase, id);
    return apiOk(data, { request_id: requestId });
  });
}
