"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import type { RequestAuth } from "@/components/ui-grid/types";
import { confirmarAssistente, perguntarAssistente } from "@/components/vendedor/assistente/api";
import { avisarDadosAlterados } from "@/components/vendedor/dados-alterados";
import { formatPreco } from "@/components/vendedor/format";
import { Icon } from "@/components/vendedor/ui/icons";
import type { EstadoAssistente, Pedido, PendenciasAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

const VISIVEIS = 5;

type ItemConversa =
  | { id: number; de: "pessoa"; texto: string }
  | { id: number; de: "assistente"; resposta: RespostaAssistente; encerrada?: boolean };

function pedidoDePendencia(pendencia: NonNullable<Pedido["pendencia"]>, carroId: string, itemEnvelope: Pedido["itemEnvelope"] = null): Pedido {
  return {
    acao: "confirmar_pendencia",
    veiculo: { placa: null, modelo: null, cor: null, ano: null, km: null, preco: null },
    carroId,
    campo: null,
    valor: null,
    alvoPreco: null,
    pendencia,
    itemEnvelope,
    observacao: null,
    texto: ""
  };
}

/**
 * Assistente do /vendedor: as pendências no topo e, embaixo, a conversa. Nada é gravado sem
 * a pessoa tocar em confirmar na proposta "de → para".
 */
export function AssistentePainel({
  auth,
  estado,
  erroEstado,
  onClose
}: {
  auth: RequestAuth;
  estado: EstadoAssistente | null;
  erroEstado: string | null;
  onClose: () => void;
}) {
  const [conversa, setConversa] = useState<ItemConversa[]>([]);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const proximoId = useRef(1);
  const campoRef = useRef<HTMLInputElement | null>(null);
  const fimRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (conversa.length > 0) fimRef.current?.scrollIntoView({ block: "end" });
  }, [conversa]);

  const incluir = (item: { de: "pessoa"; texto: string } | { de: "assistente"; resposta: RespostaAssistente }) =>
    setConversa((anterior) => [...anterior, { ...item, id: proximoId.current++ }]);
  // Escolheu ou confirmou: a proposta fica como registro, sem botões.
  const encerrar = (id: number) => setConversa((anterior) => anterior.map((item) => (item.id === id && item.de === "assistente" ? { ...item, encerrada: true } : item)));

  async function responder(chamada: () => Promise<RespostaAssistente | null>) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const resposta = await chamada();
      if (resposta) incluir({ de: "assistente", resposta });
    } catch (err) {
      incluir({ de: "assistente", resposta: { tipo: "mensagem", texto: err instanceof Error ? err.message : "Falha ao falar com o assistente." } });
    } finally {
      setOcupado(false);
      campoRef.current?.focus();
    }
  }

  function enviar(event: FormEvent) {
    event.preventDefault();
    const pergunta = texto.trim();
    if (!pergunta || ocupado) return;
    setTexto("");
    incluir({ de: "pessoa", texto: pergunta });
    void responder(() => perguntarAssistente(auth, { texto: pergunta }));
  }

  function escolher(item: ItemConversa, label: string, pedido: Pedido) {
    encerrar(item.id);
    incluir({ de: "pessoa", texto: label });
    void responder(() => perguntarAssistente(auth, { pedido }));
  }

  function confirmar(item: ItemConversa, proposta: Extract<RespostaAssistente, { tipo: "proposta" }>) {
    encerrar(item.id);
    incluir({ de: "pessoa", texto: proposta.confirmar });
    void responder(async () => {
      const resultado = await confirmarAssistente(auth, proposta.acao);
      avisarDadosAlterados();
      incluir({ de: "assistente", resposta: { tipo: "mensagem", texto: resultado.texto } });
      return resultado.proximo;
    });
  }

  const confirmarPendencia = (pedido: Pedido) => void responder(() => perguntarAssistente(auth, { pedido }));

  return (
    <FocusDialog
      open
      onClose={onClose}
      title="Assistente"
      subtitle="Altera um veículo por vez e cuida das pendências. Só grava quando você confirma."
      size="md"
      side
      testId="assistente-painel"
      initialFocusRef={campoRef}
      footer={
        <form className={styles.form} onSubmit={enviar}>
          <input
            ref={campoRef}
            value={texto}
            onChange={(event) => setTexto(event.target.value)}
            maxLength={300}
            placeholder={estado && !estado.iaDisponivel ? "Pedidos por texto ainda não ligados" : "Ex.: altere o ônix preto 30km para 40.990"}
            aria-label="Pedido ao assistente"
            data-testid="assistente-texto"
          />
          <button type="submit" className={`${dialogStyles.btn} ${dialogStyles.primary}`} disabled={ocupado || !texto.trim()} aria-label="Enviar" data-testid="assistente-enviar">
            <Icon name="send" size={16} />
          </button>
        </form>
      }
    >
      {erroEstado ? <p className={dialogStyles.error}>{erroEstado}</p> : null}
      {estado ? <Pendencias pendencias={estado.pendencias} ocupado={ocupado} onConfirmar={confirmarPendencia} titulo="Pendências" /> : null}
      {estado && !estado.podeAlterarVeiculo ? (
        <p className={dialogStyles.hint}>Seu cargo confirma pendências e registra envelopes; preço e dados do veículo são com o secretário ou o gerente.</p>
      ) : null}

      <div className={styles.conversa} aria-live="polite">
        {conversa.map((item) =>
          item.de === "pessoa" ? (
            <p key={item.id} className={styles.pessoa}>
              {item.texto}
            </p>
          ) : (
            <Resposta
              key={item.id}
              resposta={item.resposta}
              encerrada={Boolean(item.encerrada)}
              ocupado={ocupado}
              onEscolher={(label, pedido) => escolher(item, label, pedido)}
              onConfirmar={(proposta) => confirmar(item, proposta)}
              onCancelar={() => {
                encerrar(item.id);
                incluir({ de: "assistente", resposta: { tipo: "mensagem", texto: "Cancelado. Nada foi alterado." } });
              }}
              onConfirmarPendencia={confirmarPendencia}
            />
          )
        )}
        {ocupado ? <p className={styles.assistente}>…</p> : null}
        <div ref={fimRef} />
      </div>
    </FocusDialog>
  );
}

