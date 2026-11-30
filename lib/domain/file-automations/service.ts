import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiHttpError } from "@/lib/api/errors";
import type { ActorContext } from "@/lib/api/auth";
import { toFolderSlug } from "@/lib/files/shared";
import { buildVehicleLabel, carColorLabel } from "@/lib/files/vehicle-label";
import {
  DEFAULT_FILE_AUTOMATION_RULES,
  isSoldByRules,
  parseFileAutomationRules,
  planVehicleDelete,
  planVehicleFolders,
  renderDisplayTemplate,
  type FileAutomationRules
} from "@/lib/domain/file-automations/rules";
import { detectInconsistencies } from "@/lib/domain/file-automations/inconsistencies";
import type { Database, Json } from "@/lib/supabase/database.types";

type FileAutomationSupabase = SupabaseClient<Database>;
type FolderRow = Database["public"]["Tables"]["arquivos_pastas"]["Row"];
type FileAutomationConfigRow = Database["public"]["Tables"]["arquivo_automacao_config"]["Row"];
type FileAutomationFolderRow = Database["public"]["Tables"]["arquivo_automacao_folders"]["Row"];

export const FILE_AUTOMATION_REPOSITORY_KEYS = [
  "vehicle_photos_active",
  "vehicle_photos_sold",
  "vehicle_documents_active",
  "vehicle_documents_archive"
] as const;

export const FILE_AUTOMATION_FOLDER_KEYS = ["vehicle_photos", "vehicle_documents"] as const;

export const VEHICLE_FOLDER_DISPLAY_FIELDS = ["placa", "chassi", "modelo", "id"] as const;

export type FileAutomationRepositoryKey = (typeof FILE_AUTOMATION_REPOSITORY_KEYS)[number];
export type FileAutomationFolderKey = (typeof FILE_AUTOMATION_FOLDER_KEYS)[number];
export type VehicleFolderDisplayField = (typeof VEHICLE_FOLDER_DISPLAY_FIELDS)[number];

export type FileAutomationSettings = {
  displayField: VehicleFolderDisplayField;
  repositories: Record<FileAutomationRepositoryKey, string>;
  configs: Array<{
    automationKey: FileAutomationRepositoryKey;
    repositoryFolderId: string;
    displayField: VehicleFolderDisplayField;
    enabled: boolean;
    updatedAt: string;
  }>;
  rules: FileAutomationRules;
  /** Estados de venda existentes nos carros (sugestoes p/ "conta como vendido"). */
  knownSaleStates: string[];
};

export type FolderAutomationVehicle = {
  id: string;
  placa: string | null;
  label: string;
  coverFileId: string | null;
};

export type FolderAutomationInfo = {
  automationKey: FileAutomationFolderKey | null;
  automationRepositoryKey: FileAutomationRepositoryKey | null;
  managedCarroId: string | null;
  /** Pasta de documentos com reparse automatico pausado (botao "Automatizar"). */
  isAutomationPaused: boolean;
  /** Nome resolvido pelo veiculo (placa/modelo...); null = usa o nome fisico. */
  displayName: string | null;
  vehicle: FolderAutomationVehicle | null;
};

type VehicleAutomationRow = {
  id: string;
  placa: string | null;
  chassi: string | null;
  estado_venda: string | null;
  em_estoque: boolean | null;
  data_venda: string | null;
  tirou_fotos?: boolean | null;
  ano_mod?: number | null;
  ano_fab?: number | null;
  hodometro?: number | null;
  cor?: string | null;
  foto_capa_id?: string | null;
  modelos?: { modelo?: string | null } | Array<{ modelo?: string | null }> | null;
};

const DEFAULT_DISPLAY_FIELD: VehicleFolderDisplayField = "placa";

function isRepositoryKey(value: string): value is FileAutomationRepositoryKey {
  return FILE_AUTOMATION_REPOSITORY_KEYS.includes(value as FileAutomationRepositoryKey);
}

function isFolderAutomationKey(value: string): value is FileAutomationFolderKey {
  return FILE_AUTOMATION_FOLDER_KEYS.includes(value as FileAutomationFolderKey);
}

export function isVehicleFolderDisplayField(value: string): value is VehicleFolderDisplayField {
  return VEHICLE_FOLDER_DISPLAY_FIELDS.includes(value as VehicleFolderDisplayField);
}

function normalizeDisplayField(value: string | null | undefined): VehicleFolderDisplayField {
  return value && isVehicleFolderDisplayField(value) ? value : DEFAULT_DISPLAY_FIELD;
}

function resolveModeloName(row: VehicleAutomationRow) {
  const modelos = row.modelos;
  if (Array.isArray(modelos)) {
    return modelos[0]?.modelo ?? null;
  }

  return modelos?.modelo ?? null;
}

function readSnapshotLabel(snapshot: Json) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const label = snapshot.displayLabel;
  return typeof label === "string" && label.trim() ? label.trim() : null;
}

export function resolveVehicleFolderDisplayName(
  row: VehicleAutomationRow,
  displayField: VehicleFolderDisplayField,
  displayTemplate?: string | null
) {
  const template = displayTemplate?.trim();
  if (template) {
    const rendered = renderDisplayTemplate(template, {
      id: row.id,
      placa: row.placa,
      chassi: row.chassi,
      modelo: resolveModeloName(row),
      ano: row.ano_mod ?? row.ano_fab ?? null,
      cor: carColorLabel(row.cor)
    });
    if (rendered) return rendered;
  }

  const fieldValue =
    displayField === "modelo"
      ? resolveModeloName(row)
      : displayField === "id"
        ? row.id
        : row[displayField];

  const label = String(fieldValue ?? "").trim();
  if (label) return label;

  return row.placa?.trim() || row.chassi?.trim() || row.id;
}

