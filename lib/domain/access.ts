export const ROLE_ORDER = ["VENDEDOR", "SECRETARIO", "GERENTE", "ADMINISTRADOR"] as const;

export type AppRole = (typeof ROLE_ORDER)[number];

export function parseAppRole(value: string | null | undefined): AppRole | null {
  const normalized = value?.trim().toUpperCase();
  if (!normalized) return null;
  return ROLE_ORDER.includes(normalized as AppRole) ? (normalized as AppRole) : null;
}

/**
 * Explorer de Arquivos (árvore inteira + URLs assinadas). O VENDEDOR fica de fora: ele vê
 * fotos e documentos do veículo pela área do vendedor, não os documentos de todos os clientes.
 */
export const FILES_EXPLORER_MIN_ROLE: AppRole = "SECRETARIO";

export function hasRequiredRole(role: AppRole, minRole: AppRole) {
  return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(minRole);
}

/** Página inicial de cada cargo: o VENDEDOR e o GERENTE não usam a raiz (grid). */
export function inicioDoCargo(role: AppRole): string {
  if (role === "VENDEDOR") return "/vendedor";
  if (role === "GERENTE") return "/vendedor/gerente";
  return "/";
}

/** Cookie com o cargo que o ADMINISTRADOR está testando (perfil). */
export const PAPEL_TESTE_COOKIE = "rn-papel-teste";

/**
 * Cargo que vale na requisição. Só o ADMINISTRADOR testa outro cargo, e o teste só
 * REDUZ o acesso: para qualquer outro usuário o cookie é ignorado. O cargo gravado
 * não muda, então voltar a administrador não depende de ninguém.
 */
export function papelEfetivo(real: AppRole, teste: string | null | undefined): AppRole {
  return real === "ADMINISTRADOR" ? parseAppRole(teste) ?? real : real;
}
