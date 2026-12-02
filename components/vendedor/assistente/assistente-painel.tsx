"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import type { RequestAuth } from "@/components/ui-grid/types";
import { confirmarAssistente, desfazerAssistente, perguntarAssistente } from "@/components/vendedor/assistente/api";
import { AssistenteArquivos } from "@/components/vendedor/assistente/assistente-arquivos";
import { BotaoPendencia, Contextos, Pendencias } from "@/components/vendedor/assistente/assistente-pendencias";
import {
  atualizarAssistente,
  chaveEnvelope,
  chavePreco,
  incluirNaConversa,
  useAssistente,
  type ItemConversa,
  type Marca
} from "@/components/vendedor/assistente/assistente-store";
import { avisarDadosAlterados } from "@/components/vendedor/dados-alterados";
import { Icon } from "@/components/vendedor/ui/icons";
import type { AcaoAssistente, Pedido, PropostaAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

/** Pendência que se confirma e desconfirma no mesmo botão; null = alteração comum. */
function chaveDaAcao(acao: AcaoAssistente): string | null {
  if (acao.tipo === "pendencia_preco") return chavePreco(acao.anuncioId);
  if (acao.tipo === "pendencia_envelope") return chaveEnvelope(acao.carroId, acao.item);
  return null;
}

const dizer = (texto: string) => incluirNaConversa({ de: "assistente", resposta: { tipo: "mensagem", texto } });

/**
 * Painel solto do assistente: pendências no topo e, embaixo, a conversa. Não cobre a página e
 * acompanha a pessoa entre as telas. Nada é gravado sem ela tocar em confirmar.
 */
export function AssistentePainel({ auth }: { auth: RequestAuth }) {
  const { estado, erro, conversa, marcas, lista, minimizado } = useAssistente();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const campoRef = useRef<HTMLInputElement | null>(null);
  const fimRef = useRef<HTMLDivElement | null>(null);
  const quantos = conversa.length;

  useEffect(() => {
    if (quantos > 0) fimRef.current?.scrollIntoView({ block: "end" });
  }, [quantos]);

  // Escolheu ou confirmou: a proposta fica como registro, sem botões.
  const encerrar = (id: number) =>
    atualizarAssistente((atual) => ({ conversa: atual.conversa.map((item) => (item.id === id && item.de === "assistente" ? { ...item, encerrada: true } : item)) }));
  const marcar = (chave: string, marca: Marca | null) =>
    atualizarAssistente((atual) => {
      const marcas = { ...atual.marcas };
      if (marca) marcas[chave] = marca;
      else delete marcas[chave];
      return { marcas };
    });

  async function executar(chamada: () => Promise<RespostaAssistente | null>, focar = true) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const resposta = await chamada();
      if (resposta) incluirNaConversa({ de: "assistente", resposta });
    } catch (err) {
      dizer(err instanceof Error ? err.message : "Falha ao falar com o assistente.");
    } finally {
      setOcupado(false);
      if (focar) campoRef.current?.focus();
    }
  }

  function enviar(event: FormEvent) {
    event.preventDefault();
    const pergunta = texto.trim();
    if (!pergunta || ocupado) return;
    setTexto("");
    incluirNaConversa({ de: "pessoa", texto: pergunta });
    void executar(() => perguntarAssistente(auth, { texto: pergunta }));
  }

  function escolher(item: ItemConversa, label: string, pedido: Pedido) {
    encerrar(item.id);
    incluirNaConversa({ de: "pessoa", texto: label });
    void executar(() => perguntarAssistente(auth, { pedido }));
  }

  /** `marca` = pendência com botão de ida e volta; na lista, o próprio botão responde (sem rolar a conversa). */
  function confirmar(acao: AcaoAssistente, marca: string | null, naLista = true) {
    void executar(async () => {
      const resultado = await confirmarAssistente(auth, acao);
      const confirmada = Boolean(marca && resultado.desfazer);
      if (marca && resultado.retido) marcar(marca, { estado: "retida" });
      else if (marca && resultado.desfazer) marcar(marca, { estado: "confirmada", desfazer: resultado.desfazer });
      if (!confirmada || !naLista) dizer(resultado.texto);
      avisarDadosAlterados();
      return resultado.proximo;
    }, false);
  }

  function desfazer(marca: string, { desfazer: alvo }: Extract<Marca, { estado: "confirmada" }>, naLista = true) {
    void executar(async () => {
      const resultado = await desfazerAssistente(auth, alvo);
      marcar(marca, null);
      if (!naLista) dizer(resultado.texto);
      avisarDadosAlterados();
      return null;
    }, false);
  }

  function confirmarProposta(item: ItemConversa, proposta: PropostaAssistente) {
    const marca = chaveDaAcao(proposta.acao);
    if (!marca) {
      encerrar(item.id);
      incluirNaConversa({ de: "pessoa", texto: proposta.confirmar });
    }
    confirmar(proposta.acao, marca, false);
  }

  return (
    <FocusDialog
      open
      onClose={() => atualizarAssistente({ aberto: false })}
      title="Assistente"
      subtitle="Pendências, alterações e documentos. Só grava quando você confirma."
      floating={{ storageKey: "vendedor-assistente-posicao", minimized: minimizado, onToggleMinimize: () => atualizarAssistente({ minimizado: !minimizado }) }}
      testId="assistente-painel"
      closeTestId="assistente-fechar"
      initialFocusRef={campoRef}
      footer={
        <form className={styles.form} onSubmit={enviar}>
          <input
            ref={campoRef}
            value={texto}
            onChange={(event) => setTexto(event.target.value)}
            maxLength={300}
            placeholder={estado && !estado.iaDisponivel ? "Pedidos por texto ainda não ligados" : "Ex.: CRLV ABC1D23, ou: altere o ônix preto para 40.990"}
            aria-label="Pedido ao assistente"
            data-testid="assistente-texto"
          />
          <button type="submit" className={`${dialogStyles.btn} ${dialogStyles.primary}`} disabled={ocupado || !texto.trim()} aria-label="Enviar" data-testid="assistente-enviar">
            <Icon name="send" size={16} />
          </button>
        </form>
      }
    >
      {erro ? <p className={dialogStyles.error}>{erro}</p> : null}
      {estado ? <Pendencias pendencias={lista} marcas={marcas} ocupado={ocupado} onConfirmar={confirmar} onDesfazer={desfazer} titulo="Pendências" /> : null}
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
              marcas={marcas}
              onEscolher={(label, pedido) => escolher(item, label, pedido)}
              onConfirmar={(proposta) => confirmarProposta(item, proposta)}
              onCancelar={() => {
                encerrar(item.id);
                dizer("Cancelado. Nada foi alterado.");
              }}
              onConfirmarPendencia={confirmar}
              onDesfazer={desfazer}
              onDesfazerProposta={(marca, dados) => desfazer(marca, dados, false)}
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
  marcas,
  onEscolher,
  onConfirmar,
  onCancelar,
  onConfirmarPendencia,
  onDesfazer,
  onDesfazerProposta
}: {
  resposta: RespostaAssistente;
  encerrada: boolean;
  ocupado: boolean;
  marcas: Record<string, Marca>;
  onEscolher: (label: string, pedido: Pedido) => void;
  onConfirmar: (proposta: PropostaAssistente) => void;
  onCancelar: () => void;
  onConfirmarPendencia: (acao: AcaoAssistente, marca: string | null) => void;
  onDesfazer: (marca: string, dados: Extract<Marca, { estado: "confirmada" }>) => void;
  onDesfazerProposta: (marca: string, dados: Extract<Marca, { estado: "confirmada" }>) => void;
}) {
  if (resposta.tipo === "mensagem") return <p className={styles.assistente}>{resposta.texto}</p>;
  if (resposta.tipo === "arquivos") return <AssistenteArquivos resposta={resposta} />;

  if (resposta.tipo === "pendencias") {
    return (
      <div className={styles.assistente}>
        <Pendencias
          pendencias={resposta.pendencias}
          marcas={marcas}
          ocupado={ocupado}
          onConfirmar={onConfirmarPendencia}
          onDesfazer={onDesfazer}
          titulo={resposta.texto}
        />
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

  const chave = chaveDaAcao(resposta.acao);
  const marca = chave ? marcas[chave] : undefined;
  return (
    <div className={styles.assistente} data-testid="assistente-proposta">
      <p className={styles.texto}>{resposta.texto}</p>
      <div className={styles.cartao} data-pendencia={chave ? "true" : undefined}>
        {chave ? <span className={styles.etiqueta}>Pendência</span> : null}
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
        <Contextos contextos={resposta.contextos ?? []} />
        {resposta.avisos.map((aviso) => (
          <p key={aviso} className={styles.aviso}>
            <Icon name="alert" size={14} />
            {aviso}
          </p>
        ))}
        {encerrada ? null : (
          <div className={styles.acoes}>
            {marca ? null : (
              <button type="button" className={dialogStyles.btn} onClick={onCancelar} disabled={ocupado} data-testid="assistente-cancelar">
                Cancelar
              </button>
            )}
            {chave ? (
              <BotaoPendencia
                marca={marca}
                ocupado={ocupado}
                rotulo={resposta.confirmar}
                onConfirmar={() => onConfirmar(resposta)}
                onDesfazer={(dados) => onDesfazerProposta(chave, dados)}
              />
            ) : (
              <button
                type="button"
                className={`${dialogStyles.btn} ${dialogStyles.primary}`}
                onClick={() => onConfirmar(resposta)}
                disabled={ocupado}
                data-testid="assistente-confirmar"
              >
                {resposta.confirmar}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
