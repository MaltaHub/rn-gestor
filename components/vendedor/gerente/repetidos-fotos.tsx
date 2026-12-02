"use client";

import { useState } from "react";
import { dias, dinheiro, numero } from "@/components/vendedor/gerente/format";
import { Icon } from "@/components/vendedor/ui/icons";
import styles from "@/components/vendedor/gerente/gerente.module.css";
import type { ResumoGerente } from "@/lib/domain/gerente/types";

/** Repetidos da vitrine: 1ª palavra do modelo, grupos com 2+ carros (mesma regra da impressão). */
export function RepetidosCard({ grupos, onAbrirCarro, onImprimir, imprimindo }: {
  grupos: ResumoGerente["repetidos"];
  onAbrirCarro: (carroId: string) => void;
  onImprimir: () => void;
  imprimindo: boolean;
}) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const total = grupos.reduce((soma, grupo) => soma + grupo.carros.length, 0);
  const visiveis = filtro ? grupos.filter((grupo) => grupo.familia === filtro) : grupos;

  return (
    <section className={`${styles.card} ${styles.span3}`} data-testid="gerente-repetidos">
      <header className={styles.cardHead}>
        <div>
          <h3>Repetidos na vitrine</h3>
          <p className={styles.hint}>
            {total} carros em {grupos.length} grupos · agrupados pela 1ª palavra do modelo · ordem: modelo, ano, km, preço
          </p>
        </div>
        <button type="button" className={styles.btnGhost} onClick={onImprimir} disabled={imprimindo} data-testid="gerente-imprimir-repetidos">
          <Icon name="printer" size={15} />
          {imprimindo ? "Montando…" : "Imprimir"}
        </button>
      </header>
      {grupos.length === 0 ? (
        <p className={styles.vazio}>Nenhum modelo com 2 ou mais carros disponíveis.</p>
      ) : (
        <>
          <div className={styles.chips} role="group" aria-label="Grupo de repetidos">
            <button type="button" className={styles.chip} aria-pressed={filtro === null} onClick={() => setFiltro(null)}>
              Todos <span className={styles.chipNum}>{total}</span>
            </button>
            {grupos.map((grupo) => (
              <button
                key={grupo.familia}
                type="button"
                className={styles.chip}
                aria-pressed={filtro === grupo.familia}
                onClick={() => setFiltro((atual) => (atual === grupo.familia ? null : grupo.familia))}
                data-testid={`gerente-repetido-${grupo.familia}`}
              >
                {grupo.rotulo} <span className={styles.chipNum}>{grupo.carros.length}</span>
              </button>
            ))}
          </div>
          <div className={styles.repBlocos}>
            {visiveis.map((grupo) => (
              <div key={grupo.familia} className={styles.repBloco}>
                <h4>
                  {grupo.carros.length} {grupo.rotulo}
                </h4>
                <ul>
                  {grupo.carros.map((carro) => (
                    <li key={carro.carroId}>
                      <button type="button" className={styles.repLinha} onClick={() => onAbrirCarro(carro.carroId)} title="Abrir a ficha">
                        <span className={styles.placaTag}>{carro.placa}</span>
                        <span className={styles.repModelo}>{carro.modelo ?? "Sem modelo"}</span>
                        <span className={styles.repNum}>{carro.anoMod ?? "—"}</span>
                        <span className={styles.repNum}>{carro.hodometro != null ? `${numero(carro.hodometro)} km` : "—"}</span>
                        <span className={styles.repNum}>{dinheiro(carro.preco)}</span>
                        <span className={styles.repFoto} data-ok={carro.fotos ? "true" : undefined} title={carro.fotos ? "Tem fotos" : "Sem fotos"}>
                          <Icon name="image" size={13} />
                          <span className="sr-only">{carro.fotos ? "Tem fotos" : "Sem fotos"}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Fotos da vitrine (carros.tirou_fotos): quem já tirou e quem falta, do mais antigo na vitrine. */
export function FotosCard({ fotos, onAbrirCarro }: { fotos: ResumoGerente["fotos"]; onAbrirCarro: (carroId: string) => void }) {
  const [ver, setVer] = useState<"semFoto" | "comFoto">("semFoto");
  const com = fotos.comFoto.length;
  const total = com + fotos.semFoto.length;
  const pct = total > 0 ? Math.round((com / total) * 100) : 0;
  const lista = fotos[ver];
  return (
    <section className={styles.card} data-testid="gerente-fotos">
      <header className={styles.cardHead}>
        <div>
          <h3>Fotos da vitrine</h3>
          <p className={styles.hint}>
            {com} de {total} veículos já tiraram foto
          </p>
        </div>
        <strong className={styles.fotosPct}>{pct}%</strong>
      </header>
      <div className={styles.meter} role="img" aria-label={`${pct}% da vitrine com fotos`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className={styles.segment} role="group" aria-label="Fotos da vitrine">
        <button type="button" aria-pressed={ver === "semFoto"} onClick={() => setVer("semFoto")} data-testid="gerente-fotos-sem">
          Sem foto ({fotos.semFoto.length})
        </button>
        <button type="button" aria-pressed={ver === "comFoto"} onClick={() => setVer("comFoto")} data-testid="gerente-fotos-com">
          Com foto ({com})
        </button>
      </div>
      {lista.length === 0 ? (
        <p className={styles.vazio}>{ver === "semFoto" ? "Toda a vitrine tem fotos." : "Nenhum veículo com fotos."}</p>
      ) : (
        <ul className={styles.fotosLista} data-testid="gerente-fotos-lista">
          {lista.map((carro) => (
            <li key={carro.carroId}>
              <button type="button" className={styles.paradoRow} onClick={() => onAbrirCarro(carro.carroId)}>
                <span className={styles.paradoBody}>
                  <span className={styles.paradoTop}>
                    <span className={styles.placaTag}>{carro.placa}</span>
                    <span className={styles.paradoModelo}>{carro.modelo ?? "Sem modelo"}</span>
                  </span>
                </span>
                <span className={styles.paradoDias}>{dias(carro.dias)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
