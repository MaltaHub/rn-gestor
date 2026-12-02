import type { Metadata } from "next";
import { AuthSessionProvider } from "@/components/auth/auth-provider";
import { AssistenteFlutuante } from "@/components/vendedor/assistente/assistente-flutuante";
import { GlobalErrorListener } from "@/components/shared/global-error-listener";
import { VercelMetricas } from "@/components/shared/vercel-metricas";
import { DialogHost } from "@/components/ui/dialog/confirm";
import "./globals.css";
import "@/styles/anuncio-insights.css";

export const metadata: Metadata = {
  title: "RN Gestor Web",
  description: "Gestao comercial moderna com Vercel + Supabase"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <GlobalErrorListener />
        <AuthSessionProvider>
          {children}
          <AssistenteFlutuante />
        </AuthSessionProvider>
        <DialogHost />
        {process.env.VERCEL_ENV === "production" ? <VercelMetricas /> : null}
      </body>
    </html>
  );
}
