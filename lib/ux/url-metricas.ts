/**
 * URL que vai para as métricas da Vercel: sem busca nem âncora (têm filtro, placa e token de
 * recuperação) e sem id, placa ou token de galeria no caminho.
 */
export function urlParaMetricas(url: string): string {
  try {
    const { origin, pathname } = new URL(url);
    const limpo = pathname
      .replace(/^\/galeria\/[^/]+/, "/galeria/:token")
      .split("/")
      .map((parte) => (/\d/.test(parte) || parte.length > 30 ? ":id" : parte))
      .join("/");
    return origin + limpo;
  } catch {
    return "/";
  }
}
