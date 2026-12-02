import { expect, test, type Page, type Route } from "@playwright/test";
import { buildDevActor, signInAsDevRole, type DevRole } from "./helpers/auth";

// Assistente do /vendedor com a API mockada: o selo lembra as pendências, o pedido por texto
// pergunta o que falta (tabela × anúncio), mostra "de → para" e só grava no Confirmar. O painel é
// solto (não bloqueia a página, acompanha entre telas) e a pendência se desconfirma no mesmo botão.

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
  documento: null,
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
  texto: "Você vai confirmar uma PENDÊNCIA: o preço já foi trocado no anúncio de verdade.",
  contextos: [{ onde: "Tabela", texto: "zap robertinho", autor: "Ana", quando: "2026-12-01T12:00:00Z" }],
  veiculo,
  linhas: [{ rotulo: "Preço do anúncio", de: "R$ 42.990,00", para: "R$ 40.990,00" }],
  avisos: [],
  confirmar: "Confirmar pendência",
  acao: { tipo: "pendencia_preco", carroId: CARRO, motivo: "", anuncioId: ANUNCIO, para: 40990 }
};

const propostaLocal = (carroId: string, placa: string) => ({
  tipo: "proposta",
  texto: "Confira antes de confirmar:",
  veiculo: { ...veiculo, carroId, placa },
  linhas: [{ rotulo: "Local", de: "Loja 1", para: "Galpão" }],
  avisos: [],
  confirmar: "Confirmar",
  acao: { tipo: "local", carroId, motivo: "", para: "Galpão", de: "Loja 1" }
});

const lote = {
  tipo: "lote",
  texto: "3 veículos. Confira e desmarque o que não for:",
  itens: [propostaLocal(CARRO, "ABC1D23"), propostaLocal(ANUNCIO, "DEF4G56"), propostaLocal("33333333-3333-4333-8333-333333333333", "GHI7J89")],
  avisos: ["Vários veículos de uma vez: só vale depois que o administrador aprovar."],
  confirmar: "Enviar para aprovação"
};

const arquivos = {
  tipo: "arquivos",
  titulo: "ABC1D23 · ONIX 1.0 LT",
  texto: "Documentos · ABC1D23 · ONIX 1.0 LT",
  arquivos: [{ id: "a1", nome: "crlv_virado_abc1d23.pdf", rotulo: "CRLV VIRADO", abrirUrl: "https://s.test/abrir", baixarUrl: "https://s.test/baixar" }],
  fotos: [],
  links: [{ rotulo: "Galeria de fotos", detalhe: "Link fixo", url: "/galeria/token-de-teste", compartilhavel: true }]
};

type Registro = {
  perguntas: Array<Record<string, unknown>>;
  confirmados: Array<{ acao: { tipo: string; alvo?: string }; acoes?: Array<{ carroId: string }> }>;
  desfeitos: Array<Record<string, unknown>>;
};

async function abrir(page: Page, role: DevRole, opcoes: { reter?: boolean } = {}): Promise<Registro> {
  const registro: Registro = { perguntas: [], confirmados: [], desfeitos: [] };
  let precoPendente = true;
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
          precos: precoPendente ? [{ veiculo, anuncioId: ANUNCIO, de: 42990, para: 40990, contextos: propostaPendencia.contextos }] : [],
          fotos: [{ veiculo }],
          envelopes: [{ veiculo, item: "envelope", itemLabel: "Envelope", situacao: "com o despachante", desde: "2026-12-01T12:00:00Z", usuario: "Ana" }]
        }
      });
    }
    if (url.pathname === "/api/v1/vendedor/assistente") {
      const body = route.request().postDataJSON() as Record<string, unknown> & { pedido?: typeof pedido };
      registro.perguntas.push(body);
      if (body.texto === "documentos ABC1D23") return json(arquivos);
      if (body.texto === "todos no Galpão") return json(lote);
      if (body.texto === "blablabla") return json({ tipo: "mensagem", texto: "Não entendi esse pedido.", semPedido: true });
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
      if (opcoes.reter) return json({ texto: "Enviado ao administrador para aprovação: preço muda mais de R$ 5.000. Nada foi alterado ainda.", proximo: null, retido: true });
      if (body.acao.tipo === "preco") return json({ texto: "Pronto: ABC1D23 com R$ 40.990,00 (tabela).", proximo: propostaPendencia });
      precoPendente = false;
      return json({
        texto: "Pendência confirmada: o anúncio agora está com R$ 40.990,00.",
        proximo: null,
        desfazer: { tipo: "pendencia_preco", carroId: CARRO, anuncioId: ANUNCIO }
      });
    }
    if (url.pathname === "/api/v1/vendedor/assistente/desfazer") {
      registro.desfeitos.push(route.request().postDataJSON() as Record<string, unknown>);
      precoPendente = true;
      return json({ texto: "Pendência desconfirmada: o anúncio voltou para R$ 42.990,00." });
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

  // O lembrete do anúncio já vem com a confirmação pronta, com o contexto do preço.
  const lembrete = page.getByTestId("assistente-proposta").last();
  await expect(lembrete).toContainText("PENDÊNCIA");
  await expect(lembrete.getByTestId("assistente-contexto")).toContainText("zap robertinho");
  await lembrete.getByTestId("assistente-pendencia").click();
  await expect.poll(() => registro.confirmados.map((item) => item.acao.tipo)).toEqual(["preco", "pendencia_preco"]);
  await expect(page.getByTestId("assistente-painel")).toContainText("o anúncio agora está com");
  await expect(lembrete.getByTestId("assistente-pendencia")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("assistente-confirmar")).toHaveCount(0);
});

