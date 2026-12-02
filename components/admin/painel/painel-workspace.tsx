"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { decidirPedido, fetchPainel } from "@/components/admin/painel/api";
import { AuthStatusCard } from "@/components/auth/auth-status-card";
import { confirmDialog } from "@/components/ui/dialog/confirm";
import type { CurrentActor, RequestAuth, Role } from "@/components/ui-grid/types";
import { AppFrame } from "@/components/workspace/app-frame";
import { inicioDoCargo } from "@/lib/domain/access";
import type { RevisaoAssistente } from "@/lib/domain/assistente/revisoes";
import { ROTULO_MOTIVO } from "@/lib/domain/assistente/seguranca";
import type { MetricasPainel, PainelAdmin } from "@/lib/domain/painel/service";
import styles from "@/components/admin/painel/painel.module.css";

type PainelWorkspaceProps = {
  actor: CurrentActor;
  accessToken: string | null;
  devRole?: Role | null;
  onSignOut: () => void | Promise<void>;
};

const SITUACAO: Record<RevisaoAssistente["situacao"], string> = {
  PENDENTE: "Pendente",
  APROVADA: "Aprovado",
  RECUSADA: "Recusado",
  EXPIRADA: "Passou de 24 h"
};

const LINKS_VERCEL = [
  { label: "Velocidade nas telas", pagina: "speed-insights" },
  { label: "Visitas", pagina: "analytics" },
  { label: "Erros e consumo", pagina: "observability" }
];

const inteiro = (valor: number) => valor.toLocaleString("pt-BR");
const ms = (valor: number | null) => (valor == null ? "—" : `${inteiro(Math.round(valor))} ms`);
const dolar = (valor: number) =>
  `US$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: valor > 0 && valor < 1 ? 4 : 2 })}`;
