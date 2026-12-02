import { expect, test, type Page, type Route } from "@playwright/test";
import { buildDevActor, signInAsDevRole, type DevRole } from "./helpers/auth";
import { calcularResumo } from "../../lib/domain/gerente/metricas";

// Aba Gerente (/vendedor/gerente) com a API mockada: métricas, ficha de um
// veículo pela lista e movimentações. VENDEDOR não vê a aba e a página barra.
test.describe.configure({ timeout: 120_000 });

const CARRO_ID = "11111111-2222-4333-8444-555555555555";

const resumo = calcularResumo({
  hoje: "2026-12-15",
  periodo: "mes",
  vendas: [{ data: "2026-12-02", valor: 50_000, vendedor: "Ana", forma: "financiamento", dataEntrada: "2026-11-22" }],
  carrosEstoque: [
    { id: CARRO_ID, placa: "ABC1D23", modelo: "ONIX 1.0", preco: 65_000, dataEntrada: "2026-08-01", coverUrl: null, vitrine: true, repasse: false, fotos: false }
  ],
  entradas: ["2026-12-01"],
  reservados: 1,
  aEntregar: 2,
  geradoEm: "2026-12-15T12:00:00Z"
});

// O serviço preenche os grupos (a função pura não tem cor/km).
resumo.repetidos = [
  {
    familia: "ONIX",
    rotulo: "Onix",
    carros: [
      { carroId: CARRO_ID, placa: "ABC1D23", modelo: "ONIX 1.0", anoMod: 2021, hodometro: 45_210, preco: 65_000, fotos: false },
      { carroId: "99999999-2222-4333-8444-555555555555", placa: "XYZ9K88", modelo: "ONIX 1.0 LT", anoMod: 2022, hodometro: 30_000, preco: 70_000, fotos: true }
    ]
  }
];

const item = {
  carroId: CARRO_ID,
  placa: "ABC1D23",
  modelo: "ONIX 1.0",
  anoFab: 2020,
  anoMod: 2021,
  cor: "PRATA",
  hodometro: 45_210,
  preco: 65_000,
  estadoVenda: "DISPONÍVEL",
  proposito: "VENDA",
  coverUrl: null,
  situacao: "disponivel",
  venda: null,
  documentos: 0
};

const movimento = {
  id: "m-1",
  at: "2026-12-15T11:00:00Z",
  tabela: "carros",
  titulo: "Preço baixou",
  detalhe: "R$ 70.000 → R$ 65.000",
  tom: "preco",
  placa: "ABC1D23",
  carroId: CARRO_ID,
  autor: "Ana",
  sistema: false,
  motivo: null
};

const ficha = {
  carro: {
    id: CARRO_ID,
    placa: "ABC1D23",
    modelo: "ONIX 1.0",
    anoFab: 2020,
    anoMod: 2021,
    cor: "PRATA",
    hodometro: 45_210,
    preco: 65_000,
    chassi: null,
    renavam: null,
    estadoVenda: "DISPONÍVEL",
    proposito: "VENDA",
    anoIpvaPago: null,
    temChaveReserva: true,
    temManual: true,
    local: "Loja 1",
    coverUrl: null,
    dataEntrada: "2026-08-01",
    diasEmEstoque: 136,
    emEstoque: true,
    estadoVeiculo: "PRONTO",
    estadoAnuncio: "ANUNCIADO",
    codigoNotaFiscal: null,
    temFotos: true,
    criadoEm: "2026-08-01T12:00:00Z",
    ultimaAlteracao: "2026-12-15T11:00:00Z"
  },
  situacao: "disponivel",
  documentacao: { situacaoCrlv: "PROCURACAO", envelope: "ABERTO", valorCompra: 55_000, fornecedor: "ALD", titular: null, observacao: null },
  anuncio: { estado: "ANUNCIADO", valor: 65_000, noInstagram: false },
  vendas: [],
  precos: [{ at: "2026-12-15T11:00:00Z", antes: 70_000, depois: 65_000, autor: "Ana", motivo: null }],
  movimentos: [movimento],
  arquivos: 0,
  documentosWord: 0
};

