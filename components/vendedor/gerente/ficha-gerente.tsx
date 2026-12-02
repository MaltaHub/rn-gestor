"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RequestAuth } from "@/components/ui-grid/types";
import { chaveFicha, emCache, fetchFichaGerente } from "@/components/vendedor/gerente/api";
import { dia, dias, dinheiro, momento, numero } from "@/components/vendedor/gerente/format";
import { MovimentoItem } from "@/components/vendedor/gerente/movimentacoes";
import { Icon } from "@/components/vendedor/ui/icons";
import { RepasseBadge, SituacaoBadge, VeiculoThumb } from "@/components/vendedor/veiculos/veiculos-ui";
import styles from "@/components/vendedor/gerente/gerente.module.css";
import { FORMA_LABEL } from "@/lib/domain/gerente/metricas";
import type { FichaGerente } from "@/lib/domain/gerente/types";

const ESTADO_VENDA: Record<string, string> = { aberta: "Reserva", concluida: "Concluída", cancelada: "Cancelada", obsoleta: "Obsoleta" };
const ESTAGIO: Record<string, string> = { aberto: "aguardando entrega", fechado: "entregue", na_garantia: "na garantia", finalizado: "finalizada" };
const ENTRADA: Record<string, string> = { pix: "PIX", cartao_credito: "Cartão", carro_troca: "Carro na troca", outro: "Outro" };

function Campo({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className={styles.campo}>
      <dt>{rotulo}</dt>
      <dd>{valor === null || valor === undefined || valor === "" ? "—" : valor}</dd>
    </div>
  );
}

function simNao(value: boolean | null | undefined) {
  return value == null ? "—" : value ? "Sim" : "Não";
}

