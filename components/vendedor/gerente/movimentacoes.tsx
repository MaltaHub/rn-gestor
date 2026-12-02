"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RequestAuth } from "@/components/ui-grid/types";
import { chaveMovimentos, emCache, fetchMovimentacoes } from "@/components/vendedor/gerente/api";
import { hora, momento, rotuloDoDia } from "@/components/vendedor/gerente/format";
import { Icon, type IconName } from "@/components/vendedor/ui/icons";
import styles from "@/components/vendedor/gerente/gerente.module.css";
import { TIPO_MOVIMENTO_LABEL, TIPOS_MOVIMENTO, type ListaMovimentos as PaginaMovimentos, type Movimento, type TipoMovimento, type TomMovimento } from "@/lib/domain/gerente/types";

const ICONE_DO_TOM: Record<TomMovimento, IconName> = {
  entrada: "plus",
  preco: "receipt",
  venda: "sale",
  alerta: "alert",
  neutro: "edit"
};

export function useMovimentos(auth: RequestAuth, tipo: TipoMovimento) {
  const [itens, setItens] = useState<Movimento[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const carregar = useCallback(
    async (depois: string | null) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      try {
        const data = await fetchMovimentacoes(auth, { tipo, cursor: depois, signal: controller.signal });
        if (controller.signal.aborted) return;
        setItens((atual) => (depois ? [...atual, ...data.itens] : data.itens));
        setCursor(data.nextCursor);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar as movimentações.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [auth, tipo]
  );

  useEffect(() => {
    const guardada = emCache<PaginaMovimentos>(chaveMovimentos(tipo));
    setItens(guardada?.itens ?? []);
    setCursor(guardada?.nextCursor ?? null);
    void carregar(null);
    return () => abortRef.current?.abort();
  }, [carregar, tipo]);

  return { itens, loading, error, temMais: Boolean(cursor), carregarMais: () => void carregar(cursor), recarregar: () => void carregar(null) };
}

/** Uma linha do feed: ícone do tipo + frase + placa (abre a ficha) + quem/quando/motivo. */
export function MovimentoItem({
  movimento,
  onAbrirCarro,
  mostrarPlaca = true,
  dataCompleta = false
}: {
  movimento: Movimento;
  onAbrirCarro?: (carroId: string) => void;
  mostrarPlaca?: boolean;
  dataCompleta?: boolean;
}) {
  return (
    <li className={styles.mov} data-tom={movimento.tom} data-testid="gerente-movimento">
      <span className={styles.movIcon} aria-hidden="true">
        <Icon name={ICONE_DO_TOM[movimento.tom]} size={15} />
      </span>
      <div className={styles.movBody}>
        <div className={styles.movTop}>
          {mostrarPlaca && movimento.placa ? (
            movimento.carroId && onAbrirCarro ? (
              <button type="button" className={styles.placaBtn} onClick={() => onAbrirCarro(movimento.carroId!)} title="Abrir a ficha do veículo">
                {movimento.placa}
              </button>
            ) : (
              <span className={styles.placaTag}>{movimento.placa}</span>
            )
          ) : null}
          <strong className={styles.movTitulo}>{movimento.titulo}</strong>
        </div>
        {movimento.detalhe ? <p className={styles.movDetalhe}>{movimento.detalhe}</p> : null}
        {movimento.motivo ? <p className={styles.movMotivo}>“{movimento.motivo}”</p> : null}
        <p className={styles.movMeta}>
          <span>{movimento.sistema ? "Automático (sistema)" : movimento.autor}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={movimento.at}>{dataCompleta ? momento(movimento.at) : hora(movimento.at)}</time>
        </p>
      </div>
    </li>
  );
}

/** Lista agrupada por dia (Hoje, Ontem, …). */
export function ListaMovimentos({ itens, onAbrirCarro, mostrarPlaca = true }: { itens: Movimento[]; onAbrirCarro?: (carroId: string) => void; mostrarPlaca?: boolean }) {
  const grupos: Array<{ dia: string; itens: Movimento[] }> = [];
  for (const item of itens) {
    const dia = rotuloDoDia(item.at);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.itens.push(item);
    else grupos.push({ dia, itens: [item] });
  }
  return (
    <div className={styles.movGroups}>
      {grupos.map((grupo, index) => (
        <section key={`${grupo.dia}-${index}`} className={styles.movGroup}>
          <h4 className={styles.movDia}>{grupo.dia}</h4>
          <ul className={styles.movList}>
            {grupo.itens.map((item) => (
              <MovimentoItem key={item.id} movimento={item} onAbrirCarro={onAbrirCarro} mostrarPlaca={mostrarPlaca} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Aba Movimentações: filtro por tipo + feed paginado da auditoria. */
export function MovimentacoesView({ auth, onAbrirCarro }: { auth: RequestAuth; onAbrirCarro: (carroId: string) => void }) {
  const [tipo, setTipo] = useState<TipoMovimento>("todos");
  const { itens, loading, error, temMais, carregarMais, recarregar } = useMovimentos(auth, tipo);

  return (
    <div className={styles.scroll}>
      <div className={styles.page}>
        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label="Tipo de movimentação">
            {TIPOS_MOVIMENTO.map((opcao) => (
              <button
                key={opcao}
                type="button"
                className={styles.chip}
                aria-pressed={tipo === opcao}
                onClick={() => setTipo(opcao)}
                data-testid={`gerente-mov-tipo-${opcao}`}
              >
                {TIPO_MOVIMENTO_LABEL[opcao]}
              </button>
            ))}
          </div>
          <span className={styles.spacer} />
          <button type="button" className={styles.btnGhost} onClick={recarregar} disabled={loading}>
            <Icon name="refresh" size={15} />
            Atualizar
          </button>
          <Link href="/auditoria" className={styles.btnGhost}>
            <Icon name="external" size={15} />
            Auditoria completa
          </Link>
        </div>

        <section className={styles.card}>
          {error ? <p className={styles.erro}>{error}</p> : null}
          {itens.length === 0 && !loading && !error ? <p className={styles.vazio}>Nenhuma movimentação nos últimos 30 dias.</p> : null}
          <ListaMovimentos itens={itens} onAbrirCarro={onAbrirCarro} />
          {loading ? <p className={styles.hint}>Carregando...</p> : null}
          {temMais && !loading ? (
            <button type="button" className={styles.btnMais} onClick={carregarMais} data-testid="gerente-mov-mais">
              Carregar mais
            </button>
          ) : null}
        </section>
        <p className={styles.hint}>A auditoria guarda os últimos 30 dias (até 5.000 registros por tabela).</p>
      </div>
    </div>
  );
}