const momento = (valor: string | null) => (valor ? new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const textoErro = (error: unknown) => (error instanceof Error ? error.message : "Falha inesperada.");

/** /admin/painel — pedidos do assistente para aprovar e as métricas essenciais do projeto. */
export function PainelWorkspace({ actor, accessToken, devRole = null }: PainelWorkspaceProps) {
  const auth = useMemo<RequestAuth>(() => ({ accessToken, devRole }), [accessToken, devRole]);
  const [painel, setPainel] = useState<PainelAdmin | null>(null);
  const [aviso, setAviso] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>("carregar");
  const isAdmin = actor.role === "ADMINISTRADOR";

  const carregar = useCallback(async () => {
    setOcupado("carregar");
    try {
      setPainel(await fetchPainel(auth));
    } catch (error) {
      setAviso({ tom: "erro", texto: textoErro(error) });
    } finally {
      setOcupado(null);
    }
  }, [auth]);

  useEffect(() => {
    if (isAdmin) void carregar();
  }, [carregar, isAdmin]);

  async function decidir(revisao: RevisaoAssistente, aprovar: boolean) {
    if (aprovar) {
      const ok = await confirmDialog({
        title: "Aprovar o pedido?",
        message: `${revisao.itens
          .map(({ veiculo, linhas }) => `${veiculo.placa}: ${linhas.map((linha) => `${linha.rotulo} de ${linha.de} para ${linha.para}`).join("; ")}`)
          .join(". ")}. ${revisao.itens.length > 1 ? "As alterações são gravadas" : "A alteração é gravada"} agora.`,
        confirmLabel: "Aprovar e gravar"
      });
      if (!ok) return;
    }
    setOcupado(revisao.id);
    setAviso(null);
    try {
      const { texto } = await decidirPedido(auth, revisao.id, aprovar);
      setAviso({ tom: "ok", texto });
    } catch (error) {
      setAviso({ tom: "erro", texto: textoErro(error) });
    }
    await carregar();
  }

  if (!isAdmin) {
    return (
      <AuthStatusCard title="Acesso restrito" description="O painel é exclusivo do administrador." error="Seu perfil não tem permissão para abrir o painel.">
        <Link href={inicioDoCargo(actor.role)} className="btn">
          Voltar ao início
        </Link>
      </AuthStatusCard>
    );
  }

  return (
    <AppFrame
      actor={actor}
      title="Painel"
      actions={
        <button type="button" className="btn btn-secondary" onClick={() => void carregar()} disabled={ocupado !== null}>
          {ocupado === "carregar" ? "Atualizando…" : "Atualizar"}
        </button>
      }
    >
      <div className={styles.page} data-testid="painel-page">
        {aviso ? (
          <p className={styles.aviso} data-tom={aviso.tom} role={aviso.tom === "erro" ? "alert" : "status"}>
            {aviso.texto}
          </p>
        ) : null}
        {painel ? (
          <>
            <Revisoes revisoes={painel.revisoes} ocupado={ocupado} onDecidir={(revisao, aprovar) => void decidir(revisao, aprovar)} />
            <Metricas metricas={painel.metricas} />
          </>
        ) : ocupado ? (
          <p className={styles.vazio}>Carregando…</p>
        ) : null}
      </div>
    </AppFrame>
  );
}

function Cartao({ titulo, nota, testId, children }: { titulo: string; nota?: string; testId?: string; children: ReactNode }) {
  return (
    <section className={styles.cartao} data-testid={testId}>
      <header className={styles.cartaoTopo}>
        <h2>{titulo}</h2>
        {nota ? <span>{nota}</span> : null}
      </header>
      {children}
    </section>
  );
}

function Revisoes({
  revisoes,
  ocupado,
  onDecidir
}: {
  revisoes: RevisaoAssistente[];
  ocupado: string | null;
  onDecidir: (revisao: RevisaoAssistente, aprovar: boolean) => void;
}) {
  const pendentes = revisoes.filter((revisao) => revisao.situacao === "PENDENTE");
  const anteriores = revisoes.filter((revisao) => revisao.situacao !== "PENDENTE");

  return (
    <Cartao titulo="Pedidos do assistente" nota={pendentes.length > 0 ? `${pendentes.length} para decidir` : "nenhum para decidir"} testId="painel-revisoes">
      {pendentes.map((revisao) => (
        <article key={revisao.id} className={styles.pedido} data-testid="painel-pedido">
          <div className={styles.pedidoTexto}>
            {revisao.itens.length > 0 ? null : <strong>Sem veículo</strong>}
            {revisao.itens.map(({ veiculo, linhas }, indice) => (
              <div key={`${veiculo.carroId}-${indice}`} data-testid="painel-item">
                <strong>
                  {veiculo.placa} · {veiculo.titulo}
                </strong>
                {linhas.map((linha) => (
                  <p key={linha.rotulo}>
                    {linha.rotulo}: <s>{linha.de}</s> → <b>{linha.para}</b>
                  </p>
                ))}
              </div>
            ))}
            <p className={styles.fraco}>
              {revisao.solicitante ?? "Usuário removido"}, {momento(revisao.criadoEm)}: “{revisao.texto}”
            </p>
            <p className={styles.motivos}>
              {revisao.motivos.map((motivo) => (
                <span key={motivo}>{ROTULO_MOTIVO[motivo]}</span>
              ))}
            </p>
          </div>
          <div className={styles.acoes}>
            <button type="button" className="btn btn-secondary" disabled={ocupado !== null} onClick={() => onDecidir(revisao, false)} data-testid="painel-recusar">
              Recusar
            </button>
            <button type="button" className="btn" disabled={ocupado !== null} onClick={() => onDecidir(revisao, true)} data-testid="painel-aprovar">
              {ocupado === revisao.id ? "Gravando…" : "Aprovar"}
            </button>
          </div>
        </article>
      ))}
      {anteriores.length > 0 ? (
        <details className={styles.anteriores} data-testid="painel-anteriores">
          <summary>Últimos decididos e recusados ({anteriores.length})</summary>
          <ul>
            {anteriores.map((revisao) => (
              <li key={revisao.id}>
                <span className={styles.selo} data-situacao={revisao.situacao}>
                  {SITUACAO[revisao.situacao]}
                </span>
                <span>
                  {revisao.itens.length > 0 ? `${Array.from(new Set(revisao.itens.map((item) => item.veiculo.placa))).join(", ")}: ` : ""}“{revisao.texto}”
                  <small>
                    {revisao.solicitante ?? "Usuário removido"} · {momento(revisao.criadoEm)} · {revisao.motivos.map((motivo) => ROTULO_MOTIVO[motivo]).join(", ")}
                    {revisao.decisor ? ` · por ${revisao.decisor}` : ""}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Cartao>
  );
}

function Metricas({ metricas }: { metricas: MetricasPainel }) {
  const { api, erros, ia, banco, rotas, rotinas, horas } = metricas;
  const erros24h = erros.api_24h + erros.tela_24h + erros.ia_24h + erros.rotinas_24h;
  const erros7d = erros.api_7d + erros.tela_7d + erros.ia_7d + erros.rotinas_7d;

  return (
    <>
      <div className={styles.numeros}>
        <Numero rotulo="Resposta média (24 h)" valor={ms(api.media_ms)} detalhe={`${inteiro(api.lentas)} acima de 1 s em ${inteiro(api.chamadas)} chamadas`} />
        <Numero rotulo="Erros (24 h)" valor={inteiro(erros24h)} detalhe={`${inteiro(erros7d)} em 7 dias`} alerta={erros24h > 0} />
        <Numero rotulo="Gasto da IA no mês" valor={dolar(ia.mes_usd)} detalhe={`${dolar(ia.total_usd)} no total, ${inteiro(ia.chamadas)} chamadas`} />
        <Numero rotulo="Conexões do banco" valor={`${banco.conexoes} de ${banco.conexoes_max}`} detalhe={`${inteiro(banco.tamanho_mb)} MB, cache ${inteiro(banco.cache_pct ?? 0)}%`} alerta={banco.conexoes > banco.conexoes_max * 0.8} />
      </div>

      <Cartao titulo="Velocidade de resposta por hora" nota="média das APIs, últimas 24 h">
        <Horas horas={horas} />
        <Tabela
          titulo="Rotas mais lentas (24 h)"
          colunas={["Rota", "Chamadas", "Média", "Pior", "Erros"]}
          linhas={rotas.map((rota) => [`${rota.metodo} ${rota.rota}`, inteiro(rota.chamadas), ms(rota.media_ms), ms(rota.max_ms), inteiro(rota.erros)])}
          vazio="Ainda sem medições: começam com o uso em produção."
        />
      </Cartao>

      <div className={styles.grade}>
        <Cartao titulo="Banco de dados" nota={banco.desde ? `consultas desde ${new Date(banco.desde).toLocaleDateString("pt-BR")}` : undefined}>
          <Tabela
            titulo="Operações mais lentas"
            colunas={["Operação", "Vezes", "Média"]}
            linhas={banco.lentas.map((item) => [`${item.operacao} ${item.tabela}`, inteiro(item.chamadas), ms(item.media_ms)])}
            vazio="Sem dados."
          />
          <Tabela
            titulo="Maiores tabelas"
            colunas={["Tabela", "Linhas", "Tamanho"]}
            linhas={banco.tabelas.map((item) => [item.tabela, inteiro(item.linhas), `${item.mb.toLocaleString("pt-BR")} MB`])}
            vazio="Sem dados."
          />
        </Cartao>

        <Cartao titulo="IA" nota="custo estimado, contado desde 02/12/2026">
          <Tabela
            titulo="Uso"
            colunas={["Item", "Valor"]}
            linhas={[
              ["Hoje", dolar(ia.dia_usd)],
              ["Este mês", dolar(ia.mes_usd)],
              ["Total", dolar(ia.total_usd)],
              ["Pedidos do assistente", inteiro(ia.assistente)],
              ["Pedidos do WhatsApp", inteiro(ia.whatsapp)],
              ["Tokens (entrada / saída)", `${inteiro(ia.tokens_entrada)} / ${inteiro(ia.tokens_saida)}`],
              ["Tempo médio", ms(ia.media_ms)],
              ["Falhas", inteiro(ia.falhas)]
            ]}
            vazio=""
          />
        </Cartao>

        <Cartao titulo="Erros por origem">
          <Tabela
            titulo="Contagem"
            colunas={["Origem", "24 h", "7 dias"]}
            linhas={[
              ["APIs (falha do servidor)", inteiro(erros.api_24h), inteiro(erros.api_7d)],
              ["Telas (navegador)", inteiro(erros.tela_24h), inteiro(erros.tela_7d)],
              ["IA", inteiro(erros.ia_24h), inteiro(erros.ia_7d)],
              ["Rotinas do banco", inteiro(erros.rotinas_24h), inteiro(erros.rotinas_7d)]
            ]}
            vazio=""
          />
        </Cartao>

        <Cartao titulo="Rotinas automáticas">
          <Tabela
            titulo="Última execução"
            colunas={["Rotina", "Quando", "Resultado"]}
            linhas={rotinas.map((rotina) => [
              rotina.nome.replace(/^rn-gestor-/, ""),
              momento(rotina.ultima),
              !rotina.ativa ? "Desligada" : rotina.situacao === "succeeded" ? "✓ ok" : rotina.situacao === "failed" ? "✕ falhou" : "—"
            ])}
            vazio="Sem dados."
          />
        </Cartao>
      </div>

      <Cartao titulo="Vercel" nota="abre no site da Vercel">
        <p className={styles.links}>
          {LINKS_VERCEL.map((link) => (
            <a key={link.pagina} className="btn btn-secondary" href={`https://vercel.com/d?to=${encodeURIComponent(`/[team]/[project]/${link.pagina}`)}`} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          ))}
        </p>
      </Cartao>
    </>
  );
}

function Numero({ rotulo, valor, detalhe, alerta = false }: { rotulo: string; valor: string; detalhe: string; alerta?: boolean }) {
  return (
    <div className={styles.numero} data-alerta={alerta ? "true" : undefined}>
      <span>{rotulo}</span>
      <strong>
        {alerta ? <i aria-label="atenção">!</i> : null}
        {valor}
      </strong>
      <small>{detalhe}</small>
    </div>
  );
}

/** Uma coluna por hora. A tabela de rotas, abaixo, traz os números; o valor da hora aparece ao passar ou focar. */
function Horas({ horas }: { horas: MetricasPainel["horas"] }) {
  const maior = Math.max(...horas.map((hora) => hora.media_ms ?? 0));
  if (maior === 0) return null;
  const hhmm = (valor: string) => new Date(valor).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <p className={styles.escala}>pico de {ms(maior)}</p>
      <ol className={styles.horas} aria-label="Média de resposta por hora">
        {horas.map((hora) => {
          const rotulo = `${hhmm(hora.hora)}: ${ms(hora.media_ms)}, ${inteiro(hora.chamadas)} chamadas, ${inteiro(hora.erros)} erros`;
          return (
            <li key={hora.hora} tabIndex={0} aria-label={rotulo} data-dica={rotulo}>
              <span style={{ height: `${hora.media_ms == null ? 0 : Math.max(3, (hora.media_ms / maior) * 100)}%` }} />
            </li>
          );
        })}
      </ol>
      <p className={styles.escala}>
        <span>{hhmm(horas[0].hora)}</span>
        <span>{hhmm(horas[horas.length - 1].hora)}</span>
      </p>
    </div>
  );
}

function Tabela({ titulo, colunas, linhas, vazio }: { titulo: string; colunas: string[]; linhas: string[][]; vazio: string }) {
  return (
    <div className={styles.tabela}>
      <table>
        <caption>{titulo}</caption>
        <thead>
          <tr>
            {colunas.map((coluna) => (
              <th key={coluna} scope="col">
                {coluna}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha[0]}>
              {linha.map((celula, indice) => (
                <td key={colunas[indice]}>{celula}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {linhas.length === 0 ? <p className={styles.vazio}>{vazio}</p> : null}
    </div>
  );
}
