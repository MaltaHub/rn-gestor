import type { CurrentActor } from "@/components/ui-grid/types";
import type { PlaygroundWorkbook } from "@/components/playground/types";
import { createWorkbook } from "@/components/playground/grid-utils";
import { migratePlaygroundWorkbook } from "@/components/playground/infra/playground-migrations";

const STORAGE_PREFIX = "rn-gestor.playground.v1";

function actorStorageId(actor: CurrentActor) {
  return actor.authUserId ?? actor.userId ?? actor.userEmail ?? `dev-${actor.role}`;
}

export function getPlaygroundStorageKey(actor: CurrentActor) {
  return `${STORAGE_PREFIX}.${actorStorageId(actor)}`;
}

/** Copia local (reserva para sem rede) — o principal agora e a nuvem. */
export function loadPlaygroundWorkbook(actor: CurrentActor): PlaygroundWorkbook {
  if (typeof window === "undefined") return createWorkbook();

  try {
    const raw = window.localStorage.getItem(getPlaygroundStorageKey(actor));
    return raw ? migratePlaygroundWorkbook(JSON.parse(raw)) : createWorkbook();
  } catch {
    return createWorkbook();
  }
}

export function savePlaygroundWorkbook(actor: CurrentActor, workbook: PlaygroundWorkbook) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getPlaygroundStorageKey(actor), JSON.stringify(migratePlaygroundWorkbook(workbook)));
  } catch {
    // Sem espaco/bloqueado: a nuvem continua sendo a copia principal.
  }
}

/** Em que revisao da nuvem a copia local se baseia e se ha edicao ainda nao enviada. */
export type PlaygroundCloudMeta = { revisao: number; pendente: boolean };

function metaKey(actor: CurrentActor) {
  return `${getPlaygroundStorageKey(actor)}.nuvem`;
}

export function loadPlaygroundCloudMeta(actor: CurrentActor): PlaygroundCloudMeta {
  if (typeof window === "undefined") return { revisao: 0, pendente: false };
  try {
    const raw = JSON.parse(window.localStorage.getItem(metaKey(actor)) ?? "null") as Partial<PlaygroundCloudMeta> | null;
    return {
      revisao: Number.isInteger(raw?.revisao) && (raw?.revisao ?? 0) > 0 ? (raw?.revisao as number) : 0,
      pendente: raw?.pendente === true
    };
  } catch {
    return { revisao: 0, pendente: false };
  }
}

export function savePlaygroundCloudMeta(actor: CurrentActor, meta: PlaygroundCloudMeta) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(metaKey(actor), JSON.stringify(meta));
  } catch {
    // best-effort, como a copia local
  }
}