function buildVehicleSnapshot(
  row: VehicleAutomationRow,
  displayField: VehicleFolderDisplayField,
  displayTemplate?: string | null
): Json {
  return {
    id: row.id,
    placa: row.placa,
    chassi: row.chassi,
    modelo: resolveModeloName(row),
    displayField,
    displayLabel: resolveVehicleFolderDisplayName(row, displayField, displayTemplate)
  } satisfies Record<string, Json>;
}

/** Regra padrao (so "VENDIDO"); a regra efetiva vem de `loadFileAutomationRules`. */
export function isVehicleSoldByEstadoVenda(estadoVenda: string | null | undefined) {
  return isSoldByRules(DEFAULT_FILE_AUTOMATION_RULES, estadoVenda);
}

// ------------------------------------------------------------- regras

const RULES_CACHE_MS = 15_000;
let rulesCache: { value: FileAutomationRules; expiresAt: number } | null = null;

function isMissingRelationError(error: { code?: string } | null) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/**
 * Regras efetivas (cache curto: o reconcile chama por veiculo). Falha de
 * leitura PROPAGA — aplicar o padrao por engano poderia mover pastas contra a
 * regra configurada. So a tabela inexistente (antes da migration) cai no padrao.
 */
export async function loadFileAutomationRules(supabase: FileAutomationSupabase): Promise<FileAutomationRules> {
  if (rulesCache && rulesCache.expiresAt > Date.now()) return rulesCache.value;
  const { data, error } = await supabase.from("arquivo_automacao_regras").select("regras").eq("id", 1).maybeSingle();
  if (error && !isMissingRelationError(error)) {
    console.error("[FILE_AUTOMATION_RULES_READ_FAILED]", { error });
    throw new ApiHttpError(500, "FILE_AUTOMATION_RULES_READ_FAILED", "Falha ao carregar regras de automacao.");
  }
  const value = parseFileAutomationRules(data?.regras ?? null);
  rulesCache = { value, expiresAt: Date.now() + RULES_CACHE_MS };
  return value;
}

async function saveFileAutomationRules(supabase: FileAutomationSupabase, actor: ActorContext, rules: FileAutomationRules) {
  const value = parseFileAutomationRules(rules);
  const { error } = await supabase
    .from("arquivo_automacao_regras")
    .upsert({ id: 1, regras: value as unknown as Json, updated_at: new Date().toISOString(), updated_by: actor.userId });
  if (error) {
    console.error("[FILE_AUTOMATION_RULES_UPDATE_FAILED]", { error });
    throw new ApiHttpError(400, "FILE_AUTOMATION_RULES_UPDATE_FAILED", "Falha ao salvar regras de automacao.");
  }
  rulesCache = null;
}

async function loadKnownSaleStates(supabase: FileAutomationSupabase) {
  const { data, error } = await supabase.from("carros").select("estado_venda");
  if (error) return [];
  return Array.from(new Set((data ?? []).map((row) => String(row.estado_venda ?? "").trim()).filter(Boolean))).sort();
}

async function listFolderRows(supabase: FileAutomationSupabase) {
  const { data, error } = await supabase.from("arquivos_pastas").select("*");

  if (error) {
    throw new ApiHttpError(500, "FILES_FOLDER_LIST_FAILED", "Falha ao listar pastas.", error);
  }

  return data ?? [];
}

async function getFolderRow(supabase: FileAutomationSupabase, folderId: string) {
  const { data, error } = await supabase.from("arquivos_pastas").select("*").eq("id", folderId).maybeSingle();

  if (error) {
    throw new ApiHttpError(500, "FILES_FOLDER_READ_FAILED", "Falha ao carregar pasta.", error);
  }

  return data;
}

async function listFolderSubtreeRows(supabase: FileAutomationSupabase, rootFolderId: string) {
  const folders = await listFolderRows(supabase);
  const childrenByParent = new Map<string, FolderRow[]>();

  for (const folder of folders) {
    if (!folder.parent_folder_id) continue;
    const children = childrenByParent.get(folder.parent_folder_id) ?? [];
    children.push(folder);
    childrenByParent.set(folder.parent_folder_id, children);
  }

  const root = folders.find((folder) => folder.id === rootFolderId);
  if (!root) return [];

  const subtree: FolderRow[] = [];
  const stack = [root];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    subtree.push(current);
    stack.push(...(childrenByParent.get(current.id) ?? []));
  }

  return subtree;
}

async function countFilesInFolderSubtree(supabase: FileAutomationSupabase, folderId: string) {
  const folders = await listFolderSubtreeRows(supabase, folderId);
  const folderIds = folders.map((folder) => folder.id);
  if (folderIds.length === 0) return 0;

  const { count, error } = await supabase
    .from("arquivos_arquivos")
    .select("id", { count: "exact", head: true })
    .in("pasta_id", folderIds);

  if (error) {
    throw new ApiHttpError(500, "FILES_COUNT_FAILED", "Falha ao contar arquivos da pasta.", error);
  }

  return count ?? 0;
}

async function loadConfigRows(supabase: FileAutomationSupabase) {
  const { data, error } = await supabase.from("arquivo_automacao_config").select("*").order("automation_key");

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_CONFIG_READ_FAILED", "Falha ao carregar configuracao de automacoes.", error);
  }

  return (data ?? []).filter((row): row is FileAutomationConfigRow => isRepositoryKey(row.automation_key));
}

