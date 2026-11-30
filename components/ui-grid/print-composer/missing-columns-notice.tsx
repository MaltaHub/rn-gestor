"use client";

import styles from "@/components/ui-grid/print-composer/missing-columns-notice.module.css";
import type { PrintMissingColumnsApi } from "@/components/ui-grid/print-composer/use-print-missing-columns";

export function MissingColumnsNotice({ api }: { api: PrintMissingColumnsApi }) {
  if (api.missing.length === 0) return null;
  return (
    <div className={styles.notice} role="status" data-testid="print-missing-columns">
      <span className={styles.title}>
        Este template usa {api.missing.length === 1 ? "uma coluna que não está" : `${api.missing.length} colunas que não estão`} no
        grid agora. A impressão sai sem {api.missing.length === 1 ? "ela" : "elas"} até você restaurar.
      </span>
      <ul className={styles.list}>
        {api.missing.map((column) => {
          const busy = api.restoring.has(column.key);
          return (
            <li key={column.key} className={styles.item} data-testid={`print-missing-${column.key}`}>
              <span className={styles.label}>
                <strong>{column.label}</strong>
                <span className={styles.hint}>{column.hint}</span>
              </span>
              <span className={styles.actions}>
                {column.restorable ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.primary}`}
                    disabled={busy}
                    onClick={() => api.restore(column.key)}
                    data-testid={`print-missing-restore-${column.key}`}
                  >
                    {busy ? "Restaurando…" : "Restaurar coluna"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy}
                  onClick={() => api.dismiss(column.key)}
                  data-testid={`print-missing-dismiss-${column.key}`}
                >
                  Seguir sem ela
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
