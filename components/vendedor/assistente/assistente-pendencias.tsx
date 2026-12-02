"use client";

import { useState } from "react";
import { dialogStyles } from "@/components/ui/dialog/focus-dialog";
import { chaveEnvelope, chavePreco, type Marca } from "@/components/vendedor/assistente/assistente-store";
import { formatPreco } from "@/components/vendedor/format";
import { Icon } from "@/components/vendedor/ui/icons";
import type { AcaoAssistente, ContextoPreco, PendenciasAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

const VISIVEIS = 5;

/** Por que o preço está assim (motivo registrado na mudança). */
export function Contextos({ contextos }: { contextos: ContextoPreco[] }) {
  return contextos.map((contexto) => (
    <p key={contexto.onde} className={styles.contexto} data-testid="assistente-contexto">
      <b>{contexto.onde}:</b> “{contexto.texto}”
      <small>
        {[contexto.autor, new Date(contexto.quando).toLocaleDateString("pt-BR")].filter(Boolean).join(", ")}
      </small>
    </p>
  ));
}

/** Confirma a pendência; marcada, o mesmo botão desconfirma. */
export function BotaoPendencia({
  marca,
  ocupado,
  rotulo = "Confirmar pendência",
  onConfirmar,
  onDesfazer
}: {
  marca: Marca | undefined;
  ocupado: boolean;
  rotulo?: string;
  onConfirmar: () => void;
  onDesfazer: (marca: Extract<Marca, { estado: "confirmada" }>) => void;
}) {
  if (marca?.estado === "retida") return <span className={styles.retida}>Com o administrador</span>;
  const confirmada = marca?.estado === "confirmada" ? marca : null;
  return (
    <button
      type="button"
      className={`${dialogStyles.btn} ${confirmada ? styles.confirmada : ""}`}
      aria-pressed={Boolean(confirmada)}
      disabled={ocupado}
      onClick={() => (confirmada ? onDesfazer(confirmada) : onConfirmar())}
      title={confirmada ? "Toque para desconfirmar" : undefined}
      data-testid="assistente-pendencia"
    >
      {confirmada ? (
        <>
          <Icon name="check" size={14} />
          <span>
            Confirmada
            <small>toque para desconfirmar</small>
          </span>
        </>
      ) : (
        rotulo
      )}
    </button>
  );
}

export function Pendencias({
  pendencias,
  marcas,
  ocupado,
  titulo,
  onConfirmar,
  onDesfazer
}: {
  pendencias: PendenciasAssistente;
  marcas: Record<string, Marca>;
  ocupado: boolean;
  titulo: string;
  onConfirmar: (acao: AcaoAssistente, marca: string | null) => void;
  onDesfazer: (marca: string, dados: Extract<Marca, { estado: "confirmada" }>) => void;
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const grupos = [
    {
      key: "precos",
      label: "Preço do anúncio",
      nota: "Confirmar = o preço já foi trocado no anúncio de verdade. O valor do anúncio aqui passa a ser o de tabela.",
      itens: pendencias.precos.map((item) => ({
        key: chavePreco(item.anuncioId),
        marca: chavePreco(item.anuncioId),
        veiculo: item.veiculo,
        detalhe: `anúncio ${formatPreco(item.de) ?? "vazio"} → tabela ${formatPreco(item.para) ?? "vazia"}`,
        contextos: item.contextos ?? [],
        rotulo: undefined as string | undefined,
        acao: { tipo: "pendencia_preco", carroId: item.veiculo.carroId, motivo: "", anuncioId: item.anuncioId, para: item.para } as AcaoAssistente
      }))
    },
    {
      key: "fotos",
      label: "Sem fotos",
      nota: "Foto não se confirma à mão: a pendência sai quando houver foto na pasta.",
      itens: pendencias.fotos.map((item) => ({
        key: `fotos:${item.veiculo.carroId}`,
        marca: null,
        veiculo: item.veiculo,
        detalhe: item.veiculo.detalhe,
        contextos: [] as ContextoPreco[],
        rotulo: "Conferir pasta",
        acao: { tipo: "pendencia_fotos", carroId: item.veiculo.carroId, motivo: "" } as AcaoAssistente
      }))
    },
    {
      key: "envelopes",
      label: "Fora do envelope",
      nota: "Confirmar = o item já voltou para o lugar.",
      itens: pendencias.envelopes.map((item) => ({
        key: chaveEnvelope(item.veiculo.carroId, item.item),
        marca: chaveEnvelope(item.veiculo.carroId, item.item),
        veiculo: item.veiculo,
        detalhe: `${item.itemLabel}: ${item.situacao}`,
        contextos: [] as ContextoPreco[],
        rotulo: undefined as string | undefined,
        acao: { tipo: "pendencia_envelope", carroId: item.veiculo.carroId, motivo: "", item: item.item } as AcaoAssistente
      }))
    }
  ].filter((grupo) => grupo.itens.length > 0);

  if (grupos.length === 0) return <p className={dialogStyles.hint}>Nenhuma pendência.</p>;

  return (
    <div className={styles.pendencias} data-testid="assistente-pendencias">
      <p className={styles.texto}>{titulo}</p>
      {grupos.map((grupo) => {
        const todos = Boolean(abertos[grupo.key]);
        const itens = todos ? grupo.itens : grupo.itens.slice(0, VISIVEIS);
        const abertas = grupo.itens.filter((item) => !item.marca || !(item.marca in marcas)).length;
        return (
          <details key={grupo.key} className={styles.grupo} data-testid={`assistente-grupo-${grupo.key}`}>
            <summary>
              <span>{grupo.label}</span>
              <span className={styles.contagem}>{abertas}</span>
            </summary>
            <p className={styles.nota}>{grupo.nota}</p>
            {itens.map((item) => {
              const { marca } = item;
              return (
                <div key={item.key} className={styles.pendencia}>
                  <div>
                    <strong>
                      {item.veiculo.placa} · {item.veiculo.titulo}
                    </strong>
                    <small>{item.detalhe}</small>
                    <Contextos contextos={item.contextos} />
                  </div>
                  <BotaoPendencia
                    marca={marca ? marcas[marca] : undefined}
                    ocupado={ocupado}
                    rotulo={item.rotulo}
                    onConfirmar={() => onConfirmar(item.acao, marca)}
                    onDesfazer={(dados) => marca && onDesfazer(marca, dados)}
                  />
                </div>
              );
            })}
            {grupo.itens.length > itens.length ? (
              <button type="button" className={styles.mais} onClick={() => setAbertos((anterior) => ({ ...anterior, [grupo.key]: true }))}>
                Ver todos ({grupo.itens.length})
              </button>
            ) : null}
          </details>
        );
      })}
    </div>
  );
}