function configMapFromRows(rows: FileAutomationConfigRow[]) {
  const map = new Map<FileAutomationRepositoryKey, FileAutomationConfigRow>();

  for (const row of rows) {
    if (isRepositoryKey(row.automation_key)) {
      map.set(row.automation_key, row);
    }
  }

  return map;
}

async function loadConfigMap(supabase: FileAutomationSupabase) {
  const rows = await loadConfigRows(supabase);
  const map = configMapFromRows(rows);
  const missing = FILE_AUTOMATION_REPOSITORY_KEYS.filter((key) => !map.has(key));

  if (missing.length > 0) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_CONFIG_INCOMPLETE", "Configuracao de automacoes incompleta.", { missing });
  }

  return map;
}

function getConfig(map: Map<FileAutomationRepositoryKey, FileAutomationConfigRow>, key: FileAutomationRepositoryKey) {
  const config = map.get(key);
  if (!config) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_CONFIG_MISSING", "Configuracao de automacao ausente.", { key });
  }

  return config;
}

function getPrimaryDisplayField(configs: FileAutomationConfigRow[]) {
  return normalizeDisplayField(configs.find((config) => config.display_field)?.display_field);
}

export async function getFileAutomationSettings(supabase: FileAutomationSupabase): Promise<FileAutomationSettings> {
  const [configs, rules, knownSaleStates] = await Promise.all([
    loadConfigRows(supabase),
    loadFileAutomationRules(supabase),
    loadKnownSaleStates(supabase)
  ]);
  const map = configMapFromRows(configs);
  const displayField = getPrimaryDisplayField(configs);

  const repositories = FILE_AUTOMATION_REPOSITORY_KEYS.reduce(
    (acc, key) => {
      acc[key] = map.get(key)?.repository_folder_id ?? "";
      return acc;
    },
    {} as Record<FileAutomationRepositoryKey, string>
  );

  return {
    displayField,
    repositories,
    configs: FILE_AUTOMATION_REPOSITORY_KEYS.map((key) => {
      const config = map.get(key);
      return {
        automationKey: key,
        repositoryFolderId: config?.repository_folder_id ?? "",
        displayField: normalizeDisplayField(config?.display_field),
        enabled: config?.enabled ?? true,
        updatedAt: config?.updated_at ?? ""
      };
    }),
    rules,
    knownSaleStates
  };
}

async function assertFolderExistsAndCanBeRepository(supabase: FileAutomationSupabase, folderId: string) {
  const folder = await getFolderRow(supabase, folderId);
  if (!folder) {
    throw new ApiHttpError(404, "FILES_FOLDER_NOT_FOUND", "Pasta de automacao nao encontrada.", { folderId });
  }

  if (folder.parent_folder_id) {
    throw new ApiHttpError(400, "FILE_AUTOMATION_REPOSITORY_MUST_BE_ROOT", "Selecione uma pasta raiz para repositorio de automacao.", {
      folderId,
      parentFolderId: folder.parent_folder_id
    });
  }

  const { data: managedFolder, error } = await supabase
    .from("arquivo_automacao_folders")
    .select("id, automation_key, carro_id")
    .eq("folder_id", folderId)
    .maybeSingle();

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_LOOKUP_FAILED", "Falha ao validar pasta gerenciada.", error);
  }

  if (managedFolder) {
    throw new ApiHttpError(409, "FILE_AUTOMATION_REPOSITORY_MANAGED_FOLDER", "Uma pasta de veiculo nao pode ser repositorio de automacao.", {
      folderId,
      automationKey: managedFolder.automation_key,
      carroId: managedFolder.carro_id
    });
  }

  return folder;
}

export async function updateFileAutomationSettings(input: {
  supabase: FileAutomationSupabase;
  actor: ActorContext;
  displayField: string;
  repositories: Partial<Record<FileAutomationRepositoryKey, string>>;
  rules?: FileAutomationRules;
}) {
  const displayField = normalizeDisplayField(input.displayField);
  const current = await getFileAutomationSettings(input.supabase);
  if (input.rules) await saveFileAutomationRules(input.supabase, input.actor, input.rules);

  const nextRepositories = {
    ...current.repositories,
    ...input.repositories
  };

  for (const key of FILE_AUTOMATION_REPOSITORY_KEYS) {
    const folderId = nextRepositories[key]?.trim();
    if (!folderId) {
      throw new ApiHttpError(400, "FILE_AUTOMATION_REPOSITORY_REQUIRED", "Selecione todas as pastas de automacao.", { key });
    }

    await assertFolderExistsAndCanBeRepository(input.supabase, folderId);
  }

  for (const key of FILE_AUTOMATION_REPOSITORY_KEYS) {
    const { error } = await input.supabase
      .from("arquivo_automacao_config")
      .update({
        repository_folder_id: nextRepositories[key],
        display_field: displayField,
        updated_at: new Date().toISOString(),
        updated_by: input.actor.userId
      })
      .eq("automation_key", key);

    if (error) {
      throw new ApiHttpError(400, "FILE_AUTOMATION_CONFIG_UPDATE_FAILED", "Falha ao salvar configuracao de automacoes.", error);
    }
  }

  return getFileAutomationSettings(input.supabase);
}

async function loadAutomationFolderRows(supabase: FileAutomationSupabase) {
  const { data, error } = await supabase.from("arquivo_automacao_folders").select("*");

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_READ_FAILED", "Falha ao carregar pastas gerenciadas.", error);
  }

  return (data ?? []).filter((row): row is FileAutomationFolderRow => isFolderAutomationKey(row.automation_key));
}

