"use client";

import { useEffect, useState } from "react";
import type { RequestAuth } from "@/components/ui-grid/types";
import { chaveResumo, emCache, fetchResumoGerente } from "@/components/vendedor/gerente/api";
import { dia, dias, dinheiro, dinheiroCurto, momento, numero } from "@/components/vendedor/gerente/format";
import { BarrasHorizontais, ColunasMensais } from "@/components/vendedor/gerente/graficos";
import { ListaMovimentos, useMovimentos } from "@/components/vendedor/gerente/movimentacoes";
import { FotosCard, RepetidosCard } from "@/components/vendedor/gerente/repetidos-fotos";
import { imprimirRelatorio, RELATORIOS_PRONTOS, type RelatorioPronto } from "@/components/shared/relatorios";
import { Icon } from "@/components/vendedor/ui/icons";
import { VeiculoThumb } from "@/components/vendedor/veiculos/veiculos-ui";
import styles from "@/components/vendedor/gerente/gerente.module.css";
import { PERIODO_LABEL, PERIODOS_RESUMO, type PeriodoResumo, type ResumoGerente } from "@/lib/domain/gerente/types";

type Direcao = "subir" | "descer";

/** Variação contra o período anterior: cor = direção × se subir é bom (com seta, nunca só cor). */
function Delta({ atual, anterior, bom = "subir", formatar }: { atual: number | null; anterior: number | null; bom?: Direcao; formatar: (v: number) => string }) {
  if (atual == null || anterior == null) return <span className={styles.delta}>sem comparação</span>;
  const diff = atual - anterior;
  if (diff === 0) return <span className={styles.delta}>igual ao anterior</span>;
  const subiu = diff > 0;
  const positivo = (subiu && bom === "subir") || (!subiu && bom === "descer");
  return (
    <span className={styles.delta} data-tom={positivo ? "bom" : "ruim"}>
      <Icon name={subiu ? "trendUp" : "trendDown"} size={13} />
      {subiu ? "+" : "−"}
      {formatar(Math.abs(diff))} vs anterior
    </span>
  );
}

function Kpi({ rotulo, valor, children, testId }: { rotulo: string; valor: string; children?: React.ReactNode; testId?: string }) {
  return (
    <div className={styles.kpi} data-testid={testId}>
      <span className={styles.kpiLabel}>{rotulo}</span>
      <strong className={styles.kpiValue}>{valor}</strong>
      {children ? <span className={styles.kpiFoot}>{children}</span> : null}
    </div>
  );
}

