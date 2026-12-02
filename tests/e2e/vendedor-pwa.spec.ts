import { expect, test, type Route } from "@playwright/test";
import { buildDevActor, signInAsDevRole } from "./helpers/auth";

// App do vendedor instalável (PWA): manifest válido, service worker controlando o
// /vendedor e push → notificação (o push é entregue direto ao SW pelo DevTools).
// Chromium completo (headless novo): o headless-shell nega notificação sempre.
test.use({ channel: "chromium" });
test.describe.configure({ timeout: 120_000 });

const ORIGIN = "http://127.0.0.1:3100";

test("manifest, service worker e notificação do push", async ({ page, context }) => {
  await context.grantPermissions(["notifications"], { origin: ORIGIN });
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const json = (data: unknown) => route.fulfill({ json: { data, meta: { request_id: "e2e" } } });
    if (url.pathname === "/api/v1/me") return json(buildDevActor("VENDEDOR"));
    if (url.pathname === "/api/v1/vendedor/push") return json({ configurado: true, aparelhos: [] });
    return json({});
  });
  await signInAsDevRole(page, "VENDEDOR", { next: "/vendedor/perfil" });
  await expect(page.getByTestId("app-vendedor-card")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("pwa-push-ligar")).toBeVisible();

  const cdp = await context.newCDPSession(page);
  const manifest = (await cdp.send("Page.getAppManifest")) as { url: string; errors: unknown[] };
  expect(manifest.url).toBe(`${ORIGIN}/vendedor.webmanifest`);
  expect(manifest.errors).toEqual([]);

  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistration("/vendedor"))?.active?.state === "activated",
    null,
    { timeout: 30_000 }
  );
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/vendedor"))?.scope);
  expect(scope).toBe(`${ORIGIN}/vendedor`);

  const registrations: Array<{ registrationId: string; scopeURL: string }> = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (event: { registrations: typeof registrations }) => registrations.push(...event.registrations));
  await cdp.send("ServiceWorker.enable");
  await expect.poll(() => registrations.some((item) => item.scopeURL.includes("/vendedor"))).toBe(true);
  const registration = registrations.find((item) => item.scopeURL.includes("/vendedor"))!;

  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: ORIGIN,
    registrationId: registration.registrationId,
    data: JSON.stringify({ title: "Preço alterado: ONIX 1.0 LT 2020/2021", body: "ABC1D23 · de R$ 65.000,00 por R$ 62.900,00", url: "/vendedor/veiculo/c-1", tag: "carro-c-1" })
  });

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration("/vendedor");
          return ((await reg?.getNotifications()) ?? []).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: (n.data as { url?: string }).url }));
        }),
      { timeout: 15_000 }
    )
    .toEqual([{ title: "Preço alterado: ONIX 1.0 LT 2020/2021", body: "ABC1D23 · de R$ 65.000,00 por R$ 62.900,00", tag: "carro-c-1", url: "/vendedor/veiculo/c-1" }]);

  // O aviso do administrador abre o painel; qualquer outro endereço cai no /vendedor.
  for (const [tag, url] of [["revisao", "/admin/painel"], ["fora", "/admin/usuarios"]]) {
    await cdp.send("ServiceWorker.deliverPushMessage", {
      origin: ORIGIN,
      registrationId: registration.registrationId,
      data: JSON.stringify({ title: tag, body: "", url, tag })
    });
  }
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration("/vendedor");
          const abertas = ((await reg?.getNotifications()) ?? []).map((n) => [n.tag, (n.data as { url?: string }).url]);
          return Object.fromEntries(abertas) as Record<string, string>;
        }),
      { timeout: 15_000 }
    )
    .toMatchObject({ revisao: "/admin/painel", fora: "/vendedor" });
});

test("manifest e ícones abrem sem login (fora do middleware)", async ({ request }) => {
  const manifest = await request.get("/vendedor.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as { start_url: string; scope: string; display: string; icons: Array<{ src: string; purpose: string }> };
  expect(body).toMatchObject({ start_url: "/vendedor", scope: "/vendedor", display: "standalone" });
  expect(body.icons.map((icon) => icon.purpose)).toEqual(["any", "any", "maskable"]);
  for (const icon of body.icons) expect((await request.get(icon.src)).ok()).toBe(true);

  const sw = await request.get("/vendedor-sw.js");
  expect(sw.ok()).toBe(true);
  expect(sw.headers()["service-worker-allowed"]).toBe("/vendedor");
});
