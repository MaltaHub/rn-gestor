"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { parseEnvelope } from "@/lib/api/http-client";
import { fetchAuthed } from "@/components/ui-grid/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import type { AparelhoPush } from "@/lib/domain/push/types";

/**
 * App do vendedor instalável (PWA) + notificações (Web Push).
 * SW em /vendedor-sw.js (raiz, fora do login) com escopo /vendedor.
 */

const SW_URL = "/vendedor-sw.js";
const SW_SCOPE = "/vendedor";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// O evento de instalação dispara cedo (antes do login terminar): guarda já no carregamento do módulo.
let installEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    notify();
  });
}

export function registrarServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }).catch((error: unknown) => {
    console.warn("[PWA] service worker não registrado", error);
  });
}

export function rodandoInstalado() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIos() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Instalação: `podeInstalar` quando o navegador ofereceu o prompt (Chrome/Edge/Android). */
export function useInstalacao() {
  const podeInstalar = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => installEvent !== null,
    () => false
  );
  const [instalado, setInstalado] = useState(false);
  useEffect(() => {
    setInstalado(rodandoInstalado());
    const media = window.matchMedia("(display-mode: standalone)");
    const onChange = () => setInstalado(rodandoInstalado());
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  async function instalar() {
    const event = installEvent;
    if (!event) return false;
    await event.prompt();
    const choice = await event.userChoice;
    installEvent = null;
    notify();
    return choice.outcome === "accepted";
  }

  return { podeInstalar, instalado, instalar };
}

// ------------------------------------------------------------------ notificações

export type PushSuporte = "ok" | "sem-suporte" | "ios-instalar";

export function suportePush(): PushSuporte {
  if (typeof window === "undefined") return "sem-suporte";
  const tem = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // iPhone só recebe push com o app na tela inicial (iOS 16.4+).
  if (isIos() && !rodandoInstalado()) return "ios-instalar";
  return tem ? "ok" : "sem-suporte";
}

function chaveVapid(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registroAtivo() {
  registrarServiceWorker();
  return navigator.serviceWorker.ready;
}

export async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (suportePush() !== "ok") return null;
  const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return registration ? registration.pushManager.getSubscription() : null;
}

function descreverAparelho() {
  const ua = navigator.userAgent;
  const navegador = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Navegador";
  const sistema = /android/i.test(ua) ? "Android" : isIos() ? "iPhone" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "";
  return sistema ? `${navegador} no ${sistema}` : navegador;
}

export async function ligarNotificacoes(auth: RequestAuth): Promise<"ok" | "negado"> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!publicKey) throw new Error("Notificações ainda não configuradas no servidor.");
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return "negado";
  const registration = await registroAtivo();
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveVapid(publicKey) }));
  const res = await fetchAuthed("/api/v1/vendedor/push", auth, {
    method: "POST",
    body: JSON.stringify({ ...subscription.toJSON(), userAgent: descreverAparelho() })
  });
  await parseEnvelope<{ ok: true }>(res);
  return "ok";
}

export async function desligarNotificacoes(auth: RequestAuth, alvo?: { id: string }) {
  if (alvo) {
    await parseEnvelope<{ ok: true }>(await fetchAuthed("/api/v1/vendedor/push", auth, { method: "DELETE", body: JSON.stringify(alvo) }));
    return;
  }
  const subscription = await inscricaoAtual();
  if (!subscription) return;
  await parseEnvelope<{ ok: true }>(
    await fetchAuthed("/api/v1/vendedor/push", auth, { method: "DELETE", body: JSON.stringify({ endpoint: subscription.endpoint }) })
  );
  await subscription.unsubscribe();
}

export async function enviarTestePush(auth: RequestAuth): Promise<{ enviados: number; aparelhos: number }> {
  const res = await fetchAuthed("/api/v1/vendedor/push/teste", auth, { method: "POST", body: "{}" });
  return parseEnvelope<{ enviados: number; aparelhos: number }>(res);
}

export async function listarAparelhosPush(auth: RequestAuth): Promise<{ configurado: boolean; aparelhos: AparelhoPush[] }> {
  const res = await fetchAuthed("/api/v1/vendedor/push", auth, { cache: "no-store" });
  return parseEnvelope<{ configurado: boolean; aparelhos: AparelhoPush[] }>(res);
}
