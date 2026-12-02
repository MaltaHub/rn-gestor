"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import type { RequestAuth } from "@/components/ui-grid/types";
import { confirmarAssistente, desfazerAssistente, perguntarAssistente } from "@/components/vendedor/assistente/api";
import { AssistenteArquivos } from "@/components/vendedor/assistente/assistente-arquivos";
import { AssistenteLote, Avisos, Linhas } from "@/components/vendedor/assistente/assistente-lote";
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

/** Pergunta ou proposta que ainda espera a pessoa (pendência já confirmada foi respondida). */
function emAberto(item: ItemConversa, marcas: Record<string, Marca>): boolean {
  if (item.de !== "assistente" || item.encerrada) return false;
  const { resposta } = item;
  if (resposta.tipo === "escolher" || resposta.tipo === "lote") return true;
  if (resposta.tipo !== "proposta") return false;
  const chave = chaveDaAcao(resposta.acao);
  return !chave || !(chave in marcas);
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
    const abertas = new Set(conversa.filter((item) => emAberto(item, marcas)).map((item) => item.id));
    incluirNaConversa({ de: "pessoa", texto: pergunta });
    void executar(async () => {
      const resposta = await perguntarAssistente(auth, { texto: pergunta });
      // Novo pedido: o que ficou sem resposta deixa de valer. Texto não entendido não derruba nada.
      if (!(resposta.tipo === "mensagem" && resposta.semPedido)) {
        atualizarAssistente((atual) => ({
          conversa: atual.conversa.map((item) => (item.de === "assistente" && abertas.has(item.id) ? { ...item, encerrada: true, substituida: true } : item))
        }));
      }
      return resposta;
    });
  }

  function escolher(item: ItemConversa, label: string, pedido: Pedido) {
    encerrar(item.id);
    incluirNaConversa({ de: "pessoa", texto: label });
    void executar(() => perguntarAssistente(auth, { pedido }));
  }

  /** `marca` = pendência com botão de ida e volta; na lista, o próprio botão responde (sem rolar a conversa). */
  function confirmar(acao: AcaoAssistente, marca: string | null, naLista = true) {
    void executar(async () => {
      const resultado = await confirmarAssistente(auth, [acao]);
      const confirmada = Boolean(marca && resultado.desfazer);
      if (marca && resultado.retido) marcar(marca, { estado: "retida" });
      else if (marca && resultado.desfazer) marcar(marca, { estado: "confirmada", desfazer: resultado.desfazer });
      if (!confirmada || !naLista) dizer(resultado.texto);
      avisarDadosAlterados();
      return resultado.proximo;
    }, false);
  }

  function confirmarLote(item: ItemConversa, acoes: AcaoAssistente[], rotulo: string) {
    encerrar(item.id);
    incluirNaConversa({ de: "pessoa", texto: rotulo });
    void executar(async () => {
      const resultado = await confirmarAssistente(auth, acoes);
      dizer(resultado.texto);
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
              substituida={Boolean(item.substituida)}
              ocupado={ocupado}
              marcas={marcas}
              onEscolher={(label, pedido) => escolher(item, label, pedido)}
              onConfirmar={(proposta) => confirmarProposta(item, proposta)}
              onConfirmarLote={(acoes, rotulo) => confirmarLote(item, acoes, rotulo)}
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

type RespostaProps = {
  resposta: RespostaAssistente;
  encerrada: boolean;
  substituida: boolean;
  ocupado: boolean;
  marcas: Record<string, Marca>;
  onEscolher: (label: string, pedido: Pedido) => void;
  onConfirmar: (proposta: PropostaAssistente) => void;
  onConfirmarLote: (acoes: AcaoAssistente[], rotulo: string) => void;
  onCancelar: () => void;
  onConfirmarPendencia: (acao: AcaoAssistente, marca: string | null) => void;
  onDesfazer: (marca: string, dados: Extract<Marca, { estado: "confirmada" }>) => void;
  onDesfazerProposta: (marca: string, dados: Extract<Marca, { estado: "confirmada" }>) => void;
};

function Resposta(props: RespostaProps) {
  const conteudo = <ConteudoResposta {...props} />;
  if (!props.substituida) return conteudo;
  return (
    <div className={styles.substituida} data-testid="assistente-substituida">
      {conteudo}
      <p className={styles.nota}>Não respondido: você fez outro pedido.</p>
    </div>
  );
}

function ConteudoResposta({
  resposta,
  encerrada,
  ocupado,
  marcas,
  onEscolher,
  onConfirmar,
  onConfirmarLote,
  onCancelar,
  onConfirmarPendencia,
  onDesfazer,
  onDesfazerProposta
}: RespostaProps) {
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

  if (resposta.tipo === "lote") {
    return <AssistenteLote resposta={resposta} encerrada={encerrada} ocupado={ocupado} onConfirmar={onConfirmarLote} onCancelar={onCancelar} />;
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
        <Linhas linhas={resposta.linhas} />
        <Contextos contextos={resposta.contextos ?? []} />
        <Avisos avisos={resposta.avisos} />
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
