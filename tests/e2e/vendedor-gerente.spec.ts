import { expect, test } from "@playwright/test";
import { signInAsDevRole } from "./helpers/auth";

// Aba Gerente (/vendedor/gerente): métricas, ficha de qualquer veículo e movimentações.
test.describe.configure({ timeout: 120_000 });

test("gerente vê as métricas, abre a ficha de um veículo e as movimentações", async ({ page }) => {
  await signInAsDevRole(page, "GERENTE", { next: "/vendedor/gerente" });
  if (!page.url().includes("/vendedor/gerente")) await page.goto("/vendedor/gerente");

  await expect(page.getByTestId("vendedor-nav-briefcase")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("gerente-kpi-vendas")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("gerente-kpi-vitrine")).toContainText(/\d/);

  await page.getByTestId("gerente-periodo-12m").click();
  await expect(page.getByTestId("gerente-periodo-12m")).toHaveAttribute("aria-pressed", "true");

  // Veículos: qualquer um da lista abre a ficha completa (e o endereço guarda o carro).
  await page.getByTestId("gerente-aba-veiculos").click();
  const primeiro = page.locator('[data-testid^="gerente-veiculo-"]').first();
  await expect(primeiro).toBeVisible({ timeout: 60_000 });
  await primeiro.click();
  await expect(page.getByTestId("gerente-ficha")).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/aba=veiculos&carro=[0-9a-f-]{36}/);
  await expect(page.getByTestId("gerente-ficha-placa")).not.toBeEmpty();

  await page.getByTestId("gerente-aba-movimentacoes").click();
  await page.getByTestId("gerente-mov-tipo-vendas").click();
  await expect(page.getByTestId("gerente-mov-tipo-vendas")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("gerente-movimento").first().or(page.getByText("Nenhuma movimentação"))).toBeVisible({ timeout: 60_000 });
});

test("vendedor não vê a aba e a página e a API barram", async ({ page }) => {
  await signInAsDevRole(page, "VENDEDOR", { next: "/vendedor" });
  await expect(page.getByTestId("vendedor-nav-home")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("vendedor-nav-briefcase")).toHaveCount(0);

  await page.goto("/vendedor/gerente");
  await signInAsDevRole(page, "VENDEDOR", { next: "/vendedor/gerente" });
  await expect(page.getByTestId("gerente-restrito")).toBeVisible({ timeout: 60_000 });

  const status = await page.evaluate(async () => {
    const res = await fetch("/api/v1/gerente/resumo", {
      headers: {
        "x-auth-user-id": "11111111-1111-4111-8111-111111111111",
        "x-user-role": "VENDEDOR",
        "x-user-name": "dev-vendedor",
        "x-user-email": "vendedor@rn-gestor.local"
      }
    });
    return res.status;
  });
  expect(status).toBe(403);
});