function Resposta({
  resposta,
  encerrada,
  ocupado,
  onEscolher,
  onConfirmar,
  onCancelar,
  onConfirmarPendencia
}: {
  resposta: RespostaAssistente;
  encerrada: boolean;
  ocupado: boolean;
  onEscolher: (label: string, pedido: Pedido) => void;
  onConfirmar: (proposta: Extract<RespostaAssistente, { tipo: "proposta" }>) => void;
  onCancelar: () => void;
  onConfirmarPendencia: (pedido: Pedido) => void;
}) {
  if (resposta.tipo === "mensagem") return <p className={styles.assistente}>{resposta.texto}</p>;

  if (resposta.tipo === "pendencias") {
    return (
      <div className={styles.assistente}>
        <Pendencias pendencias={resposta.pendencias} ocupado={ocupado} onConfirmar={onConfirmarPendencia} titulo={resposta.texto} />
      </div>
    );
  }

  if (resposta.tipo === "escolher") {
    return (
      <div className={styles.assistente}>
        <p className={styles.texto}>{resposta.texto}</p>
        <div className={styles.opcoes}>
          {resposta.opcoes.map((opcao) => (
            <button
              key={opcao.label}
              type="button"
              className={styles.opcao}
              disabled={encerrada || ocupado}
              onClick={() => onEscolher(opcao.label, opcao.pedido)}
              data-testid="assistente-opcao"
            >
              <strong>{opcao.label}</strong>
              {opcao.detalhe ? <small>{opcao.detalhe}</small> : null}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.assistente} data-testid="assistente-proposta">
      <p className={styles.texto}>{resposta.texto}</p>
      <div className={styles.cartao}>
        <strong>
          {resposta.veiculo.placa} · {resposta.veiculo.titulo}
        </strong>
        <small>{resposta.veiculo.detalhe}</small>
        {resposta.linhas.map((linha) => (
          <p key={linha.rotulo} className={styles.linha}>
            <span>{linha.rotulo}</span>
            <span className={styles.de}>{linha.de}</span>
            <Icon name="chevronRight" size={14} aria-label="para" />
            <strong>{linha.para}</strong>
          </p>
        ))}
        {resposta.avisos.map((aviso) => (
          <p key={aviso} className={styles.aviso}>
            <Icon name="alert" size={14} />
            {aviso}
          </p>
        ))}
        {encerrada ? null : (
          <div className={styles.acoes}>
            <button type="button" className={dialogStyles.btn} onClick={onCancelar} disabled={ocupado} data-testid="assistente-cancelar">
              Cancelar
            </button>
            <button
              type="button"
              className={`${dialogStyles.btn} ${dialogStyles.primary}`}
              onClick={() => onConfirmar(resposta)}
              disabled={ocupado}
              data-testid="assistente-confirmar"
            >
              {resposta.confirmar}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Pendencias({
  pendencias,
  ocupado,
  onConfirmar,
  titulo
}: {
  pendencias: PendenciasAssistente;
  ocupado: boolean;
  onConfirmar: (pedido: Pedido) => void;
  titulo: string;
}) {
  const grupos = [
    {
      key: "precos",
      label: "Preço do anúncio",
      itens: pendencias.precos.map((item) => ({
        key: item.anuncioId,
        veiculo: item.veiculo,
        detalhe: `anúncio ${formatPreco(item.de) ?? "vazio"} → tabela ${formatPreco(item.para) ?? "vazia"}`,
        botao: "Já troquei",
        pedido: pedidoDePendencia("preco_anuncio", item.veiculo.carroId)
      }))
    },
    {
      key: "fotos",
      label: "Sem fotos",
      itens: pendencias.fotos.map((item) => ({
        key: item.veiculo.carroId,
        veiculo: item.veiculo,
        detalhe: item.veiculo.detalhe,
        botao: "Conferir",
        pedido: pedidoDePendencia("fotos", item.veiculo.carroId)
      }))
    },
    {
      key: "envelopes",
      label: "Fora do envelope",
      itens: pendencias.envelopes.map((item) => ({
        key: `${item.veiculo.carroId}-${item.item}`,
        veiculo: item.veiculo,
        detalhe: `${item.itemLabel}: ${item.situacao}`,
        botao: item.item === "envelope" ? "Guardado" : "No envelope",
        pedido: pedidoDePendencia("envelope", item.veiculo.carroId, item.item)
      }))
    }
  ].filter((grupo) => grupo.itens.length > 0);
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});

  if (grupos.length === 0) return <p className={dialogStyles.hint}>Nenhuma pendência.</p>;

  return (
    <div className={styles.pendencias} data-testid="assistente-pendencias">
      <p className={styles.texto}>{titulo}</p>
      {grupos.map((grupo) => {
        const todos = Boolean(abertos[`${grupo.key}:todos`]);
        const itens = todos ? grupo.itens : grupo.itens.slice(0, VISIVEIS);
        return (
          <details key={grupo.key} className={styles.grupo} data-testid={`assistente-grupo-${grupo.key}`}>
            <summary>
              <span>{grupo.label}</span>
              <span className={styles.contagem}>{grupo.itens.length}</span>
            </summary>
            {itens.map((item) => (
              <div key={item.key} className={styles.pendencia}>
                <div>
                  <strong>
                    {item.veiculo.placa} · {item.veiculo.titulo}
                  </strong>
                  <small>{item.detalhe}</small>
                </div>
                <button type="button" className={dialogStyles.btn} disabled={ocupado} onClick={() => onConfirmar(item.pedido)}>
                  {item.botao}
                </button>
              </div>
            ))}
            {grupo.itens.length > itens.length ? (
              <button type="button" className={styles.mais} onClick={() => setAbertos((anterior) => ({ ...anterior, [`${grupo.key}:todos`]: true }))}>
                Ver todos ({grupo.itens.length})
              </button>
            ) : null}
          </details>
        );
      })}
    </div>
  );
}