const VEHICLE_ID_CHUNK = 150;

async function loadVehicleRowsById(supabase: FileAutomationSupabase, carroIds: string[]) {
  const ids = Array.from(new Set(carroIds));
  const result = new Map<string, VehicleAutomationRow>();
  if (ids.length === 0) return result;

  // Em lotes: `.in()` vira querystring e centenas de UUIDs estouram a URL.
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += VEHICLE_ID_CHUNK) {
    chunks.push(ids.slice(index, index + VEHICLE_ID_CHUNK));
  }

  const responses = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("carros")
        .select(
          "id, placa, chassi, estado_venda, em_estoque, data_venda, tirou_fotos, ano_mod, ano_fab, hodometro, cor, foto_capa_id, modelos(modelo)"
        )
        .in("id", chunk)
    )
  );

  for (const { data, error } of responses) {
    if (error) {
      throw new ApiHttpError(500, "CARROS_LIST_FAILED", "Falha ao carregar veiculos das pastas.", error);
    }
    for (const row of data ?? []) {
      result.set(row.id, row as VehicleAutomationRow);
    }
  }

  return result;
}

function displayFieldForManagedFolder(configs: Map<FileAutomationRepositoryKey, FileAutomationConfigRow>, automationKey: FileAutomationFolderKey) {
  const configKey = automationKey === "vehicle_photos" ? "vehicle_photos_active" : "vehicle_documents_active";
  return normalizeDisplayField(configs.get(configKey)?.display_field);
}

function blankAutomationInfo(): FolderAutomationInfo {
  return {
    automationKey: null,
    automationRepositoryKey: null,
    managedCarroId: null,
    isAutomationPaused: false,
    displayName: null,
    vehicle: null
  };
}

/**
 * Metadados de automacao de toda pasta que tem algum (repositorio ou pasta
 * gerenciada de veiculo) em leituras fixas — independe do total de pastas.
 * Base do indice do explorer.
 */
export async function loadFolderAutomationIndex(
  supabase: FileAutomationSupabase
): Promise<Map<string, FolderAutomationInfo>> {
  const [configs, mappings, rules] = await Promise.all([
    loadConfigRows(supabase),
    loadAutomationFolderRows(supabase),
    loadFileAutomationRules(supabase)
  ]);
  const configMap = configMapFromRows(configs);
  const cars = await loadVehicleRowsById(
    supabase,
    mappings.map((mapping) => mapping.carro_id).filter((id): id is string => Boolean(id))
  );

  const result = new Map<string, FolderAutomationInfo>();

  for (const config of configs) {
    if (!isRepositoryKey(config.automation_key)) continue;
    const entry = result.get(config.repository_folder_id) ?? blankAutomationInfo();
    entry.automationRepositoryKey = config.automation_key;
    result.set(config.repository_folder_id, entry);
  }

  for (const mapping of mappings) {
    if (!isFolderAutomationKey(mapping.automation_key)) continue;
    const entry = result.get(mapping.folder_id) ?? blankAutomationInfo();
    const car = mapping.carro_id ? cars.get(mapping.carro_id) : null;

    entry.automationKey = mapping.automation_key;
    entry.managedCarroId = mapping.carro_id ?? null;
    entry.isAutomationPaused = mapping.automation_paused ?? false;
    entry.displayName = car
      ? resolveVehicleFolderDisplayName(car, displayFieldForManagedFolder(configMap, mapping.automation_key), rules.displayTemplate)
      : readSnapshotLabel(mapping.entity_snapshot);
    entry.vehicle = car
      ? {
          id: car.id,
          placa: car.placa,
          label: buildVehicleLabel({
            placa: car.placa,
            modelo: resolveModeloName(car),
            ano_mod: car.ano_mod,
            ano_fab: car.ano_fab,
            hodometro: car.hodometro,
            cor: car.cor
          }),
          coverFileId: car.foto_capa_id ?? null
        }
      : null;
    result.set(mapping.folder_id, entry);
  }

  return result;
}

/**
 * Liga/desliga ("Automatizar") o reparse automatico de documentos de uma pasta
 * de veiculo gerenciada. So vale para pastas vehicle_documents (sao as unicas
 * que alimentam o parser de documentos). Pausar preserva a edicao manual; ao
 * reativar, o proximo upload/alteracao de arquivo re-sincroniza.
 */
export async function setManagedFolderAutomationPaused(input: {
  supabase: FileAutomationSupabase;
  folderId: string;
  paused: boolean;
}): Promise<{ folderId: string; paused: boolean; carroId: string | null }> {
  const { data: mapping, error: readError } = await input.supabase
    .from("arquivo_automacao_folders")
    .select("id, automation_key, carro_id")
    .eq("folder_id", input.folderId)
    .maybeSingle();

  if (readError) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_READ_FAILED", "Falha ao carregar pasta gerenciada.", readError);
  }

  if (!mapping || mapping.automation_key !== "vehicle_documents") {
    throw new ApiHttpError(
      404,
      "FILE_AUTOMATION_FOLDER_NOT_MANAGED",
      "Esta pasta nao e uma pasta de documentos automatizada.",
      { folderId: input.folderId }
    );
  }

  const { error: updateError } = await input.supabase
    .from("arquivo_automacao_folders")
    .update({ automation_paused: input.paused, updated_at: new Date().toISOString() })
    .eq("id", mapping.id);

  if (updateError) {
    throw new ApiHttpError(400, "FILE_AUTOMATION_PAUSE_FAILED", "Falha ao atualizar automacao da pasta.", updateError);
  }

  return { folderId: input.folderId, paused: input.paused, carroId: mapping.carro_id };
}