test("vários veículos: desmarca um, envia os outros juntos para o administrador", async ({ page }) => {
  const registro = await abrir(page, "SECRETARIO", { reter: true });
  await page.getByTestId("assistente-texto").fill("todos no Galpão");
  await page.getByTestId("assistente-enviar").click();
  const cartao = page.getByTestId("assistente-lote");
  await cartao.getByRole("checkbox").last().uncheck();
  await expect(cartao.getByTestId("assistente-confirmar")).toHaveText("Enviar para aprovação (2 veículos)");
  expect(registro.confirmados).toEqual([]);
  await cartao.getByTestId("assistente-confirmar").click();
  await expect.poll(() => registro.confirmados.map((item) => item.acoes?.map((acao) => acao.carroId))).toEqual([[CARRO, ANUNCIO]]);
  await expect(page.getByTestId("assistente-painel")).toContainText("Enviado ao administrador");
  await expect(page.getByTestId("assistente-confirmar")).toHaveCount(0);
});

test("novo pedido desabilita o que ficou sem resposta; texto não entendido não derruba nada", async ({ page }) => {
  await abrir(page, "SECRETARIO");
  const enviar = async (texto: string) => {
    await page.getByTestId("assistente-texto").fill(texto);
    await page.getByTestId("assistente-enviar").click();
  };
  await enviar(pedido.texto);
  const opcao = page.getByTestId("assistente-opcao").first();
  await expect(opcao).toBeEnabled();
  await enviar("blablabla");
  await expect(page.getByTestId("assistente-painel")).toContainText("Não entendi");
  await expect(opcao).toBeEnabled();

  await enviar("todos no Galpão");
  await expect(page.getByTestId("assistente-substituida")).toContainText("Não respondido");
  await expect(opcao).toBeDisabled();
  await expect(page.getByTestId("assistente-confirmar")).toBeEnabled();

  await enviar("documentos ABC1D23");
  await expect(page.getByTestId("assistente-substituida")).toHaveCount(2);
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

  await page.getByTestId("assistente-grupo-precos").locator("summary").click();
  await page.getByTestId("assistente-grupo-precos").getByTestId("assistente-pendencia").click();
  await expect(page.getByTestId("assistente-grupo-precos")).toContainText("Com o administrador");
});

test("pendência pela lista: um toque confirma, outro desconfirma; mostra o contexto do preço", async ({ page }) => {
  const registro = await abrir(page, "VENDEDOR");
  await expect(page.getByTestId("assistente-painel")).toContainText("preço e dados do veículo são com o secretário ou o gerente");
  const grupo = page.getByTestId("assistente-grupo-precos");
  await grupo.locator("summary").click();
  await expect(grupo.getByTestId("assistente-contexto")).toContainText("zap robertinho");
  const botao = grupo.getByTestId("assistente-pendencia");
  await expect(botao).toHaveText("Confirmar pendência");

  await botao.click();
  await expect(botao).toContainText("toque para desconfirmar");
  expect(registro.confirmados.map((item) => item.acao)).toEqual([propostaPendencia.acao]);
  await expect(page.getByTestId("assistente-selo")).toHaveText("2");

  await botao.click();
  await expect(botao).toHaveText("Confirmar pendência");
  expect(registro.desfeitos).toEqual([{ pendencia: { tipo: "pendencia_preco", carroId: CARRO, anuncioId: ANUNCIO } }]);
  await expect(page.getByTestId("assistente-selo")).toHaveText("3");
});

test("painel solto: a página segue usável e a conversa acompanha entre as telas", async ({ page }) => {
  await abrir(page, "VENDEDOR");
  await expect(page.getByTestId("assistente-painel")).toHaveAttribute("aria-modal", "false");
  await page.getByTestId("assistente-texto").fill("documentos ABC1D23");
  await page.getByTestId("assistente-enviar").click();
  await expect(page.getByTestId("assistente-arquivos")).toBeVisible();

  const busca = page.getByPlaceholder("Buscar por placa, modelo ou chassi...");
  await busca.fill("onix");
  await expect(busca).toHaveValue("onix");
  await page.getByRole("link", { name: "Vender", exact: true }).click();
  await page.waitForURL("**/vendedor/vender**", { timeout: 60_000 });
  await expect(page.getByTestId("assistente-arquivos")).toContainText("CRLV VIRADO");

  await page.getByTestId("floating-minimize").click();
  await expect(page.getByTestId("assistente-texto")).toBeHidden();
  await page.getByTestId("floating-minimize").click();
  await page.getByTestId("assistente-fechar").click();
  await expect(page.getByTestId("assistente-painel")).toHaveCount(0);
  await page.getByTestId("assistente-abrir").click();
  await expect(page.getByTestId("assistente-arquivos")).toContainText("CRLV VIRADO");
});

test("documentos e links: baixar e copiar direto da conversa", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await abrir(page, "VENDEDOR");
  await page.getByTestId("assistente-texto").fill("documentos ABC1D23");
  await page.getByTestId("assistente-enviar").click();
  const resposta = page.getByTestId("assistente-arquivos");
  await expect(resposta.getByTestId("assistente-baixar")).toHaveAttribute("href", "https://s.test/baixar");
  await resposta.getByTestId("assistente-copiar").last().click();
  await expect(resposta.getByTestId("assistente-copiar").last()).toHaveText("Copiado");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^http.*\/galeria\/token-de-teste$/);
});
