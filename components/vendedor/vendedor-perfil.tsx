"use client";

import { useAuthActionsContext, useAuthSessionState } from "@/components/auth/auth-provider";
import { useVendedorAuth } from "@/components/vendedor/use-vendedor-auth";
import { ProfilePage } from "@/components/profile/profile-page";
import { AppVendedorCard } from "@/components/vendedor/pwa/app-vendedor-card";

/** /vendedor/perfil: a mesma página do /perfil (foto, contato dos links e senha) + o app do vendedor. */
export function VendedorPerfil() {
  const { accessToken, actor } = useAuthSessionState();
  const { signOut } = useAuthActionsContext();
  const requestAuth = useVendedorAuth();

  if (!actor) return null;

  return <ProfilePage actor={actor} requestAuth={requestAuth} hasSession={Boolean(accessToken)} onSignOut={signOut} extra={<AppVendedorCard auth={requestAuth} />} />;
}
