"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { fetchEstadoAssistente } from "@/components/vendedor/assistente/api";
import { useDadosAlterados } from "@/components/vendedor/dados-alterados";
import { Icon } from "@/components/vendedor/ui/icons";
import { useVendedorAuth } from "@/components/vendedor/use-vendedor-auth";
import type { EstadoAssistente, PendenciasAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

const AssistentePainel = dynamic(() => import("@/components/vendedor/assistente/assistente-painel").then((m) => m.AssistentePainel), { ssr: false });

function totalPendencias(pendencias: PendenciasAssistente): number {
  return pendencias.precos.length + pendencias.fotos.length + pendencias.envelopes.length;
}

/** Botão do assistente na tarja, com o selo do que está pendente (o lembrete). */
export function AssistenteBotao() {
  const auth = useVendedorAuth();
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<EstadoAssistente | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const dados = await fetchEstadoAssistente(auth);
      setEstado(dados?.pendencias ? dados : null);
      setErro(null);
    } catch (err) {
      // O selo é só um lembrete: sem ele, a área do vendedor segue normal.
      setErro(err instanceof Error ? err.message : "Falha ao carregar as pendências.");
    }
  }, [auth]);

  useEffect(() => {
    void carregar();
  }, [carregar]);
  useDadosAlterados(() => void carregar());

  const total = estado ? totalPendencias(estado.pendencias) : 0;

  return (
    <>
      <button
        type="button"
        className={styles.botao}
        onClick={() => {
          setAberto(true);
          void carregar();
        }}
        aria-label={total > 0 ? `Assistente: ${total} pendências` : "Assistente"}
        title="Assistente: alterar um veículo e confirmar pendências"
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
      {aberto ? <AssistentePainel auth={auth} estado={estado} erroEstado={erro} onClose={() => setAberto(false)} /> : null}
    </>
  );
}
