import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import { ApiClientError, parseEnvelope } from "@/lib/api/http-client";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";
import type { CloudWorkbookRecord } from "@/components/playground/domain/cloud-sync";
import type { PlaygroundWorkbook } from "@/components/playground/types";

const CLOUD_TIMEOUT_MS = 30_000;

type RawRecord = { workbook: unknown; revisao: number; updated_at: string } | null;

function toRecord(raw: RawRecord): CloudWorkbookRecord | null {
  return raw ? { workbook: migratePlaygroundWorkbook(raw.workbook), revisao: raw.revisao } : null;
}

export async function fetchCloudWorkbook(requestAuth: RequestAuth): Promise<CloudWorkbookRecord | null> {
  const response = await fetchAuthed("/api/v1/playground/workbook", requestAuth, { cache: "no-store" }, CLOUD_TIMEOUT_MS);
  const data = await parseEnvelope<{ record: RawRecord }>(response, { fallbackErrorMessage: "Falha ao carregar o Playground da nuvem" });
  return toRecord(data.record);
}

export async function saveCloudWorkbook(
  requestAuth: RequestAuth,
  params: { workbook: PlaygroundWorkbook; revisaoBase: number; forcar?: boolean }
): Promise<{ revisao: number }> {
  const response = await fetchAuthed(
    "/api/v1/playground/workbook",
    requestAuth,
    {
      method: "PUT",
      body: JSON.stringify({ workbook: params.workbook, revisao_base: params.revisaoBase, forcar: params.forcar === true })
    },
    CLOUD_TIMEOUT_MS
  );
  return parseEnvelope<{ revisao: number }>(response, { fallbackErrorMessage: "Falha ao salvar o Playground na nuvem" });
}

/** A versao da nuvem que venceu a corrida (vem no 409). */
export function conflictRecord(error: unknown): CloudWorkbookRecord | null {
  if (!(error instanceof ApiClientError) || error.status !== 409) return null;
  const details = error.details as { atual?: RawRecord } | undefined;
  return toRecord(details?.atual ?? null);
}
