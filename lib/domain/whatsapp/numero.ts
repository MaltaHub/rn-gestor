/**
 * Número do WhatsApp em forma canônica: só dígitos, com DDI.
 *
 * Celular brasileiro antigo costuma chegar da Meta SEM o nono dígito (55 + DDD + 8
 * dígitos), enquanto o cadastro tem 9 dígitos. Canonizamos os dois lados para o
 * formato com o 9, e a resposta vai sempre para o `wa_id` exatamente como chegou.
 */
export function canonizarNumeroWhatsapp(
  bruto: string | null | undefined,
  /** "meta" = wa_id do webhook (sempre com DDI); "cadastro" = digitado no admin (aceita sem DDI). */
  origem: "meta" | "cadastro" = "meta"
): string | null {
  const texto = String(bruto ?? "").trim();
  let digitos = texto.replace(/\D/g, "");
  if (!digitos) return null;
  // Cadastro sem "+" e com 10/11 dígitos = número nacional (DDD + 8/9 dígitos).
  if (origem === "cadastro" && !texto.startsWith("+") && (digitos.length === 10 || digitos.length === 11)) digitos = `55${digitos}`;
  if (digitos.startsWith("55") && digitos.length === 12 && /[6-9]/.test(digitos[4])) {
    digitos = `${digitos.slice(0, 4)}9${digitos.slice(4)}`;
  }
  return /^[0-9]{10,15}$/.test(digitos) ? digitos : null;
}

/** Para exibir no admin: +55 (11) 99999-8888 quando brasileiro; senão +<dígitos>. */
export function formatarNumeroWhatsapp(numero: string | null | undefined): string {
  if (!numero) return "";
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(numero);
  return match ? `+55 (${match[1]}) ${match[2]}-${match[3]}` : `+${numero}`;
}