async function loadVehicleRowOrThrow(supabase: FileAutomationSupabase, carroId: string) {
  const { data, error } = await supabase
    .from("carros")
    .select("id, placa, chassi, estado_venda, em_estoque, data_venda, tirou_fotos, ano_mod, ano_fab, cor, modelos(modelo)")
    .eq("id", carroId)
    .maybeSingle();

  if (error) {
    throw new ApiHttpError(500, "CARRO_READ_FAILED", "Falha ao carregar veiculo para automacao de arquivos.", error);
  }

  if (!data) {
    throw new ApiHttpError(404, "NOT_FOUND", "Veiculo nao encontrado para automacao de arquivos.", { carroId });
  }

  return data as VehicleAutomationRow;
}

/** Id da pasta gerenciada (fotos/documentos) de um veículo, ou null se não houver. */
export async function findVehicleManagedFolderId(
  supabase: FileAutomationSupabase,
  automationKey: FileAutomationFolderKey,
  carroId: string
): Promise<string | null> {
  const folder = await findActiveManagedFolder(supabase, automationKey, carroId);
  return folder?.folder_id ?? null;
}

async function findActiveManagedFolder(supabase: FileAutomationSupabase, automationKey: FileAutomationFolderKey, carroId: string) {
  const { data, error } = await supabase
    .from("arquivo_automacao_folders")
    .select("*")
    .eq("automation_key", automationKey)
    .eq("carro_id", carroId)
    .maybeSingle();

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_READ_FAILED", "Falha ao carregar pasta gerenciada.", error);
  }

  return data as FileAutomationFolderRow | null;
}

async function deleteAutomationMapping(supabase: FileAutomationSupabase, mappingId: string) {
  const { error } = await supabase.from("arquivo_automacao_folders").delete().eq("id", mappingId);
  if (error) {
    throw new ApiHttpError(400, "FILE_AUTOMATION_MAPPING_DELETE_FAILED", "Falha ao remover vinculo de automacao.", error);
  }
}

async function deleteFolderRow(supabase: FileAutomationSupabase, folderId: string) {
  const { error } = await supabase.from("arquivos_pastas").delete().eq("id", folderId);
  if (error) {
    throw new ApiHttpError(400, "FILES_FOLDER_DELETE_FAILED", "Falha ao excluir pasta gerenciada.", error);
  }
}

async function findFolderByParentAndSlug(supabase: FileAutomationSupabase, parentFolderId: string, slug: string) {
  const { data, error } = await supabase
    .from("arquivos_pastas")
    .select("*")
    .eq("parent_folder_id", parentFolderId)
    .eq("nome_slug", slug)
    .maybeSingle();

  if (error) {
    throw new ApiHttpError(500, "FILES_FOLDER_LOOKUP_FAILED", "Falha ao procurar pasta de veiculo.", error);
  }

  return data;
}

async function createManagedFolder(input: {
  supabase: FileAutomationSupabase;
  automationKey: FileAutomationFolderKey;
  car: VehicleAutomationRow;
  repositoryFolderId: string;
  displayField: VehicleFolderDisplayField;
  displayTemplate?: string | null;
}) {
  const slug = toFolderSlug(input.car.id);
  const existingFolder = await findFolderByParentAndSlug(input.supabase, input.repositoryFolderId, slug);
  const folder = existingFolder
    ? existingFolder
    : await (async () => {
        const { data, error } = await input.supabase
          .from("arquivos_pastas")
          .insert({
            nome: input.car.id,
            nome_slug: slug,
            descricao: null,
            parent_folder_id: input.repositoryFolderId
          })
          .select("*")
          .single();

        if (error) {
          throw new ApiHttpError(400, "FILES_FOLDER_CREATE_FAILED", "Falha ao criar pasta do veiculo.", error);
        }

        return data;
      })();

  const { error } = await input.supabase.from("arquivo_automacao_folders").insert({
    automation_key: input.automationKey,
    folder_id: folder.id,
    carro_id: input.car.id,
    entity_snapshot: buildVehicleSnapshot(input.car, input.displayField, input.displayTemplate),
    archived_at: null
  });

  if (error) {
    throw new ApiHttpError(400, "FILE_AUTOMATION_MAPPING_CREATE_FAILED", "Falha ao vincular pasta do veiculo.", error);
  }

  return folder.id;
}

async function ensureManagedFolder(input: {
  supabase: FileAutomationSupabase;
  automationKey: FileAutomationFolderKey;
  car: VehicleAutomationRow;
  repositoryFolderId: string;
  displayField: VehicleFolderDisplayField;
  displayTemplate?: string | null;
  createIfMissing: boolean;
}) {
  const slug = toFolderSlug(input.car.id);
  const mapping = await findActiveManagedFolder(input.supabase, input.automationKey, input.car.id);

  if (mapping) {
    const folder = await getFolderRow(input.supabase, mapping.folder_id);
    if (!folder) {
      await deleteAutomationMapping(input.supabase, mapping.id);
      return input.createIfMissing ? createManagedFolder(input) : null;
    }

    const patch: Partial<Database["public"]["Tables"]["arquivos_pastas"]["Update"]> = {};
    if (folder.parent_folder_id !== input.repositoryFolderId) patch.parent_folder_id = input.repositoryFolderId;
    if (folder.nome !== input.car.id) patch.nome = input.car.id;
    if (folder.nome_slug !== slug) patch.nome_slug = slug;

    if (Object.keys(patch).length > 0) {
      const { error } = await input.supabase.from("arquivos_pastas").update(patch).eq("id", folder.id);
      if (error) {
        throw new ApiHttpError(400, "FILES_FOLDER_UPDATE_FAILED", "Falha ao atualizar pasta gerenciada.", error);
      }
    }

    const { error } = await input.supabase
      .from("arquivo_automacao_folders")
      .update({
        entity_snapshot: buildVehicleSnapshot(input.car, input.displayField, input.displayTemplate),
        archived_at: null
      })
      .eq("id", mapping.id);

    if (error) {
      throw new ApiHttpError(400, "FILE_AUTOMATION_MAPPING_UPDATE_FAILED", "Falha ao atualizar vinculo de automacao.", error);
    }

    return folder.id;
  }

  return input.createIfMissing ? createManagedFolder(input) : null;
}

