"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthStatusCard } from "@/components/auth/auth-status-card";
import { useAuthSessionState } from "@/components/auth/auth-provider";
import { inicioDoCargo } from "@/lib/domain/access";
import { AuthenticatedWorkspace } from "@/components/ui-grid/authenticated-workspace";

/**
 * Landing de "/": VENDEDOR e GERENTE caem na própria área (não usam a raiz); os
 * demais cargos seguem no grid de gestão.
 */
export function HomeLanding() {
  const router = useRouter();
  const { actor, status } = useAuthSessionState();
  const destino = status === "ready" && actor ? inicioDoCargo(actor.role) : "/";

  useEffect(() => {
    if (destino !== "/") router.replace(destino);
  }, [destino, router]);

  if (destino !== "/") {
    return <AuthStatusCard title="Redirecionando" description="Abrindo a sua área." />;
  }

  return <AuthenticatedWorkspace initialView="grid" />;
}
