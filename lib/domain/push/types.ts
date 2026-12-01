/** Um aparelho que aceitou notificações (como o próprio usuário o vê no Perfil). */
export type AparelhoPush = { id: string; endpoint: string; userAgent: string | null; criadoEm: string; ultimoEnvioEm: string | null };
