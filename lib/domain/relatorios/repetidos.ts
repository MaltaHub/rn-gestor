/**
 * REPETIDOS (regra do Kaic, 2026-12-01): carros DISPONÍVEIS agrupados pela
 * primeira palavra do modelo ("ONIX 1.0 LT" → ONIX, "KWID ZEN" → KWID). Entra
 * TODO grupo com pelo menos 2 carros; dentro do grupo a ordem é modelo, ano,
 * km e preço. Puro (o serviço busca os carros).
 */
import { COR_CABECALHO_PLAYGROUND, type BlocoCompacto, type RelatorioCompacto } from "@/lib/domain/relatorios/compacto";

export type CarroRepetido = {
  id: string;
  placa: string;
  modelo: string | null;
  cor: string | null;
  anoFab: number | null;
  anoMod: number | null;
  hodometro: number | null;
  preco: number | null;
  local: string | null;
};

export type GrupoRepetido = { familia: string; rotulo: string; carros: CarroRepetido[] };

export const MINIMO_REPETIDO = 2;

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat("pt-BR");

/** Primeira palavra do modelo, sem acento/pontuação, em CAIXA ALTA. Sem modelo → null. */
export function familiaDoModelo(modelo: string | null | undefined): string | null {
  const primeira = (modelo ?? "").trim().split(/\s+/)[0] ?? "";
  const limpa = primeira
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9-]/g, "")
    .toUpperCase();
  return limpa || null;
}

/** "ONIX" → "Onix", "GOL" → "Gol"; sigla (sem vogal: BYD) ou código (HB20) fica em caixa alta. */
export function rotuloDaFamilia(familia: string): string {
  if (!/[AEIOU]/.test(familia) || /\d/.test(familia)) return familia;
  return familia.charAt(0) + familia.slice(1).toLowerCase();
}

function comparar(a: string | number | null, b: string | number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" });
}

export function ordenarCarros(carros: CarroRepetido[]): CarroRepetido[] {
  return [...carros].sort(
    (a, b) =>
      comparar(a.modelo, b.modelo) ||
      comparar(a.anoMod ?? a.anoFab, b.anoMod ?? b.anoFab) ||
      comparar(a.hodometro, b.hodometro) ||
      comparar(a.preco, b.preco) ||
      a.placa.localeCompare(b.placa)
  );
}

export function agruparRepetidos(carros: CarroRepetido[], minimo = MINIMO_REPETIDO): GrupoRepetido[] {
  const grupos = new Map<string, CarroRepetido[]>();
  for (const carro of carros) {
    const familia = familiaDoModelo(carro.modelo);
    if (!familia) continue;
    grupos.set(familia, [...(grupos.get(familia) ?? []), carro]);
  }
  return Array.from(grupos.entries())
    .filter(([, lista]) => lista.length >= minimo)
    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
    .map(([familia, lista]) => ({ familia, rotulo: rotuloDaFamilia(familia), carros: ordenarCarros(lista) }));
}

export function relatorioRepetidos(carros: CarroRepetido[]): RelatorioCompacto {
  const grupos = agruparRepetidos(carros);
  const repetidos = grupos.reduce((soma, grupo) => soma + grupo.carros.length, 0);
  const blocos: BlocoCompacto[] = grupos.map((grupo) => ({
    titulo: `${grupo.carros.length} ${grupo.rotulo}`,
    corCabecalho: COR_CABECALHO_PLAYGROUND,
    colunas: [
      { label: "Modelo", expandir: true },
      { label: "Placa" },
      { label: "Cor" },
      { label: "Fabr.", alinhar: "direita" },
      { label: "Ano", alinhar: "direita" },
      { label: "KM", alinhar: "direita" },
      { label: "Preço", alinhar: "direita" },
      { label: "Local" }
    ],
    linhas: grupo.carros.map((carro) => ({
      celulas: [
        carro.modelo ?? "",
        carro.placa,
        carro.cor ?? "",
        carro.anoFab != null ? String(carro.anoFab) : "",
        carro.anoMod != null ? String(carro.anoMod) : "",
        carro.hodometro != null ? NUM.format(carro.hodometro) : "",
        carro.preco != null ? BRL.format(carro.preco) : "",
        carro.local ?? ""
      ]
    }))
  }));
  return {
    titulo: "Repetidos",
    resumo: [`${repetidos} repetidos em ${grupos.length} grupos`, `${carros.length} disponíveis`],
    blocos,
    colunasNaFolha: 2,
    linhasPorBloco: 40,
    orientacao: "paisagem"
  };
}
