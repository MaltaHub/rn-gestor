import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  loadPlaygroundCloudMeta,
  loadPlaygroundWorkbook,
  savePlaygroundCloudMeta,
  savePlaygroundWorkbook,
  getPlaygroundStorageKey
} from "@/components/playground/storage";
import {
  decideCloudMerge,
  sendPageToCloud,
  withLocalOnlyPages,
  workbookForCloud,
  type CloudWorkbookRecord
} from "@/components/playground/domain/cloud-sync";
import {
  conflictRecord,
  fetchCloudWorkbook,
  isCloudConflict,
  saveCloudWorkbook
} from "@/components/playground/infra/playground-cloud";
import type { PlaygroundPage, PlaygroundPreferences, PlaygroundWorkbook } from "@/components/playground/types";
import type { CurrentActor, RequestAuth } from "@/components/ui-grid/types";
import { ApiClientError } from "@/lib/api/http-client";

/**
 * desligada = sem usuario logado (modo dev) — so a copia local;
 * offline = a nuvem nao respondeu; tenta de novo sozinho e a copia local segura.
 */
export type PlaygroundCloudStatus = "carregando" | "salvo" | "pendente" | "salvando" | "offline" | "conflito" | "desligada" | "erro";

const CLOUD_SAVE_DEBOUNCE_MS = 1500;
const CLOUD_RETRY_MS = 30_000;

/**
 * Envios em andamento por pasta: quem sai da tela e volta logo espera o próprio envio
 * terminar, para não partir de uma revisão velha (virava conflito consigo mesmo).
 */
const enviosEmAndamento = new Map<string, Promise<void>>();

type UsePlaygroundStoredStateParams = {
  actor: CurrentActor;
  requestAuth: RequestAuth;
  /**
   * `local` = abriu agora (copia deste navegador): a tela pode ser zerada.
   * `cloud` = a nuvem trocou a pasta depois: a tela NAO e zerada (o usuario pode estar
   * no meio de uma edicao, ex.: configurando um alimentador).
   */
  onHydrate?: (activePage: PlaygroundPage | null, workbook: PlaygroundWorkbook, source: "local" | "cloud") => void;
};

function activePageOf(workbook: PlaygroundWorkbook) {
  return workbook.pages.find((page) => page.id === workbook.activePageId) ?? workbook.pages[0] ?? null;
}