async function mockApis(page: Page, role: DevRole) {
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const json = (data: unknown) => route.fulfill({ json: { data, meta: { request_id: "e2e" } } });
    if (url.pathname === "/api/v1/me") return json(buildDevActor(role));
    if (url.pathname === "/api/v1/gerente/resumo") return json({ ...resumo, periodo: url.searchParams.get("periodo") ?? "mes" });
    if (url.pathname === "/api/v1/gerente/movimentacoes") return json({ itens: [movimento], nextCursor: null });
    if (url.pathname === `/api/v1/gerente/veiculos/${CARRO_ID}`) return json(ficha);
    if (url.pathname === "/api/v1/vendedor/veiculos") {
      return json({ itens: [item], total: 1, contagens: { disponivel: 1, reservado: 0, vendido: 0, entregue: 0, finalizado: 0 } });
    }
    return json({});
  });
}

test("gerente vê as métricas, abre a ficha de um veículo e as movimentações", async ({ page }) => {
  await mockApis(page, "GERENTE");
  await signInAsDevRole(page, "GERENTE", { next: "/vendedor/gerente" });
  if (!page.url().includes("/vendedor/gerente")) await page.goto("/vendedor/gerente");

  await expect(page.getByTestId("vendedor-nav-briefcase")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("gerente-kpi-vendas")).toContainText("1", { timeout: 60_000 });
  await expect(page.getByTestId("gerente-kpi-vitrine")).toContainText("1");
  await expect(page.getByTestId("gerente-por-vendedor")).toContainText("Ana");

  // Repetidos: minimizados por padrão; a seção e o grupo abrem à parte.
  await expect(page.getByTestId("gerente-repetido-ONIX")).toHaveCount(0);
  await page.getByTestId("gerente-repetidos-alternar").click();
  await page.getByTestId("gerente-repetido-ONIX").click();
  await expect(page.getByTestId("gerente-repetidos")).toContainText("XYZ9K88");
  await expect(page.getByTestId("gerente-fotos-lista")).toContainText("ABC1D23");
  await page.getByTestId("gerente-fotos-com").click();
  await expect(page.getByTestId("gerente-fotos")).toContainText("Nenhum veículo com fotos.");

  await page.getByTestId("gerente-periodo-12m").click();
  await expect(page.getByTestId("gerente-periodo-12m")).toHaveAttribute("aria-pressed", "true");

  // O mais parado abre o pop-up lateral, sem sair da visão geral; dele dá para ir à aba Veículos.
  await page.getByTestId("gerente-parados").getByRole("button").first().click();
  await expect(page.getByTestId("gerente-painel").getByTestId("gerente-ficha-placa")).toHaveText("ABC1D23");
  await expect(page).not.toHaveURL(/aba=/);
  await page.getByTestId("gerente-painel-lista").click();
  await expect(page.getByTestId("gerente-painel")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`aba=veiculos&carro=${CARRO_ID}`));
  await expect(page.getByTestId("gerente-ficha-placa")).toHaveText("ABC1D23");
  await expect(page.getByTestId("gerente-ficha")).toContainText(/R\$\s55\.000/);

  await page.getByTestId("gerente-aba-movimentacoes").click();
  await page.getByTestId("gerente-mov-tipo-precos").click();
  await expect(page.getByTestId("gerente-mov-tipo-precos")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("gerente-movimento").first()).toContainText("Preço baixou");

  // O que estava aberto nos repetidos é lembrado neste navegador.
  await page.getByTestId("gerente-aba-geral").click();
  await expect(page.getByTestId("gerente-repetidos")).toContainText("XYZ9K88");
});

test("vendedor não vê a aba e a página barra", async ({ page }) => {
  await mockApis(page, "VENDEDOR");
  await signInAsDevRole(page, "VENDEDOR", { next: "/vendedor" });
  await expect(page.getByTestId("vendedor-nav-home")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("vendedor-nav-briefcase")).toHaveCount(0);

  await page.goto("/vendedor/gerente");
  await signInAsDevRole(page, "VENDEDOR", { next: "/vendedor/gerente" });
  await expect(page.getByTestId("gerente-restrito")).toBeVisible({ timeout: 60_000 });
});
