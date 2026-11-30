import { buildRequestHeaders } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import { apiFetch, parseEnvelope } from "@/lib/api/http-client";

const ADMIN_API_TIMEOUT_MS = 15_000;

export type AdminAccessUser = {
  id: string;
  auth_user_id: string | null;
  nome: string;
  email: string | null;
  cargo: string;
  status: string;
  foto: string | null;
  obs: string | null;
  /** Número do bot de WhatsApp (só dígitos, com DDI) ou null. */
  whatsapp_id: string | null;
  ultimo_login: string | null;
  aprovado_em: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminAccessLookupOption = {
  code: string;
  name: string;
};

export type AdminUsersPayload = {
  users: AdminAccessUser[];
  lookups: {
    roles: AdminAccessLookupOption[];
    statuses: AdminAccessLookupOption[];
  };
};

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
  return apiFetch(input, init, {
    timeoutMs: ADMIN_API_TIMEOUT_MS,
    timeoutMessage: "Tempo limite excedido ao comunicar com a API de administracao."
  });
}

function parseApi<T>(response: Response): Promise<T> {
  return parseEnvelope<T>(response, { fallbackErrorMessage: "Falha na API administrativa." });
}

export async function fetchAdminUsers(requestAuth: RequestAuth) {
  const response = await fetchWithTimeout("/api/v1/admin/users", {
    cache: "no-store",
    headers: buildRequestHeaders(requestAuth)
  });

  return parseApi<AdminUsersPayload>(response);
}

export async function updateAdminUser(params: {
  id: string;
  requestAuth: RequestAuth;
  updates: {
    nome?: string;
    obs?: string | null;
    cargo?: string;
    status?: string;
    whatsapp_id?: string | null;
  };
}) {
  const response = await fetchWithTimeout(`/api/v1/admin/users/${params.id}`, {
    method: "PATCH",
    headers: buildRequestHeaders(params.requestAuth),
    body: JSON.stringify(params.updates)
  });

  return parseApi<{ user: AdminAccessUser }>(response);
}

export async function sendPasswordRecoveryLink(params: { id: string; requestAuth: RequestAuth }) {
  const response = await fetchWithTimeout(`/api/v1/admin/users/${params.id}/send-recovery`, {
    method: "POST",
    headers: buildRequestHeaders(params.requestAuth)
  });
  return parseApi<{ sent: boolean; email: string }>(response);
}

export async function banAdminUser(params: { id: string; requestAuth: RequestAuth }) {
  const response = await fetchWithTimeout(`/api/v1/admin/users/${params.id}/ban`, {
    method: "POST",
    headers: buildRequestHeaders(params.requestAuth)
  });
  return parseApi<{ banned: boolean; id: string }>(response);
}

export async function deleteAdminUser(params: { id: string; requestAuth: RequestAuth }) {
  const response = await fetchWithTimeout(`/api/v1/admin/users/${params.id}/delete`, {
    method: "DELETE",
    headers: buildRequestHeaders(params.requestAuth)
  });
  return parseApi<{ deleted: boolean; id: string }>(response);
}
