"use client";

import { useState } from "react";
import { topoDoEixo } from "@/components/vendedor/gerente/format";
import styles from "@/components/vendedor/gerente/gerente.module.css";

export type Coluna = { chave: string; rotulo: string; valor: number; dica: string };

/**
 * Colunas de uma série só (vendas por mês): eixo com 3 linhas-guia, valor no
 * topo apenas da coluna atual e da maior, dica ao passar o mouse/focar e a
 * mesma informação numa tabela para leitor de tela.
 */
export function ColunasMensais({
  colunas,
  formatar,
  titulo,
  destaque
}: {
  colunas: Coluna[];
  formatar: (valor: number) => string;
  titulo: string;
  /** Chave da coluna em destaque (o mês atual). */
  destaque?: string;
}) {
  const [ativa, setAtiva] = useState<string | null>(null);
  const maior = Math.max(0, ...colunas.map((coluna) => coluna.valor));
  const topo = topoDoEixo(maior);
  const linhas = [topo, topo / 2, 0];
  const chaveMaior = maior > 0 ? colunas.find((coluna) => coluna.valor === maior)?.chave : undefined;
  const dicaAtiva = colunas.find((coluna) => coluna.chave === ativa) ?? null;

  return (
    <div className={styles.colChart}>
      <div className={styles.colPlot} onMouseLeave={() => setAtiva(null)}>
        <div className={styles.colAxis} aria-hidden="true">
          {linhas.map((valor) => (
            <span key={valor}>{formatar(valor)}</span>
          ))}
        </div>
        <div className={styles.colArea}>
          {linhas.map((valor) => (
            <span key={valor} className={styles.gridLine} style={{ bottom: `${(valor / topo) * 100}%` }} aria-hidden="true" />
          ))}
          <div className={styles.colBars} aria-hidden="true">
            {colunas.map((coluna) => {
              const altura = topo > 0 ? (coluna.valor / topo) * 100 : 0;
              const rotulada = coluna.valor > 0 && (coluna.chave === destaque || coluna.chave === chaveMaior);
              return (
                <button
                  key={coluna.chave}
                  type="button"
                  tabIndex={-1}
                  className={styles.colSlot}
                  data-ativa={ativa === coluna.chave ? "true" : undefined}
                  onMouseEnter={() => setAtiva(coluna.chave)}
                  onFocus={() => setAtiva(coluna.chave)}
                  onClick={() => setAtiva(coluna.chave)}
                >
                  <span className={styles.colBar} style={{ height: `${altura}%` }} data-vazia={coluna.valor === 0 ? "true" : undefined}>
                    {rotulada ? <span className={styles.colValue}>{formatar(coluna.valor)}</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {dicaAtiva ? (
            <div
              className={styles.tooltip}
              role="status"
              style={{ left: `${((colunas.indexOf(dicaAtiva) + 0.5) / colunas.length) * 100}%` }}
            >
              <strong>{dicaAtiva.rotulo}</strong>
              <span>{dicaAtiva.dica}</span>
            </div>
          ) : null}
        </div>
      </div>
      <div className={styles.colLabels} aria-hidden="true">
        <span />
        <div>
          {colunas.map((coluna) => (
            <span key={coluna.chave} data-destaque={coluna.chave === destaque ? "true" : undefined}>
              {coluna.rotulo}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{titulo}</caption>
        <tbody>
          {colunas.map((coluna) => (
            <tr key={coluna.chave}>
              <th scope="row">{coluna.rotulo}</th>
              <td>{coluna.dica}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type Barra = { chave: string; rotulo: string; valor: number; texto: string; nota?: string; alerta?: boolean };

/** Barras horizontais (ranking, faixas): rótulo à esquerda, valor na ponta. */
export function BarrasHorizontais({ barras, vazio, testId }: { barras: Barra[]; vazio: string; testId?: string }) {
  const maior = Math.max(0, ...barras.map((barra) => barra.valor));
  if (barras.length === 0 || maior === 0) return <p className={styles.vazio}>{vazio}</p>;
  return (
    <ul className={styles.hbars} data-testid={testId}>
      {barras.map((barra) => (
        <li key={barra.chave} className={styles.hbar} data-alerta={barra.alerta ? "true" : undefined}>
          <span className={styles.hbarLabel} title={barra.rotulo}>
            {barra.rotulo}
          </span>
          <span className={styles.hbarTrack}>
            <span className={styles.hbarFill} style={{ width: barra.valor > 0 ? `${Math.max(2, (barra.valor / maior) * 100)}%` : 0 }} />
          </span>
          <span className={styles.hbarValue}>
            {barra.texto}
            {barra.nota ? <small>{barra.nota}</small> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
