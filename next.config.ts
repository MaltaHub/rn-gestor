import type { NextConfig } from "next";

// Só o que não quebra o app: CSP completa (scripts/conexões) exigiria mapear Supabase Storage,
// workers do OCR/PDF e blobs. frame-ancestors/X-Frame-Options barram clickjacking; a pré-
// visualização de arquivos é um iframe NOSSO apontando para o Storage, que não é afetada.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Chromium headless do PDF do estoque (WhatsApp): fora do bundle e com o binário junto.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    "/api/v1/whatsapp/webhook": ["./node_modules/@sparticuz/chromium/bin/**"]
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  }
};

export default nextConfig;