async function deleteEmptyManagedFolderOrKeepSnapshot(input: {
  supabase: FileAutomationSupabase;
  mapping: FileAutomationFolderRow;
  car: VehicleAutomationRow;
  displayField: VehicleFolderDisplayField;
  displayTemplate?: string | null;
}) {
  const fileCount = await countFilesInFolderSubtree(input.supabase, input.mapping.folder_id);
  if (fileCount === 0) {
    await deleteFolderRow(input.supabase, input.mapping.folder_id);
    return { kept: false, fileCount };
  }

  const { error } = await input.supabase
    .from("arquivo_automacao_folders")
    .update({
      entity_snapshot: buildVehicleSnapshot(input.car, input.displayField, input.displayTemplate)
    })
    .eq("id", input.mapping.id);

  if (error) {
    throw new ApiHttpError(400, "FILE_AUTOMATION_MAPPING_UPDATE_FAILED", "Falha ao preservar metadados da pasta.", error);
  }

  return { kept: true, fileCount };
}

export async function syncTemFotosForCar(supabase: FileAutomationSupabase, carroId: string) {
  const mapping = await findActiveManagedFolder(supabase, "vehicle_photos", carroId);
  const hasPhotos = mapping ? (await countFilesInFolderSubtree(supabase, mapping.folder_id)) > 0 : false;

  const { data: current, error: readError } = await supabase
    .from("carros")
    .select("tirou_fotos, foto_capa_id")
    .eq("id", carroId)
    .maybeSingle();
  if (readError) {
    throw new ApiHttpError(500, "CARRO_READ_FAILED", "Falha ao ler tirou_fotos do veiculo.", readError);
  }

  if (!current) return hasPhotos;

  // Capa automatica: a PRIMEIRA foto da galeria (sort_order) vira foto_capa_id
  // quando o carro nao tem capa valida (nula ou apontando para arquivo que saiu
  // da pasta). Uma capa escolhida manualmente e valida nunca e sobrescrita.
  const rules = await loadFileAutomationRules(supabase);
  let nextFotoCapaId: string | null = current.foto_capa_id ?? null;
  if (!mapping || !hasPhotos) {
    nextFotoCapaId = null;
  } else {
    const { data: imagens, error: imagensError } = await supabase
      .from("arquivos_arquivos")
      .select("id, mime_type")
      .eq("pasta_id", mapping.folder_id)
      .like("mime_type", "image/%")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (imagensError) {
      throw new ApiHttpError(500, "FILES_LIST_FAILED", "Falha ao listar fotos do veiculo.", imagensError);
    }
    const ids = (imagens ?? []).map((file) => file.id);
    const capaValida = nextFotoCapaId != null && ids.includes(nextFotoCapaId);
    if (!capaValida) {
      // autoCover desligado: capa invalida e so limpa, nunca escolhida sozinha.
      nextFotoCapaId = rules.photos.autoCover ? (ids[0] ?? null) : null;
    }
  }

  const patch: { tirou_fotos?: boolean; foto_capa_id?: string | null } = {};
  if (current.tirou_fotos !== hasPhotos) patch.tirou_fotos = hasPhotos;
  if ((current.foto_capa_id ?? null) !== nextFotoCapaId) patch.foto_capa_id = nextFotoCapaId;

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from("carros").update(patch).eq("id", carroId);
    if (error) {
      throw new ApiHttpError(400, "CARRO_UPDATE_FAILED", "Falha ao sincronizar fotos do veiculo.", error);
    }
  }

  return hasPhotos;
}

export async function ensureVehicleFileAutomations(supabase: FileAutomationSupabase, carroId: string) {
  const [car, configs, rules] = await Promise.all([
    loadVehicleRowOrThrow(supabase, carroId),
    loadConfigMap(supabase),
    loadFileAutomationRules(supabase)
  ]);
  const displayField = normalizeDisplayField(getConfig(configs, "vehicle_photos_active").display_field);
  const displayTemplate = rules.displayTemplate;
  const sold = isSoldByRules(rules, car.estado_venda);

  const photosMapping = await findActiveManagedFolder(supabase, "vehicle_photos", car.id);
  // So a decisao "vendido + pasta vazia" precisa da contagem.
  const photosFileCount = photosMapping && sold ? await countFilesInFolderSubtree(supabase, photosMapping.folder_id) : 0;
  const plan = planVehicleFolders(rules, { sold, photos: { exists: Boolean(photosMapping), fileCount: photosFileCount } });

  if (plan.documents.action === "ensure") {
    await ensureManagedFolder({
      supabase,
      automationKey: "vehicle_documents",
      car,
      repositoryFolderId: getConfig(
        configs,
        plan.documents.repository === "sold" ? "vehicle_documents_archive" : "vehicle_documents_active"
      ).repository_folder_id,
      displayField,
      displayTemplate,
      createIfMissing: plan.documents.createIfMissing
    });
  }

  if (plan.photos.action === "ensure") {
    await ensureManagedFolder({
      supabase,
      automationKey: "vehicle_photos",
      car,
      repositoryFolderId: getConfig(
        configs,
        plan.photos.repository === "sold" ? "vehicle_photos_sold" : "vehicle_photos_active"
      ).repository_folder_id,
      displayField,
      displayTemplate,
      createIfMissing: plan.photos.createIfMissing
    });
  } else if (plan.photos.action === "delete" && photosMapping) {
    await deleteFolderRow(supabase, photosMapping.folder_id);
  }

  return syncTemFotosForCar(supabase, car.id);
}

