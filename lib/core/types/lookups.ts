export type LookupItem = {
  code: string;
  name: string;
};

export type LookupsPayload = {
  user_roles: LookupItem[];
  user_statuses: LookupItem[];
  sale_statuses: LookupItem[];
  announcement_statuses: LookupItem[];
  locations: LookupItem[];
  vehicle_states: LookupItem[];
  // Canais de origem do cliente na venda (instagram, lead, indicacao, etc.).
  canais_cliente: LookupItem[];
  // Situacao do CRLV (documentos.estado_transferencia): AGUARDANDO | BRANCO | VIRADO.
  estados_transferencia: LookupItem[];
  // documentos.envelope e documentos.origem (opções do form vêm do banco).
  estados_envelope: LookupItem[];
  origens_veiculo: LookupItem[];
  // Lista de usuarios aprovados com auth_user_id, usada para seletor de
  // vendedor no dialog de venda. code = auth_user_id, name = nome.
  usuarios: LookupItem[];
};

export const EMPTY_LOOKUPS: LookupsPayload = {
  user_roles: [],
  user_statuses: [],
  sale_statuses: [],
  announcement_statuses: [],
  locations: [],
  vehicle_states: [],
  canais_cliente: [],
  estados_transferencia: [],
  estados_envelope: [],
  origens_veiculo: [],
  usuarios: []
};
