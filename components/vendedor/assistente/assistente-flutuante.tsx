"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuthSessionState } from "@/components/auth/auth-provider";
import { carregarAssistente, definirDono, useAssistente } from "@/components/vendedor/assistente/assistente-store";
import { useDadosAlterados } from "@/components/vendedor/dados-alterados";
import { useVendedorAuth } from "@/components/vendedor/use-vendedor-auth";

const AssistentePainel = dynamic(() => import("@/components/vendedor/assistente/assistente-painel").then((m) => m.AssistentePainel), { ssr: false });

/** Páginas sem login: o assistente não aparece. */
const PUBLICAS = /^\/(login|redefinir-senha|catalogo|galeria)(\/|$)/;

/** Fica no layout raiz: aberto no /vendedor, o assistente acompanha a pessoa pelas outras páginas. */
export function AssistenteFlutuante() {
  const pathname = usePathname() ?? "/";
  const { actor } = useAuthSessionState();
  const auth = useVendedorAuth();
  const { aberto } = useAssistente();
  const quem = actor ? `${actor.authUserId}:${actor.role}` : null;

  useEffect(() => definirDono(quem), [quem]);
  useDadosAlterados(() => {
    if (aberto) void carregarAssistente(auth);
  });

  if (!actor || !aberto || PUBLICAS.test(pathname)) return null;
  return <AssistentePainel auth={auth} />;
}