/** Ficha completa do veículo para o gerente (aba Veículos). */
export function FichaGerenteView({
  auth,
  carroId,
  onVoltar,
  onAbrirNaLista
}: {
  auth: RequestAuth;
  carroId: string;
  onVoltar?: () => void;
  /** Só no pop-up lateral: leva para a aba Veículos. */
  onAbrirNaLista?: () => void;
}) {
  const [ficha, setFicha] = useState<FichaGerente | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setFicha(emCache<FichaGerente>(chaveFicha(carroId)));
    setErro(null);
    fetchFichaGerente(auth, carroId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setFicha(data);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setErro(err instanceof Error ? err.message : "Falha ao carregar o veículo.");
      });
    return () => controller.abort();
  }, [auth, carroId]);

  if (erro) return <p className={styles.erro}>{erro}</p>;
  if (!ficha) return <p className={styles.hint} role="status">Carregando a ficha do veículo...</p>;

  const { carro, documentacao, anuncio } = ficha;
  const ano = carro.anoFab && carro.anoMod && carro.anoFab !== carro.anoMod ? `${carro.anoFab}/${carro.anoMod}` : carro.anoMod ?? carro.anoFab;
  const margem = carro.preco != null && documentacao?.valorCompra != null ? carro.preco - documentacao.valorCompra : null;

  return (
    <div className={styles.ficha} data-estreita={onAbrirNaLista ? "true" : undefined} data-testid="gerente-ficha">
      {onVoltar ? (
        <button type="button" className={styles.voltar} onClick={onVoltar}>
          <Icon name="arrowLeft" size={16} />
          Voltar à lista
        </button>
      ) : null}

      <header className={styles.fichaHead}>
        <VeiculoThumb url={carro.coverUrl} alt={carro.modelo ?? carro.placa} width={120} height={90} />
        <div className={styles.fichaTitulo}>
          <div className={styles.fichaLinha}>
            <span className={styles.placaTag} data-testid="gerente-ficha-placa">
              {carro.placa}
            </span>
            <SituacaoBadge situacao={ficha.situacao} />
            {carro.proposito === "REPASSE" ? <RepasseBadge /> : null}
          </div>
          <h3>{carro.modelo ?? "Sem modelo"}</h3>
          <p className={styles.hint}>{[ano, carro.cor, carro.hodometro != null ? `${numero(carro.hodometro)} km` : null].filter(Boolean).join(" · ")}</p>
        </div>
        <div className={styles.fichaPreco}>
          <span>Preço</span>
          <strong>{dinheiro(carro.preco)}</strong>
        </div>
      </header>

      <div className={styles.fichaAcoes}>
        <Link className={styles.btnGhost} href={`/vendedor/veiculo/${carro.id}`}>
          <Icon name="image" size={15} />
          Fotos e documentos
        </Link>
        <Link className={styles.btnGhost} href={`/vendedor/vender?carro=${carro.id}`}>
          <Icon name="sale" size={15} />
          Abrir em Vender
        </Link>
        {onAbrirNaLista ? (
          <button type="button" className={styles.btnGhost} onClick={onAbrirNaLista} data-testid="gerente-painel-lista">
            <Icon name="car" size={15} />
            Abrir na aba Veículos
          </button>
        ) : null}
        <Link className={styles.btnGhost} href={`/auditoria?q=${encodeURIComponent(carro.placa)}`}>
          <Icon name="external" size={15} />
          Auditoria da placa
        </Link>
      </div>

      <div className={styles.fichaGrid}>
        <section className={styles.card}>
          <h4 className={styles.cardTitle}>Estoque</h4>
          <dl className={styles.campos}>
            <Campo rotulo="Entrada" valor={dia(carro.dataEntrada)} />
            <Campo rotulo={carro.emEstoque ? "Dias em estoque" : "Ficou em estoque"} valor={dias(carro.diasEmEstoque)} />
            <Campo rotulo="Em estoque" valor={simNao(carro.emEstoque)} />
            <Campo rotulo="Situação de venda" valor={carro.estadoVenda} />
            <Campo rotulo="Estado do veículo" valor={carro.estadoVeiculo} />
            <Campo rotulo="Local" valor={carro.local} />
            <Campo rotulo="Fotos" valor={simNao(carro.temFotos)} />
            <Campo rotulo="Chave reserva" valor={simNao(carro.temChaveReserva)} />
            <Campo rotulo="Manual" valor={simNao(carro.temManual)} />
            <Campo rotulo="IPVA pago" valor={carro.anoIpvaPago} />
            <Campo rotulo="Chassi" valor={carro.chassi} />
            <Campo rotulo="Renavam" valor={carro.renavam} />
            <Campo rotulo="Nota de entrada" valor={carro.codigoNotaFiscal} />
            <Campo rotulo="Última alteração" valor={momento(carro.ultimaAlteracao)} />
          </dl>
        </section>

        <section className={styles.card}>
          <h4 className={styles.cardTitle}>Compra e documentação</h4>
          {documentacao ? (
            <dl className={styles.campos}>
              <Campo rotulo="Valor de compra" valor={dinheiro(documentacao.valorCompra)} />
              <Campo rotulo="Diferença p/ o preço" valor={margem == null ? null : dinheiro(margem)} />
              <Campo rotulo="Fornecedor" valor={documentacao.fornecedor} />
              <Campo rotulo="CRLV" valor={documentacao.situacaoCrlv} />
              <Campo rotulo="Titular (virado)" valor={documentacao.titular} />
              <Campo rotulo="Envelope" valor={documentacao.envelope} />
              <Campo rotulo="Observação" valor={documentacao.observacao} />
            </dl>
          ) : (
            <p className={styles.vazio}>Sem registro de documentação.</p>
          )}
          <h4 className={styles.cardTitle}>Anúncio</h4>
          {anuncio ? (
            <dl className={styles.campos}>
              <Campo rotulo="Estado" valor={anuncio.estado} />
              <Campo rotulo="Valor anunciado" valor={dinheiro(anuncio.valor)} />
              <Campo rotulo="No Instagram" valor={simNao(anuncio.noInstagram)} />
            </dl>
          ) : (
            <p className={styles.vazio}>{carro.estadoAnuncio ? `Estado: ${carro.estadoAnuncio}` : "Sem anúncio."}</p>
          )}
        </section>

        <section className={styles.card}>
          <h4 className={styles.cardTitle}>Vendas ({ficha.vendas.length})</h4>
          {ficha.vendas.length === 0 ? <p className={styles.vazio}>Nenhuma venda registrada.</p> : null}
          <ul className={styles.vendas}>
            {ficha.vendas.map((venda) => (
              <li key={venda.id} className={styles.venda} data-estado={venda.estadoVenda}>
                <div className={styles.vendaTop}>
                  <strong>
                    {ESTADO_VENDA[venda.estadoVenda] ?? venda.estadoVenda}
                    {venda.estadoVenda === "concluida" && ESTAGIO[venda.estagio] ? ` · ${ESTAGIO[venda.estagio]}` : ""}
                  </strong>
                  <span>{dinheiro(venda.valorTotal)}</span>
                </div>
                <p>
                  {[venda.compradorNome, venda.compradorTelefone].filter(Boolean).join(" · ") || "Comprador não informado"}
                </p>
                <p className={styles.hint}>
                  {[
                    venda.vendedor ? `Vendedor: ${venda.vendedor}` : null,
                    FORMA_LABEL[venda.formaPagamento] ?? venda.formaPagamento,
                    venda.dataVenda ? `venda ${dia(venda.dataVenda)}` : null,
                    venda.dataEntrega ? `entrega ${dia(venda.dataEntrega)}` : null
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {venda.entradas.length > 0 ? (
                  <ul className={styles.entradas}>
                    {venda.entradas.map((entrada) => (
                      <li key={entrada.id}>
                        <span>
                          {ENTRADA[entrada.tipo] ?? entrada.tipo}
                          {entrada.troca ? ` — ${[entrada.troca.placa, entrada.troca.modelo].filter(Boolean).join(" ")}` : ""}
                        </span>
                        <span>{dinheiro(entrada.valor)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          {ficha.documentosWord > 0 ? <p className={styles.hint}>{ficha.documentosWord} documento(s) Word na venda ativa.</p> : null}
        </section>

        <section className={styles.card}>
          <h4 className={styles.cardTitle}>Histórico de preço</h4>
          {ficha.precos.length === 0 ? <p className={styles.vazio}>Sem alteração de preço nos últimos 30 dias.</p> : null}
          <ul className={styles.precos}>
            {ficha.precos.map((preco, index) => (
              <li key={`${preco.at}-${index}`}>
                <span className={styles.precoValores}>
                  {dinheiro(preco.antes)} <Icon name="chevronRight" size={12} /> <strong>{dinheiro(preco.depois)}</strong>
                </span>
                <span className={styles.hint}>
                  {preco.autor} · {momento(preco.at)}
                  {preco.motivo ? ` · “${preco.motivo}”` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${styles.card} ${styles.span2}`}>
          <h4 className={styles.cardTitle}>Linha do tempo</h4>
          {ficha.movimentos.length === 0 ? <p className={styles.vazio}>Nada registrado nos últimos 30 dias.</p> : null}
          <ul className={styles.movList}>
            {ficha.movimentos.map((movimento) => (
              <MovimentoItem key={movimento.id} movimento={movimento} mostrarPlaca={false} dataCompleta />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
