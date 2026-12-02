"use client";

import { useState } from "react";
import { dialogStyles } from "@/components/ui/dialog/focus-dialog";
import { Icon } from "@/components/vendedor/ui/icons";
import type { AcaoAssistente, LinhaProposta, PropostaAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

type RespostaLote = Extract<RespostaAssistente, { tipo: "lote" }>;

export function Linhas({ linhas }: { linhas: LinhaProposta[] }) {
  return linhas.map((linha) => (
    <p key={linha.rotulo} className={styles.linha}>
      <span>{linha.rotulo}</span>
      <span className={styles.de}>{linha.de}</span>
      <Icon name="chevronRight" size={14} aria-label="para" />
      <strong>{linha.para}</strong>
    </p>
  ));
}

export function Avisos({ avisos }: { avisos: string[] }) {
  return avisos.map((aviso) => (
    <p key={aviso} className={styles.aviso}>
      <Icon name="alert" size={14} />
      {aviso}
    </p>
  ));
}

/** Vários veículos de uma vez: cada um pode ser desmarcado antes de confirmar. */
export function AssistenteLote({
  resposta,
  encerrada,
  ocupado,
  onConfirmar,
  onCancelar
}: {
  resposta: RespostaLote;
  encerrada: boolean;
  ocupado: boolean;
  onConfirmar: (acoes: AcaoAssistente[], rotulo: string) => void;
  onCancelar: () => void;
}) {
  const [fora, setFora] = useState<ReadonlySet<string>>(new Set());
  const porVeiculo = new Map<string, PropostaAssistente[]>();
  for (const item of resposta.itens) porVeiculo.set(item.veiculo.carroId, [...(porVeiculo.get(item.veiculo.carroId) ?? []), item]);
  const escolhidos = resposta.itens.filter((item) => !fora.has(item.veiculo.carroId));
  const quantos = porVeiculo.size - fora.size;
  // Sobrou um veículo: já não é lote, vale a regra de sempre.
  const rotulo = quantos > 1 ? `${resposta.confirmar} (${quantos} veículos)` : "Confirmar";

  return (
    <div className={styles.assistente} data-testid="assistente-lote">
      <p className={styles.texto}>{resposta.texto}</p>
      {Array.from(porVeiculo, ([carroId, itens]) => (
        <label key={carroId} className={styles.itemLote} data-fora={fora.has(carroId) ? "true" : undefined}>
          {porVeiculo.size > 1 ? (
            <input
              type="checkbox"
              checked={!fora.has(carroId)}
              disabled={encerrada || ocupado}
              onChange={() => {
                const novas = new Set(fora);
                if (!novas.delete(carroId)) novas.add(carroId);
                setFora(novas);
              }}
            />
          ) : null}
          <span>
            <strong>
              {itens[0].veiculo.placa} · {itens[0].veiculo.titulo}
            </strong>
            <small>{itens[0].veiculo.detalhe}</small>
            {itens.map((item, indice) => (
              <span key={indice}>
                <Linhas linhas={item.linhas} />
                <Avisos avisos={item.avisos} />
              </span>
            ))}
          </span>
        </label>
      ))}
      <Avisos avisos={resposta.avisos} />
      {encerrada ? null : (
        <div className={styles.acoes}>
          <button type="button" className={dialogStyles.btn} onClick={onCancelar} disabled={ocupado} data-testid="assistente-cancelar">
            Cancelar
          </button>
          <button
            type="button"
            className={`${dialogStyles.btn} ${dialogStyles.primary}`}
            onClick={() => onConfirmar(escolhidos.map((item) => item.acao), rotulo)}
            disabled={ocupado || quantos === 0}
            data-testid="assistente-confirmar"
          >
            {rotulo}
          </button>
        </div>
      )}
    </div>
  );
}
