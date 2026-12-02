"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuthSessionState } from "@/components/auth/auth-provider";
import { FocusDialog } from "@/components/ui/dialog/focus-dialog";
import { FichaGerenteView } from "@/components/vendedor/gerente/ficha-gerente";
import { MovimentacoesView } from "@/components/vendedor/gerente/movimentacoes";
import { VisaoGeral } from "@/components/vendedor/gerente/visao-geral";
import { Icon, type IconName } from "@/components/vendedor/ui/icons";
import { useVendedorAuth } from "@/components/vendedor/use-vendedor-auth";
import { useVeiculosVendedor } from "@/components/vendedor/use-veiculos";
import { VeiculoFiltros, VeiculoLista } from "@/components/vendedor/veiculos/veiculos-ui";
import styles from "@/components/vendedor/gerente/gerente.module.css";
import { hasRequiredRole } from "@/lib/domain/access";
import { SITUACAO_FILTROS, type SituacaoFiltro } from "@/lib/domain/vendedor/types";

type Aba = "geral" | "veiculos" | "movimentacoes";

const ABAS: Array<{ id: Aba; label: string; icon: IconName }> = [
  { id: "geral", label: "Visão geral", icon: "chart" },
  { id: "veiculos", label: "Veículos", icon: "car" },
  { id: "movimentacoes", label: "Movimentações", icon: "activity" }
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lerAba(value: string | null): Aba {
  return value === "veiculos" || value === "movimentacoes" ? value : "geral";
}

/**
 * /vendedor/gerente — só GERENTE+ (as rotas /api/v1/gerente/** também barram).
 * A aba e o veículo aberto ficam no endereço (?aba=veiculos&carro=<id>): o
 * link da ficha pode ser compartilhado e o "voltar" do navegador funciona.
 */
export function GerenteWorkspace() {
  const { actor } = useAuthSessionState();
  const auth = useVendedorAuth();
  const router = useRouter();
  const pathname = usePathname() || "/vendedor/gerente";
  const searchParams = useSearchParams();
  const aba = lerAba(searchParams.get("aba"));
  const carroParam = searchParams.get("carro");
  const carroId = carroParam && UUID.test(carroParam) ? carroParam : null;

  const navegar = useCallback(
    (proxima: Aba, carro: string | null = null) => {
      const query = new URLSearchParams();
      if (proxima !== "geral") query.set("aba", proxima);
      if (carro) query.set("carro", carro);
      const search = query.toString();
      router.push(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [pathname, router]
  );

  const abrirCarro = useCallback((id: string) => navegar("veiculos", id), [navegar]);
  // Das outras seções o veículo abre num pop-up lateral, sem sair de onde está.
  const [painelId, setPainelId] = useState<string | null>(null);

  if (!actor || !hasRequiredRole(actor.role, "GERENTE")) {
    return (
      <div className={styles.restrito} data-testid="gerente-restrito">
        <Icon name="lock" size={28} />
        <h2>Área do gerente</h2>
        <p>Esta aba é exclusiva do gerente.</p>
        <Link href="/vendedor" className={styles.btnGhost}>
          Voltar ao início
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.workspace} data-testid="gerente-workspace">
      <div className={styles.tabsBar}>
        <h2 className={styles.titulo}>
          <Icon name="briefcase" size={18} />
          Gerente
        </h2>
        <nav className={styles.tabs} aria-label="Seções do gerente">
          {ABAS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={styles.tab}
              aria-current={aba === item.id ? "page" : undefined}
              onClick={() => navegar(item.id, item.id === "veiculos" ? carroId : null)}
              data-testid={`gerente-aba-${item.id}`}
            >
              <Icon name={item.icon} size={16} />
              {item.label}
            </button>
          ))}
        </nav>
      </div>
      <div className={styles.content}>
        {aba === "geral" ? <VisaoGeral auth={auth} onAbrirCarro={setPainelId} onVerMovimentos={() => navegar("movimentacoes")} /> : null}
        {aba === "veiculos" ? <VeiculosView carroId={carroId} onAbrir={abrirCarro} onFechar={() => navegar("veiculos")} /> : null}
        {aba === "movimentacoes" ? <MovimentacoesView auth={auth} onAbrirCarro={setPainelId} /> : null}
      </div>
      <FocusDialog open={painelId !== null} onClose={() => setPainelId(null)} title="Veículo" side testId="gerente-painel">
        {painelId ? (
          <div className={styles.painel}>
            <FichaGerenteView
              auth={auth}
              carroId={painelId}
              onAbrirNaLista={() => {
                setPainelId(null);
                abrirCarro(painelId);
              }}
            />
          </div>
        ) : null}
      </FocusDialog>
    </div>
  );
}

/** Qualquer carro (todas as situações, repasse incluído): lista à esquerda, ficha à direita. */
function VeiculosView({ carroId, onAbrir, onFechar }: { carroId: string | null; onAbrir: (id: string) => void; onFechar: () => void }) {
  const auth = useVendedorAuth();
  const [q, setQ] = useState("");
  const [situacao, setSituacao] = useState<SituacaoFiltro>("todos");
  const lista = useVeiculosVendedor(auth, { situacao, q });

  return (
    <div className={styles.split} data-aberto={carroId ? "true" : undefined}>
      <aside className={styles.splitList}>
        <VeiculoFiltros
          q={q}
          onQ={setQ}
          situacao={situacao}
          onSituacao={setSituacao}
          contagens={lista.contagens}
          opcoes={SITUACAO_FILTROS}
          buscando={Boolean(q.trim())}
          placeholder="Placa, modelo ou chassi (todos os veículos)"
          testIdPrefix="gerente-veiculos"
        />
        <VeiculoLista
          itens={lista.itens}
          selecionadoId={carroId}
          onSelecionar={(item) => onAbrir(item.carroId)}
          loading={lista.loading}
          error={lista.error}
          hasMore={lista.hasMore}
          onLoadMore={lista.loadMore}
          vazio="Nenhum veículo encontrado."
          testIdPrefix="gerente-veiculo"
        />
      </aside>
      <section className={styles.splitDetail}>
        {carroId ? (
          <FichaGerenteView auth={auth} carroId={carroId} onVoltar={onFechar} />
        ) : (
          <div className={styles.placeholder}>
            <Icon name="car" size={32} strokeWidth={1.4} />
            <p>Escolha um veículo para ver a ficha completa: compra, documentação, vendas, preço e tudo que aconteceu com ele.</p>
          </div>
        )}
      </section>
    </div>
  );
}