export function usePlaygroundStoredState({ actor, requestAuth, onHydrate }: UsePlaygroundStoredStateParams) {
  const storageKey = getPlaygroundStorageKey(actor);
  const storageKeyRef = useRef(storageKey);
  storageKeyRef.current = storageKey;
  const [workbook, setWorkbook] = useState<PlaygroundWorkbook | null>(null);
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);
  const [cloudStatus, setCloudStatusState] = useState<PlaygroundCloudStatus>("carregando");
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudConflict, setCloudConflict] = useState<CloudWorkbookRecord | null>(null);
  const [cloudTick, setCloudTick] = useState(0);

  // `actor`, `requestAuth` e `onHydrate` sao lidos via ref para que a (re)hidratacao
  // dependa SO de `storageKey` (o objeto actor e recriado a cada render em dev e em
  // refresh de token; recarregar descartaria mudancas ainda nao persistidas).
  const actorRef = useRef(actor);
  actorRef.current = actor;
  const requestAuthRef = useRef(requestAuth);
  requestAuthRef.current = requestAuth;
  const onHydrateRef = useRef(onHydrate);
  onHydrateRef.current = onHydrate;

  const workbookRef = useRef<PlaygroundWorkbook | null>(null);
  workbookRef.current = workbook;
  const statusRef = useRef<PlaygroundCloudStatus>("carregando");
  const revisionRef = useRef(0);
  const pendingRef = useRef(false);
  const editVersionRef = useRef(0);
  const cloudReadyRef = useRef(false);
  const savingRef = useRef(false);
  // Muda a cada (re)hidratacao: resposta de nuvem atrasada de outra chave e descartada.
  const generationRef = useRef(0);
  const loadFromCloudRef = useRef<() => void>(() => undefined);
  // A proxima mudanca de `workbook` veio da propria sincronizacao (nao e edicao do usuario).
  const ownChangeRef = useRef(false);

  const setCloudStatus = useCallback((status: PlaygroundCloudStatus) => {
    statusRef.current = status;
    setCloudStatusState(status);
  }, []);

  const persistMeta = useCallback(() => {
    savePlaygroundCloudMeta(actorRef.current, { revisao: revisionRef.current, pendente: pendingRef.current });
  }, []);

  const replaceFromSync = useCallback((next: PlaygroundWorkbook) => {
    ownChangeRef.current = true;
    setWorkbook(next);
    onHydrateRef.current?.(activePageOf(next), next, "cloud");
  }, []);

  const activePage = useMemo(() => (workbook ? activePageOf(workbook) : null), [workbook]);

  const updatePageById = useCallback((pageId: string, updater: (page: PlaygroundPage) => PlaygroundPage) => {
    setWorkbook((current) => {
      if (!current) return current;
      const pageIndex = current.pages.findIndex((page) => page.id === pageId);
      if (pageIndex === -1) return current;
      const nextPages = current.pages.slice();
      nextPages[pageIndex] = updater(current.pages[pageIndex]);
      return { ...current, pages: nextPages };
    });
  }, []);

  const updateWorkbookPreferences = useCallback((updater: (preferences: PlaygroundPreferences) => PlaygroundPreferences) => {
    setWorkbook((current) => (current ? { ...current, preferences: updater(current.preferences) } : current));
  }, []);

  const updateActivePage = useCallback(
    (updater: (page: PlaygroundPage) => PlaygroundPage) => {
      if (!activePage) return;
      updatePageById(activePage.id, updater);
    },
    [activePage, updatePageById]
  );

  const handleCloudError = useCallback(
    (error: unknown) => {
      if (isCloudConflict(error)) {
        const conflict = conflictRecord(error);
        if (conflict) {
          setCloudConflict(conflict);
          setCloudStatus("conflito");
        } else {
          // A pasta sumiu da nuvem no meio do caminho: recria a partir desta.
          revisionRef.current = 0;
          setCloudStatus("pendente");
          setCloudTick((tick) => tick + 1);
        }
        return;
      }
      if (error instanceof ApiClientError && error.status === 401) {
        setCloudStatus("desligada");
        return;
      }
      if (error instanceof ApiClientError && error.status === 413) {
        setCloudError(error.message);
        setCloudStatus("erro");
        return;
      }
      setCloudStatus("offline");
      const generation = generationRef.current;
      window.setTimeout(() => {
        if (generation !== generationRef.current) return;
        // Ainda sem a nuvem: tenta ler de novo; ja lida: tenta gravar de novo.
        if (!cloudReadyRef.current) loadFromCloudRef.current();
        else setCloudTick((tick) => tick + 1);
      }, CLOUD_RETRY_MS);
    },
    [setCloudStatus]
  );

  const loadFromCloud = useCallback(() => {
    const generation = generationRef.current;
    const editsAtStart = editVersionRef.current;
    setCloudStatus("carregando");
    const anterior = enviosEmAndamento.get(storageKeyRef.current);
    (anterior ?? Promise.resolve())
      .then(() => {
        if (anterior && generation === generationRef.current) {
          const meta = loadPlaygroundCloudMeta(actorRef.current);
          revisionRef.current = meta.revisao;
          pendingRef.current = meta.pendente || editVersionRef.current !== editsAtStart;
        }
        return fetchCloudWorkbook(requestAuthRef.current);
      })
      .then((cloud) => {
        const local = workbookRef.current;
        if (generation !== generationRef.current || !local) return;
        const decision = decideCloudMerge({
          local,
          cloud,
          localPending: pendingRef.current || editVersionRef.current !== editsAtStart,
          localRevision: revisionRef.current
        });
        cloudReadyRef.current = true;
        if (decision.kind === "conflict" && cloud) {
          setCloudConflict(cloud);
          setCloudStatus("conflito");
          return;
        }
        if (decision.kind === "use-cloud" && cloud) {
          revisionRef.current = cloud.revisao;
          pendingRef.current = false;
          persistMeta();
          replaceFromSync(decision.workbook);
          setCloudStatus("salvo");
          return;
        }
        if (decision.kind === "first-sync") {
          revisionRef.current = 0;
          replaceFromSync(decision.workbook);
        }
        pendingRef.current = true;
        setCloudStatus("pendente");
        setCloudTick((tick) => tick + 1);
      })
      .catch((error) => {
        if (generation !== generationRef.current) return;
        handleCloudError(error);
      });
  }, [handleCloudError, persistMeta, replaceFromSync, setCloudStatus]);
  loadFromCloudRef.current = loadFromCloud;

  // Hidratacao: copia local na hora; a nuvem chega depois e decide quem vale.
  useEffect(() => {
    generationRef.current += 1;
    const loaded = loadPlaygroundWorkbook(actorRef.current);
    const meta = loadPlaygroundCloudMeta(actorRef.current);
    revisionRef.current = meta.revisao;
    pendingRef.current = meta.pendente;
    cloudReadyRef.current = false;
    setCloudConflict(null);
    setCloudError(null);

    ownChangeRef.current = true;
    workbookRef.current = loaded;
    setWorkbook(loaded);
    setHydratedStorageKey(storageKey);
    onHydrateRef.current?.(activePageOf(loaded), loaded, "local");
    loadFromCloudRef.current();
  }, [storageKey]);

  // Copia local + marca de pendencia a cada mudanca.
  useEffect(() => {
    if (!workbook || hydratedStorageKey !== storageKey) return;
    if (ownChangeRef.current) {
      ownChangeRef.current = false;
    } else {
      editVersionRef.current += 1;
      pendingRef.current = true;
      if (statusRef.current === "salvo") setCloudStatus("pendente");
    }

    const timeoutId = window.setTimeout(() => {
      savePlaygroundWorkbook(actorRef.current, workbook);
      persistMeta();
    }, 150);
    return () => window.clearTimeout(timeoutId);
  }, [hydratedStorageKey, storageKey, workbook, persistMeta, setCloudStatus]);

  const pushToCloud = useCallback(
    async (forcar: boolean) => {
      const current = workbookRef.current;
      if (!current || savingRef.current) return;
      savingRef.current = true;
      const version = editVersionRef.current;
      const chave = storageKeyRef.current;
      let concluir: () => void = () => undefined;
      const envio = new Promise<void>((resolve) => {
        concluir = resolve;
      });
      enviosEmAndamento.set(chave, envio);
      setCloudStatus("salvando");
      try {
        const saved = await saveCloudWorkbook(requestAuthRef.current, {
          workbook: workbookForCloud(current),
          revisaoBase: revisionRef.current,
          forcar
        });
        revisionRef.current = saved.revisao;
        if (editVersionRef.current === version) pendingRef.current = false;
        persistMeta();
        setCloudError(null);
        setCloudStatus(pendingRef.current ? "pendente" : "salvo");
      } catch (error) {
        handleCloudError(error);
      } finally {
        savingRef.current = false;
        if (enviosEmAndamento.get(chave) === envio) enviosEmAndamento.delete(chave);
        concluir();
        if (pendingRef.current && statusRef.current === "pendente") setCloudTick((tick) => tick + 1);
      }
    },
    [handleCloudError, persistMeta, setCloudStatus]
  );

  // Nuvem: grava com atraso curto depois da ultima edicao.
  useEffect(() => {
    if (!workbook || !cloudReadyRef.current || !pendingRef.current) return;
    if (statusRef.current === "conflito" || statusRef.current === "desligada" || statusRef.current === "erro") return;
    const timeoutId = window.setTimeout(() => void pushToCloud(false), CLOUD_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [workbook, cloudTick, pushToCloud]);

  // Saiu da tela (ou minimizou): grava já, sem esperar os atrasos — nenhuma edição se perde.
  const gravarAgoraRef = useRef<() => void>(() => undefined);
  gravarAgoraRef.current = () => {
    const current = workbookRef.current;
    if (!current || !pendingRef.current || hydratedStorageKey !== storageKey) return;
    savePlaygroundWorkbook(actorRef.current, current);
    persistMeta();
    if (cloudReadyRef.current && !["conflito", "desligada", "erro"].includes(statusRef.current)) void pushToCloud(false);
  };
  useEffect(() => {
    const aoEsconder = () => {
      if (document.visibilityState === "hidden") gravarAgoraRef.current();
    };
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      gravarAgoraRef.current();
    };
  }, []);

  /** Conflito: fica com a versao da nuvem (as paginas que so existem aqui continuam marcadas). */
  const keepCloudVersion = useCallback(() => {
    const conflict = cloudConflict;
    const local = workbookRef.current;
    if (!conflict || !local) return;
    revisionRef.current = conflict.revisao;
    pendingRef.current = false;
    persistMeta();
    setCloudConflict(null);
    replaceFromSync(withLocalOnlyPages(conflict.workbook, local));
    setCloudStatus("salvo");
  }, [cloudConflict, persistMeta, replaceFromSync, setCloudStatus]);

  /** Conflito: grava a versao deste navegador por cima da nuvem. */
  const keepLocalVersion = useCallback(() => {
    if (!cloudConflict) return;
    revisionRef.current = cloudConflict.revisao;
    pendingRef.current = true;
    setCloudConflict(null);
    void pushToCloud(true);
  }, [cloudConflict, pushToCloud]);

  const sendLocalPageToCloud = useCallback(
    (pageId: string) => {
      updatePageById(pageId, sendPageToCloud);
    },
    [updatePageById]
  );

  const retryCloud = useCallback(() => {
    setCloudError(null);
    if (!cloudReadyRef.current) {
      loadFromCloudRef.current();
      return;
    }
    setCloudStatus("pendente");
    pendingRef.current = true;
    setCloudTick((tick) => tick + 1);
  }, [setCloudStatus]);

  return {
    workbook,
    setWorkbook,
    activePage,
    updatePageById,
    updateActivePage,
    updateWorkbookPreferences,
    cloud: {
      status: cloudStatus,
      error: cloudError,
      conflict: cloudConflict,
      keepCloudVersion,
      keepLocalVersion,
      sendLocalPageToCloud,
      retry: retryCloud
    }
  };
}
