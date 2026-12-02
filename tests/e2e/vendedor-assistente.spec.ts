import { expect, test, type Page, type Route } from "@playwright/test";
import { buildDevActor, signInAsDevRole, type DevRole } from "./helpers/auth";

// Assistente do /vendedor com a API mockada: o selo lembra as pendências, o pedido por texto
// pergunta o que falta (tabela × anúncio), mostra "de → para" e só grava no Confirmar.

const CARRO = "11111111-1111-4111-8111-111111111111";
const ANUNCIO = "22222222-2222-4222-8222-222222222222";
const veiculo = { carroId: CARRO, placa: "ABC1D23", titulo: "ONIX 1.0 LT", detalhe: "PRETO · 2020/2021 · 30.500 km · R$ 42.990,00" };

const pedido = {
  acao: "alterar",
  veiculo: { placa: null, modelo: "onix", cor: "preto", ano: null, km: 30000, preco: null },
  carroId: CARRO,
  campo: "preco",
  valor: 40990,
  alvoPreco: null,
  pendencia: null,
  itemEnvelope: null,
  observacao: null,
  texto: "altere o ônix preto 30km para 40.990"
};

const propostaPreco = {
  tipo: "proposta",
  texto: "Confira antes de confirmar:",
  veiculo,
  linhas: [{ rotulo: "Preço de tabela", de: "R$ 42.990,00", para: "R$ 40.990,00" }],
  avisos: ["O anúncio continua com R$ 42.990,00 e vira pendência."],
  confirmar: "Confirmar",
  acao: { tipo: "preco", carroId: CARRO, motivo: pedido.texto, alvo: "tabela", para: 40990, de: { tabela: 42990, anuncio: 42990 } }
};

const propostaPendencia = {
  tipo: "proposta",
  texto: "Lembrete: o anúncio ficou diferente da tabela.",
  veiculo,
  linhas: [{ rotulo: "Preço do anúncio", de: "R$ 42.990,00", para: "R$ 40.990,00" }],
  avisos: [],
  confirmar: "Sim, já troquei",
  acao: { tipo: "pendencia_preco", carroId: CARRO, motivo: "", anuncioId: ANUNCIO, para: 40990 }
};

type Registro = { perguntas: Array<Record<string, unknown>>; confirmados: Array<{ acao: { tipo: string; alvo?: string } }> };

async function abrir(page: Page, role: DevRole, opcoes: { reter?: boolean } = {}): Promise<Registro> {
  const registro: Registro = { perguntas: [], confirmados: [] };
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const post = route.request().method() === "POST";
    const json = (data: unknown) => route.fulfill({ json: { data, meta: { request_id: "e2e" } } });
    if (url.pathname === "/api/v1/me") return json(buildDevActor(role));
    if (url.pathname === "/api/v1/vendedor/veiculos") return json({ itens: [], total: 0, contagens: null });
    if (url.pathname === "/api/v1/vendedor/assistente" && !post) {
      return json({
        iaDisponivel: true,
        podeAlterarVeiculo: role !== "VENDEDOR",
        pendencias: {
          precos: [{ veiculo, anuncioId: ANUNCIO, de: 42990, para: 40990 }],
          fotos: [{ veiculo }],
          envelopes: [{ veiculo, item: "envelope", itemLabel: "Envelope", situacao: "com o despachante", desde: "2026-12-01T12:00:00Z", usuario: "Ana" }]
        }
      });
    }
    if (url.pathname === "/api/v1/vendedor/assistente") {
      const body = route.request().postDataJSON() as Record<string, unknown> & { pedido?: typeof pedido };
      registro.perguntas.push(body);
      if (body.pedido?.acao === "confirmar_pendencia") return json(propostaPendencia);
      if (body.pedido) return json(propostaPreco);
      return json({
        tipo: "escolher",
        texto: "R$ 40.990,00 é o preço de tabela, do anúncio ou os dois?",
        opcoes: [
          { label: "Tabela e anúncio", detalhe: null, pedido: { ...pedido, alvoPreco: "ambos" } },
          { label: "Só a tabela", detalhe: null, pedido: { ...pedido, alvoPreco: "tabela" } }
        ]
      });
    }
    if (url.pathname === "/api/v1/vendedor/assistente/confirmar") {
      const body = route.request().postDataJSON() as Registro["confirmados"][number];
      registro.confirmados.push(body);
      if (opcoes.reter) return json({ texto: "Enviado ao administrador para aprovação: preço muda mais de R$ 5.000. Nada foi alterado ainda.", proximo: null });
      return json(
        body.acao.tipo === "preco"
          ? { texto: "Pronto: ABC1D23 com R$ 40.990,00 (tabela).", proximo: propostaPendencia }
          : { texto: "Pronto: o anúncio agora está com R$ 40.990,00.", proximo: null }
      );
    }
    return json({});
  });
  await signInAsDevRole(page, role, { next: "/vendedor" });
  await expect(page.getByTestId("assistente-selo")).toHaveText("3", { timeout: 60_000 });
  await page.getByTestId("assistente-abrir").click();
  await expect(page.getByTestId("assistente-painel")).toBeVisible();
  return registro;
}

