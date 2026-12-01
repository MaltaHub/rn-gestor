import { describe, expect, it } from "vitest";
import { hostDePushPermitido, parseInscricao } from "@/lib/domain/push/service";

const keys = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };

describe("parseInscricao", () => {
  it("aceita a inscrição de um serviço de push real", () => {
    const value = parseInscricao({ endpoint: "https://fcm.googleapis.com/fcm/send/abc:123", keys, userAgent: "Chrome no Android" });
    expect(value).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/abc:123", p256dh: keys.p256dh, auth: keys.auth, userAgent: "Chrome no Android" });
  });

  it("recusa endpoint fora dos serviços de push (o servidor faria POST nele)", () => {
    expect(parseInscricao({ endpoint: "https://evil.example.com/x", keys })).toBeNull();
    expect(parseInscricao({ endpoint: "http://fcm.googleapis.com/fcm/send/x", keys })).toBeNull();
    expect(parseInscricao({ endpoint: "https://169.254.169.254/latest", keys })).toBeNull();
    expect(parseInscricao({ endpoint: "nao-e-url", keys })).toBeNull();
  });

  it("recusa chaves ausentes ou malformadas", () => {
    expect(parseInscricao({ endpoint: "https://fcm.googleapis.com/fcm/send/x" })).toBeNull();
    expect(parseInscricao({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "a b", auth: keys.auth } })).toBeNull();
    expect(parseInscricao(null)).toBeNull();
  });
});

describe("hostDePushPermitido", () => {
  it("cobre Chrome/Edge, Firefox, Safari e Windows", () => {
    expect(hostDePushPermitido("fcm.googleapis.com")).toBe(true);
    expect(hostDePushPermitido("updates.push.services.mozilla.com")).toBe(true);
    expect(hostDePushPermitido("web.push.apple.com")).toBe(true);
    expect(hostDePushPermitido("wns2-bl2p.notify.windows.com")).toBe(true);
    expect(hostDePushPermitido("fcm.googleapis.com.evil.com")).toBe(false);
    expect(hostDePushPermitido("pushapple.com")).toBe(false);
  });
});
