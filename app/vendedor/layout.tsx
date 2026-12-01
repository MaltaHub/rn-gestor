import type { Metadata, Viewport } from "next";
import "@/styles/vendedor.css";
import { VendedorShell } from "@/components/vendedor/vendedor-shell";

export const dynamic = "force-dynamic";

// App instalável (PWA): manifest e ícones ficam fora do /vendedor para o navegador
// baixá-los sem sessão (o middleware manda o /vendedor/* para o login).
export const metadata: Metadata = {
  title: "RN Vendedor",
  manifest: "/vendedor.webmanifest",
  applicationName: "RN Vendedor",
  appleWebApp: { capable: true, title: "RN Vendedor", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/vendedor-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/vendedor-512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }]
  },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = {
  themeColor: "#0b0d12",
  viewportFit: "cover"
};

export default function VendedorLayout({ children }: { children: React.ReactNode }) {
  return <VendedorShell>{children}</VendedorShell>;
}