test.describe.configure({ timeout: 120_000 });

test("preço por texto: pergunta tabela × anúncio, mostra de → para e só grava no Confirmar", async ({ page }) => {
  const registro = await abrir(page, "SECRETARIO");
  await page.getByTestId("assistente-texto").fill(pedido.texto);
  await page.getByTestId("assistente-enviar").click();
  await page.getByTestId("assistente-opcao").filter({ hasText: "Só a tabela" }).click();

  const proposta = page.getByTestId("assistente-proposta").first();
  await expect(proposta).toContainText("ABC1D23");
  await expect(proposta).toContainText("R$ 40.990,00");
  await expect(proposta).toContainText("vira pendência");
  expect(registro.confirmados).toEqual([]);
  expect(registro.perguntas).toEqual([{ texto: pedido.texto }, { pedido: { ...pedido, alvoPreco: "tabela" } }]);

  await proposta.getByTestId("assistente-confirmar").click();
  await expect.poll(() => registro.confirmados.map((item) => item.acao.tipo)).toEqual(["preco"]);
  await expect(page.getByTestId("assistente-painel")).toContainText("Pronto: ABC1D23");

  // O lembrete do anúncio já vem com a confirmação pronta.
  await page.getByRole("button", { name: "Sim, já troquei" }).click();
  await expect.poll(() => registro.confirmados.map((item) => item.acao.tipo)).toEqual(["preco", "pendencia_preco"]);
  await expect(page.getByTestId("assistente-painel")).toContainText("o anúncio agora está com");
  await expect(page.getByTestId("assistente-confirmar")).toHaveCount(0);
});

test("pedido retido: a resposta diz que foi ao administrador e não sobra nada para confirmar", async ({ page }) => {
  const registro = await abrir(page, "SECRETARIO", { reter: true });
  await page.getByTestId("assistente-texto").fill(pedido.texto);
  await page.getByTestId("assistente-enviar").click();
  await page.getByTestId("assistente-opcao").filter({ hasText: "Só a tabela" }).click();
  await page.getByTestId("assistente-confirmar").click();
  await expect.poll(() => registro.confirmados.length).toBe(1);
  await expect(page.getByTestId("assistente-painel")).toContainText("Enviado ao administrador");
  await expect(page.getByTestId("assistente-painel")).toContainText("Nada foi alterado ainda");
  await expect(page.getByTestId("assistente-confirmar")).toHaveCount(0);
});

test("pendência pela lista: cancelar não grava; confirmar grava uma vez", async ({ page }) => {
  const registro = await abrir(page, "VENDEDOR");
  await expect(page.getByTestId("assistente-painel")).toContainText("preço e dados do veículo são com o secretário ou o gerente");
  await page.getByTestId("assistente-grupo-precos").locator("summary").click();
  await page.getByRole("button", { name: "Já troquei", exact: true }).click();
  await page.getByTestId("assistente-cancelar").click();
  await expect(page.getByTestId("assistente-painel")).toContainText("Nada foi alterado");
  expect(registro.confirmados).toEqual([]);

  await page.getByRole("button", { name: "Já troquei", exact: true }).click();
  await page.getByTestId("assistente-confirmar").click();
  await expect.poll(() => registro.confirmados.length).toBe(1);
  expect(registro.confirmados[0].acao).toEqual(propostaPendencia.acao);
});
