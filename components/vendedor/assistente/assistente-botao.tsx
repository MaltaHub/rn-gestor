"use client";

import { useEffect } from "react";
import { atualizarAssistente, carregarAssistente, totalPendencias, useAssistente } from "@/components/vendedor/assistente/assistente-store";
import { useDadosAlterados } from "@/components/vendedor/dados-alterados";
import { Icon } from "@/components/vendedor/ui/icons";
import { useVendedorAuth } from "@/components/vendedor/use-vendedor-auth";
import styles from "@/components/vendedor/assistente/assistente.module.css";

/** Botão do assistente na tarja, com o selo do que está pendente (o lembrete). Abre e fecha. */
export function AssistenteBotao() {
  const auth = useVendedorAuth();
  const { aberto, estado } = useAssistente();

  useEffect(() => {
    void carregarAssistente(auth);
  }, [auth]);
  useDadosAlterados(() => {
    if (!aberto) void carregarAssistente(auth);
  });

  const total = estado ? totalPendencias(estado.pendencias) : 0;

  return (
    <button
      type="button"
      className={styles.botao}
      onClick={() => {
        atualizarAssistente({ aberto: !aberto, minimizado: false });
        if (!aberto) void carregarAssistente(auth);
      }}
      aria-expanded={aberto}
      aria-label={total > 0 ? `Assistente: ${total} pendências` : "Assistente"}
      title="Assistente: pendências, alterações e documentos"
      data-testid="assistente-abrir"
    >
      <Icon name="spark" size={16} />
      <span className={styles.botaoTexto}>Assistente</span>
      {total > 0 ? (
        <span className={styles.selo} data-testid="assistente-selo">
          {total > 99 ? "99+" : total}
        </span>
      ) : null}
    </button>
  );
}