export async function handleVehicleBeforeDeleteFileAutomations(supabase: FileAutomationSupabase, carroId: string) {
  const [car, configs, rules] = await Promise.all([
    loadVehicleRowOrThrow(supabase, carroId),
    loadConfigMap(supabase),
    loadFileAutomationRules(supabase)
  ]);
  const displayField = normalizeDisplayField(getConfig(configs, "vehicle_documents_active").display_field);
  const displayTemplate = rules.displayTemplate;

  const [docsMapping, photosMapping] = await Promise.all([
    findActiveManagedFolder(supabase, "vehicle_documents", carroId),
    findActiveManagedFolder(supabase, "vehicle_photos", carroId)
  ]);
  const [docsCount, photosCount] = await Promise.all([
    docsMapping ? countFilesInFolderSubtree(supabase, docsMapping.folder_id) : Promise.resolve(0),
    photosMapping ? countFilesInFolderSubtree(supabase, photosMapping.folder_id) : Promise.resolve(0)
  ]);
  const plan = planVehicleDelete(rules, {
    documents: { exists: Boolean(docsMapping), fileCount: docsCount },
    photos: { exists: Boolean(photosMapping), fileCount: photosCount }
  });

  if (docsMapping && plan.documents === "delete") {
    await deleteFolderRow(supabase, docsMapping.folder_id);
  } else if (docsMapping && (plan.documents === "archive" || plan.documents === "detach")) {
    if (plan.documents === "archive") {
      const { error: folderError } = await supabase
        .from("arquivos_pastas")
        .update({ parent_folder_id: getConfig(configs, "vehicle_documents_archive").repository_folder_id })
        .eq("id", docsMapping.folder_id);
      if (folderError) {
        throw new ApiHttpError(400, "FILES_FOLDER_UPDATE_FAILED", "Falha ao arquivar pasta de documentos.", folderError);
      }
    }

    const { error: mappingError } = await supabase
      .from("arquivo_automacao_folders")
      .update({
        carro_id: null,
        entity_snapshot: buildVehicleSnapshot(car, displayField, displayTemplate),
        archived_at: new Date().toISOString()
      })
      .eq("id", docsMapping.id);
    if (mappingError) {
      throw new ApiHttpError(400, "FILE_AUTOMATION_MAPPING_UPDATE_FAILED", "Falha ao arquivar vinculo de documentos.", mappingError);
    }
  }

  if (!photosMapping || plan.photos === "none") return;

  if (plan.photos === "move_to_sold") {
    const { error } = await supabase
      .from("arquivos_pastas")
      .update({ parent_folder_id: getConfig(configs, "vehicle_photos_sold").repository_folder_id })
      .eq("id", photosMapping.folder_id);
    if (error) {
      throw new ApiHttpError(400, "FILES_FOLDER_UPDATE_FAILED", "Falha ao mover fotos do veiculo excluido.", error);
    }
  }

  // Vazia: apaga; com fotos: preserva o snapshot (nome) da pasta.
  await deleteEmptyManagedFolderOrKeepSnapshot({ supabase, mapping: photosMapping, car, displayField, displayTemplate });
}

export async function reconcileVehicleFileAutomations(supabase: FileAutomationSupabase) {
  const { data, error } = await supabase.from("carros").select("id").order("created_at", { ascending: true });

  if (error) {
    throw new ApiHttpError(500, "CARROS_LIST_FAILED", "Falha ao listar veiculos para reconciliacao.", error);
  }

  let processed = 0;
  for (const row of data ?? []) {
    await ensureVehicleFileAutomations(supabase, row.id);
    processed += 1;
  }

  return { processed };
}

export async function assertFolderTreeDoesNotContainAutomationRepository(supabase: FileAutomationSupabase, folderId: string) {
  const subtree = await listFolderSubtreeRows(supabase, folderId);
  const folderIds = subtree.map((folder) => folder.id);
  if (folderIds.length === 0) return;

  const { data, error } = await supabase
    .from("arquivo_automacao_config")
    .select("automation_key, repository_folder_id")
    .in("repository_folder_id", folderIds);

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_CONFIG_READ_FAILED", "Falha ao validar repositorios de automacao.", error);
  }

  if (data && data.length > 0) {
    throw new ApiHttpError(409, "FILE_AUTOMATION_REPOSITORY_DELETE_BLOCKED", "Nao e possivel excluir pasta usada como repositorio de automacao.", {
      repositories: data
    });
  }
}

