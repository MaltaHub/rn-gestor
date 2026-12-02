/*
 * Service worker do app do vendedor (escopo /vendedor).
 * - Instalação: guarda só a página offline e os ícones. NADA de dados da API em cache
 *   (preço, cliente e documentos são sensíveis e mudam o tempo todo).
 * - Navegação sem rede: mostra /vendedor-offline.html.
 * - Push: mostra a notificação; o clique abre (ou foca) a ficha do veículo.
 */
const CACHE = "rn-vendedor-v1";
const OFFLINE_URL = "/vendedor-offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/vendedor-192.png", "/icons/vendedor-badge-96.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("rn-vendedor-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Roberto Automóveis", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Roberto Automóveis";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/vendedor-192.png",
      badge: "/icons/vendedor-badge-96.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      lang: "pt-BR",
      data: { url: typeof data.url === "string" && /^\/(vendedor|admin\/painel)(\/|\?|$)/.test(data.url) ? data.url : "/vendedor" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/vendedor", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const aberta = windows.find((client) => client.url.startsWith(self.location.origin + "/vendedor"));
      if (aberta) return aberta.focus().then((client) => client.navigate(url));
      return self.clients.openWindow(url);
    })
  );
});
