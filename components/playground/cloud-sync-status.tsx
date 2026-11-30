"use client";

import styles from "@/components/playground/cloud-sync.module.css";
import type { PlaygroundCloudStatus } from "@/components/playground/hooks/use-playground-stored-state";
import type { PlaygroundPage } from "@/components/playground/types";

type CloudApi = {
  status: PlaygroundCloudStatus;
  error: string | null;
  conflict: unknown;
  keepCloudVersion: () => void;
  keepLocalVersion: () => void;
  sendLocalPageToCloud: (pageId: string) => void;
  retry: () => void;
};

const STATUS: Record<PlaygroundCloudStatus, { label: string; tone: string; title: string }> = {
  carregando: { label: "Abrindo da nuvem…", tone: styles.busy, title: "Buscando a versão salva na nuvem." },
  salvo: { label: "Salvo na nuvem", tone: styles.ok, title: "Tudo o que está aqui também está na nuvem." },
  pendente: { label: "Alterações a salvar", tone: styles.busy, title: "Salva sozinho em instantes." },
  salvando: { label: "Salvando…", tone: styles.busy, title: "Enviando para a nuvem." },
  offline: { label: "Sem conexão", tone: styles.warn, title: "Salvo só neste navegador; tenta de novo sozinho." },
  conflito: { label: "Versões diferentes", tone: styles.bad, title: "Outra aba ou computador salvou antes. Escolha qual manter." },
  desligada: { label: "Só neste navegador", tone: styles.warn, title: "Sem usuário logado: a nuvem fica desligada." },
  erro: { label: "Não salvou na nuvem", tone: styles.bad, title: "Veja a mensagem acima." }
};

/** Bolinha "so neste navegador" na aba da pagina. */
export function LocalOnlyTabBadge({ page }: { page: PlaygroundPage }) {
  if (page.localOnly !== true) return null;
  return <span className={styles.tabBadge} aria-label="só neste navegador" title="Esta página está só neste navegador" />;
}

export function CloudSyncChip({ cloud, activePage }: { cloud: CloudApi; activePage: PlaygroundPage }) {
  const meta = STATUS[cloud.status];
  return (
    <span className={`${styles.chip} ${meta.tone}`} title={meta.title} data-testid="playground-cloud-status" data-status={cloud.status}>
      <span className={styles.dot} aria-hidden="true" />
      {activePage.localOnly ? "Página só neste navegador" : meta.label}
      {activePage.localOnly ? (
        <button
          type="button"
          className={styles.link}
          onClick={() => cloud.sendLocalPageToCloud(activePage.id)}
          data-testid="playground-send-page-to-cloud"
        >
          Enviar para a nuvem
        </button>
      ) : cloud.status === "offline" || cloud.status === "erro" ? (
        <button type="button" className={styles.link} onClick={cloud.retry} data-testid="playground-cloud-retry">
          Tentar de novo
        </button>
      ) : null}
    </span>
  );
}

export function CloudSyncBanners({ cloud }: { cloud: CloudApi }) {
  return (
    <>
      {cloud.conflict ? (
        <div className={styles.banner} role="alert" data-testid="playground-cloud-conflict">
          <span>O Playground foi salvo em outra aba ou computador depois desta. Qual versão fica?</span>
          <button type="button" onClick={cloud.keepCloudVersion} data-testid="playground-cloud-keep-cloud">
            Usar a da nuvem
          </button>
          <button type="button" onClick={cloud.keepLocalVersion} data-testid="playground-cloud-keep-local">
            Manter a deste navegador
          </button>
        </div>
      ) : null}
      {cloud.error ? <p className="playground-banner is-error">{cloud.error}</p> : null}
    </>
  );
}