export async function resolvePhotoCarIdsForFolders(supabase: FileAutomationSupabase, folderIds: Array<string | null | undefined>) {
  const normalizedFolderIds = Array.from(new Set(folderIds.filter((folderId): folderId is string => Boolean(folderId))));
  if (normalizedFolderIds.length === 0) return [];

  const [folders, mappings] = await Promise.all([
    listFolderRows(supabase),
    supabase
      .from("arquivo_automacao_folders")
      .select("folder_id, carro_id")
      .eq("automation_key", "vehicle_photos")
      .not("carro_id", "is", null)
  ]);

  if (mappings.error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_READ_FAILED", "Falha ao carregar vinculos de fotos.", mappings.error);
  }

  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const carroIdByFolderId = new Map(
    (mappings.data ?? [])
      .filter((row): row is { folder_id: string; carro_id: string } => Boolean(row.carro_id))
      .map((row) => [row.folder_id, row.carro_id])
  );
  const carroIds = new Set<string>();

  for (const folderId of normalizedFolderIds) {
    let cursor: string | null | undefined = folderId;
    while (cursor) {
      const carroId = carroIdByFolderId.get(cursor);
      if (carroId) {
        carroIds.add(carroId);
        break;
      }

      cursor = folderById.get(cursor)?.parent_folder_id;
    }
  }

  return Array.from(carroIds);
}

export async function resolvePhotoCarIdsInFolderSubtree(supabase: FileAutomationSupabase, folderId: string) {
  const subtree = await listFolderSubtreeRows(supabase, folderId);
  const folderIds = subtree.map((folder) => folder.id);
  if (folderIds.length === 0) return [];

  const { data, error } = await supabase
    .from("arquivo_automacao_folders")
    .select("carro_id")
    .eq("automation_key", "vehicle_photos")
    .in("folder_id", folderIds)
    .not("carro_id", "is", null);

  if (error) {
    throw new ApiHttpError(500, "FILE_AUTOMATION_FOLDER_READ_FAILED", "Falha ao carregar vinculos de fotos.", error);
  }

  return Array.from(new Set((data ?? []).map((row) => row.carro_id).filter((carroId): carroId is string => Boolean(carroId))));
}

export async function syncPhotoFlagsForFolders(supabase: FileAutomationSupabase, folderIds: Array<string | null | undefined>) {
  const carroIds = await resolvePhotoCarIdsForFolders(supabase, folderIds);
  for (const carroId of carroIds) {
    await syncTemFotosForCar(supabase, carroId);
  }
}

export async function syncPhotoFlagsForCarIds(supabase: FileAutomationSupabase, carroIds: string[]) {
  for (const carroId of Array.from(new Set(carroIds))) {
    await syncTemFotosForCar(supabase, carroId);
  }
}

// ------------------------------------------------------- inconsistências

async function readAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) {
      console.error("[FILE_INCONSISTENCIES_READ_FAILED]", { error });
      throw new ApiHttpError(500, "FILE_INCONSISTENCIES_READ_FAILED", "Falha ao verificar inconsistencias.");
    }
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/** Inconsistências veículo × pastas segundo as regras atuais (ver inconsistencies.ts). */
export async function listFileInconsistencies(supabase: FileAutomationSupabase) {
  const [rules, configs, mappings, folders, cars, files, invoices, documentos] = await Promise.all([
    loadFileAutomationRules(supabase),
    loadConfigRows(supabase),
    loadAutomationFolderRows(supabase),
    listFolderRows(supabase),
    readAllPages((from, to) => supabase.from("carros").select("id, placa, estado_venda, data_venda").order("id").range(from, to)),
    readAllPages((from, to) => supabase.from("arquivos_arquivos").select("pasta_id, nome_arquivo").order("id").range(from, to)),
    readAllPages((from, to) => supabase.from("notas_fiscais").select("carro_id, tipo").order("id").range(from, to)),
    readAllPages((from, to) => supabase.from("documentos").select("carro_id, envelope").order("carro_id").range(from, to))
  ]);

  const configMap = configMapFromRows(configs);
  const repository = (key: FileAutomationRepositoryKey) => configMap.get(key)?.repository_folder_id ?? "";
  const fileCountByFolderId = new Map<string, number>();
  const fileNamesByFolderId = new Map<string, string[]>();
  for (const row of files) {
    fileCountByFolderId.set(row.pasta_id, (fileCountByFolderId.get(row.pasta_id) ?? 0) + 1);
    fileNamesByFolderId.set(row.pasta_id, [...(fileNamesByFolderId.get(row.pasta_id) ?? []), row.nome_arquivo]);
  }

  return detectInconsistencies({
    rules,
    repositories: {
      vehicle_photos_active: repository("vehicle_photos_active"),
      vehicle_photos_sold: repository("vehicle_photos_sold"),
      vehicle_documents_active: repository("vehicle_documents_active"),
      vehicle_documents_archive: repository("vehicle_documents_archive")
    },
    cars,
    mappings: mappings
      .filter((mapping): mapping is FileAutomationFolderRow & { automation_key: FileAutomationFolderKey } => isFolderAutomationKey(mapping.automation_key))
      .map((mapping) => ({
        folderId: mapping.folder_id,
        carroId: mapping.carro_id,
        automationKey: mapping.automation_key,
        paused: mapping.automation_paused ?? false
      })),
    folderParentById: new Map(folders.map((folder) => [folder.id, folder.parent_folder_id])),
    fileCountByFolderId,
    invoices: invoices.map((row) => ({ carroId: row.carro_id, tipo: row.tipo })),
    envelopeByCar: new Map(documentos.map((row) => [row.carro_id, row.envelope])),
    fileNamesByFolderId
  });
}