export function VisaoGeral({
  auth,
  onAbrirCarro,
  onVerMovimentos
}: {
  auth: RequestAuth;
  onAbrirCarro: (carroId: string) => void;
  onVerMovimentos: () => void;
}) {
  const [periodo, setPeriodo] = useState<PeriodoResumo>("mes");
  const [resumo, setResumo] = useState<ResumoGerente | null>(() => emCache<ResumoGerente>(chaveResumo("mes")));
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [recarga, setRecarga] = useState(0);
  const [medida, setMedida] = useState<"quantidade" | "faturamento">("quantidade");
  const recentes = useMovimentos(auth, "todos");
  const [imprimindo, setImprimindo] = useState<RelatorioPronto | null>(null);

  async function imprimir(id: RelatorioPronto) {
    setImprimindo(id);
    try {
      await imprimirRelatorio(auth, id);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao montar o relatório.");
    } finally {
      setImprimindo(null);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setCarregando(true);
    setErro(null);
    const guardado = emCache<ResumoGerente>(chaveResumo(periodo));
    if (guardado) setResumo(guardado);
    fetchResumoGerente(auth, periodo, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResumo(data);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setErro(err instanceof Error ? err.message : "Falha ao carregar as métricas.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCarregando(false);
      });
    return () => controller.abort();
  }, [auth, periodo, recarga]);

  const atual = resumo?.atual;
  const anterior = resumo?.anterior;
  const mesAtual = resumo?.meses.at(-1)?.mes;

  return (
    <div className={styles.scroll}>
      <div className={styles.page} data-testid="gerente-visao-geral">
        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label="Período">
            {PERIODOS_RESUMO.map((opcao) => (
              <button
                key={opcao}
                type="button"
                className={styles.chip}
                aria-pressed={periodo === opcao}
                onClick={() => setPeriodo(opcao)}
                data-testid={`gerente-periodo-${opcao}`}
              >
                {PERIODO_LABEL[opcao]}
              </button>
            ))}
          </div>
          <span className={styles.spacer} />
          {resumo ? (
            <span className={styles.hint}>
              {dia(resumo.intervalo.de)} a {dia(resumo.intervalo.ate)} · comparado com {dia(resumo.intervaloAnterior.de)} a {dia(resumo.intervaloAnterior.ate)}
            </span>
          ) : null}
          {RELATORIOS_PRONTOS.map((relatorio) => (
            <button
              key={relatorio.id}
              type="button"
              className={styles.btnGhost}
              onClick={() => void imprimir(relatorio.id)}
              disabled={imprimindo !== null}
              title={relatorio.descricao}
              data-testid={`gerente-imprimir-${relatorio.id}`}
            >
              <Icon name="printer" size={15} />
              {imprimindo === relatorio.id ? "Montando…" : `Imprimir ${relatorio.label}`}
            </button>
          ))}
          <button type="button" className={styles.btnGhost} onClick={() => setRecarga((n) => n + 1)} disabled={carregando} title="Atualizar as métricas">
            <Icon name="refresh" size={15} />
            <span className={styles.hideSm}>Atualizar</span>
          </button>
        </div>

        {erro ? <p className={styles.erro}>{erro}</p> : null}
        {!resumo && carregando ? <p className={styles.hint}>Carregando as métricas...</p> : null}

        {resumo && atual && anterior ? (
          <div data-carregando={carregando ? "true" : undefined} className={styles.fade}>
            <h3 className={styles.secTitle}>Vendas — {PERIODO_LABEL[periodo].toLowerCase()}</h3>
            <div className={styles.kpis}>
              <Kpi rotulo="Vendas" valor={numero(atual.quantidade)} testId="gerente-kpi-vendas">
                <Delta atual={atual.quantidade} anterior={anterior.quantidade} formatar={numero} />
              </Kpi>
              <Kpi rotulo="Faturamento" valor={dinheiro(atual.faturamento)} testId="gerente-kpi-faturamento">
                <Delta atual={atual.faturamento} anterior={anterior.faturamento} formatar={dinheiroCurto} />
              </Kpi>
              <Kpi rotulo="Ticket médio" valor={dinheiro(atual.ticketMedio)}>
                <Delta atual={atual.ticketMedio} anterior={anterior.ticketMedio} formatar={dinheiroCurto} />
              </Kpi>
              <Kpi rotulo="Tempo até vender" valor={dias(atual.diasAteVender)}>
                <Delta atual={atual.diasAteVender} anterior={anterior.diasAteVender} bom="descer" formatar={dias} />
              </Kpi>
              <Kpi rotulo="Entradas no estoque" valor={numero(atual.entradas)}>
                <Delta atual={atual.entradas} anterior={anterior.entradas} formatar={numero} />
              </Kpi>
            </div>

            <h3 className={styles.secTitle}>Estoque agora</h3>
            <div className={styles.kpis}>
              <Kpi rotulo="Na vitrine" valor={numero(resumo.estoque.vitrine)} testId="gerente-kpi-vitrine">
                {[resumo.estoque.semPreco > 0 ? `${resumo.estoque.semPreco} sem preço` : null, `${resumo.fotos.semFoto.length} sem foto`].filter(Boolean).join(" · ")}
              </Kpi>
              <Kpi rotulo="Valor da vitrine" valor={dinheiro(resumo.estoque.valorVitrine)}>
                pelo preço de venda
              </Kpi>
              <Kpi rotulo="Idade média" valor={dias(resumo.estoque.idadeMedia)}>
                desde a entrada
              </Kpi>
              <Kpi rotulo="Reservados" valor={numero(resumo.estoque.reservados)}>
                aguardando concluir
              </Kpi>
              <Kpi rotulo="A entregar" valor={numero(resumo.estoque.aEntregar)}>
                vendidos, sem entrega
              </Kpi>
            </div>

            <div className={styles.cols}>
              <RepetidosCard grupos={resumo.repetidos} onAbrirCarro={onAbrirCarro} />
              <FotosCard fotos={resumo.fotos} onAbrirCarro={onAbrirCarro} />
              <section className={`${styles.card} ${styles.span2}`}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Vendas por mês</h3>
                    <p className={styles.hint}>Últimos 12 meses (inclui os veículos já finalizados)</p>
                  </div>
                  <div className={styles.segment} role="group" aria-label="Medida">
                    <button type="button" aria-pressed={medida === "quantidade"} onClick={() => setMedida("quantidade")}>
                      Quantidade
                    </button>
                    <button type="button" aria-pressed={medida === "faturamento"} onClick={() => setMedida("faturamento")}>
                      Faturamento
                    </button>
                  </div>
                </header>
                <ColunasMensais
                  titulo={medida === "quantidade" ? "Vendas por mês" : "Faturamento por mês"}
                  destaque={mesAtual}
                  formatar={medida === "quantidade" ? numero : dinheiroCurto}
                  colunas={resumo.meses.map((mes) => ({
                    chave: mes.mes,
                    rotulo: mes.label,
                    valor: medida === "quantidade" ? mes.quantidade : mes.faturamento,
                    dica: `${mes.quantidade === 1 ? "1 venda" : `${mes.quantidade} vendas`} · ${dinheiro(mes.faturamento)}`
                  }))}
                />
              </section>

              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Por vendedor</h3>
                    <p className={styles.hint}>{PERIODO_LABEL[periodo]}</p>
                  </div>
                </header>
                <BarrasHorizontais
                  testId="gerente-por-vendedor"
                  vazio="Nenhuma venda no período."
                  barras={resumo.porVendedor.map((item) => ({
                    chave: item.nome,
                    rotulo: item.nome,
                    valor: item.quantidade,
                    texto: numero(item.quantidade),
                    nota: item.faturamento > 0 ? dinheiroCurto(item.faturamento) : undefined
                  }))}
                />
              </section>

              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Idade da vitrine</h3>
                    <p className={styles.hint}>Dias desde a entrada no estoque</p>
                  </div>
                </header>
                <BarrasHorizontais
                  vazio="Nenhum veículo na vitrine."
                  barras={resumo.idade.map((faixa) => ({
                    chave: faixa.faixa,
                    rotulo: faixa.label,
                    valor: faixa.quantidade,
                    texto: numero(faixa.quantidade),
                    nota: faixa.valor > 0 ? dinheiroCurto(faixa.valor) : undefined,
                    alerta: faixa.faixa === "90+"
                  }))}
                />
              </section>

              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Forma de pagamento</h3>
                    <p className={styles.hint}>{PERIODO_LABEL[periodo]}</p>
                  </div>
                </header>
                <BarrasHorizontais
                  vazio="Nenhuma venda no período."
                  barras={resumo.porForma.map((item) => ({ chave: item.forma, rotulo: item.label, valor: item.quantidade, texto: numero(item.quantidade) }))}
                />
              </section>

              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Mais tempo na vitrine</h3>
                    <p className={styles.hint}>Candidatos a revisão de preço</p>
                  </div>
                </header>
                {resumo.parados.length === 0 ? (
                  <p className={styles.vazio}>Nenhum veículo na vitrine.</p>
                ) : (
                  <ul className={styles.parados} data-testid="gerente-parados">
                    {resumo.parados.map((carro) => (
                      <li key={carro.carroId}>
                        <button type="button" className={styles.paradoRow} onClick={() => onAbrirCarro(carro.carroId)}>
                          <VeiculoThumb url={carro.coverUrl} alt="" width={44} height={33} />
                          <span className={styles.paradoBody}>
                            <span className={styles.paradoTop}>
                              <span className={styles.placaTag}>{carro.placa}</span>
                              <span className={styles.paradoModelo}>{carro.modelo ?? "Sem modelo"}</span>
                            </span>
                            <span className={styles.paradoMeta}>{dinheiro(carro.preco)}</span>
                          </span>
                          <span className={styles.paradoDias} data-alerta={carro.dias > 90 ? "true" : undefined}>
                            {carro.dias > 90 ? <Icon name="alert" size={13} /> : null}
                            {dias(carro.dias)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={styles.card}>
                <header className={styles.cardHead}>
                  <div>
                    <h3>Últimas movimentações</h3>
                    <p className={styles.hint}>Estoque, preços, vendas e documentos</p>
                  </div>
                  <button type="button" className={styles.btnLink} onClick={onVerMovimentos}>
                    Ver todas
                  </button>
                </header>
                {recentes.error ? <p className={styles.erro}>{recentes.error}</p> : null}
                {recentes.itens.length === 0 && !recentes.loading && !recentes.error ? <p className={styles.vazio}>Nada nos últimos 30 dias.</p> : null}
                <ListaMovimentos itens={recentes.itens.slice(0, 6)} onAbrirCarro={onAbrirCarro} />
              </section>
            </div>
            <p className={styles.hint}>Atualizado em {momento(resumo.geradoEm)}.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
