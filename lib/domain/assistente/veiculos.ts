import { normalizeCarColorValue } from "@/lib/domain/car-colors";
import type { DescricaoVeiculo, VeiculoResumo } from "@/lib/domain/assistente/tipos";
import { formatBRL, formatKm } from "@/lib/domain/venda-documentos/formato";
import { normalizePlaca } from "@/lib/domain/veiculo/identificacao";
import { normalizarTexto } from "@/lib/domain/whatsapp/interpretar";

/** O que o assistente precisa saber de um veículo para achá-lo e montar a proposta. */
export type VeiculoAssistente = {
  id: string;
  placa: string;
  modelo: string | null;
  cor: string | null;
  anoFab: number | null;
  anoMod: number | null;
  km: number | null;
  preco: number | null;
  local: string | null;
  chaveReserva: boolean | null;
  manual: boolean | null;
  anoIpvaPago: number | null;
  temFotos: boolean;
  vitrine: boolean;
  estadoVenda: string;
  anuncio: { id: string; valor: number | null } | null;
};

// A marca nem sempre está no nome do modelo: não pode impedir de achar.
const MARCAS = new Set(
  "chevrolet gm fiat vw volkswagen ford honda toyota hyundai renault nissan jeep peugeot citroen kia mitsubishi bmw audi mercedes benz caoa chery byd".split(" ")
);
const PALAVRAS_VAZIAS = new Set("o a do da de um uma carro veiculo".split(" "));
const MAX_OPCOES = 8;

function palavras(texto: string): string[] {
  return normalizarTexto(texto).replace(/[^a-z0-9.]+/g, " ").split(" ").filter(Boolean);
}

/** No máximo UMA letra trocada, a mais ou a menos ("onyx" → "onix"). */
function quaseIgual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let inicio = 0;
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio += 1;
  let fimA = a.length;
  let fimB = b.length;
  while (fimA > inicio && fimB > inicio && a[fimA - 1] === b[fimB - 1]) {
    fimA -= 1;
    fimB -= 1;
  }
  return fimA - inicio <= 1 && fimB - inicio <= 1;
}

function modeloCombina(procurado: string, modelo: string | null): boolean {
  const pedidas = palavras(procurado).filter((palavra) => !MARCAS.has(palavra) && !PALAVRAS_VAZIAS.has(palavra));
  if (pedidas.length === 0) return false;
  const doModelo = palavras(modelo ?? "");
  const junto = doModelo.join("");
  return pedidas.every((palavra) => {
    if (doModelo.includes(palavra)) return true;
    // "tcross" acha "T-CROSS"; palavra curta só vale inteira ("lt" não é "ltz").
    if (palavra.length >= 3 && junto.includes(palavra)) return true;
    return palavra.length >= 4 && !/\d/.test(palavra) && doModelo.some((doCarro) => doCarro.length >= 4 && quaseIgual(palavra, doCarro));
  });
}

function corCombina(procurada: string, cor: string | null): boolean {
  if (!cor) return false;
  const a = normalizeCarColorValue(procurada) ?? normalizarTexto(procurada);
  const b = normalizeCarColorValue(cor) ?? normalizarTexto(cor);
  return normalizarTexto(a) === normalizarTexto(b);
}

/** "30km" e "30 mil km" são a mesma coisa numa loja de carros usados. */
function kmDito(km: number): number {
  return km > 0 && km < 1000 ? km * 1000 : km;
}

const perto = (valor: number | null, alvo: number, tolerancia: number) => valor != null && Math.abs(valor - alvo) <= tolerancia;

type Criterio = "placa" | "modelo" | "cor" | "ano" | "km" | "preco";
type Testes = Partial<Record<Criterio, (veiculo: VeiculoAssistente) => boolean>>;

function criterios(descricao: DescricaoVeiculo): Testes {
  const { placa, modelo, cor, ano, km, preco } = descricao;
  const testes: Testes = {};
  const placaDita = normalizePlaca(placa ?? "");
  if (placaDita.length >= 3) testes.placa = (v) => normalizePlaca(v.placa).includes(placaDita);
  if (modelo?.trim()) testes.modelo = (v) => modeloCombina(modelo, v.modelo);
  if (cor?.trim()) testes.cor = (v) => corCombina(cor, v.cor);
  if (ano != null) {
    const completo = ano < 100 ? 2000 + ano : ano;
    testes.ano = (v) => v.anoFab === completo || v.anoMod === completo;
  }
  if (km != null) {
    const alvo = kmDito(km);
    testes.km = (v) => perto(v.km, alvo, Math.max(1500, alvo * 0.07));
  }
  if (preco != null && preco > 0) {
    const alvo = preco < 1000 ? preco * 1000 : preco;
    testes.preco = (v) => perto(v.preco, alvo, alvo * 0.03) || perto(v.anuncio?.valor ?? null, alvo, alvo * 0.03);
  }
  return testes;
}

export function temDescricao(descricao: DescricaoVeiculo): boolean {
  return Object.keys(criterios(descricao)).length > 0;
}

/**
 * Acha o veículo SEM IA. `exato` = tudo o que foi dito bate. Sem nenhum exato, solta o que se
 * erra de cabeça (km, preço, ano, cor), e aí o resultado é só sugestão: a pessoa escolhe,
 * mesmo que sobre um só. Placa e modelo nunca são soltos.
 */
export function encontrarVeiculos(
  descricao: DescricaoVeiculo,
  veiculos: VeiculoAssistente[],
  limite = MAX_OPCOES
): { exato: boolean; veiculos: VeiculoAssistente[]; total: number } {
  const testes = criterios(descricao);
  const filtrar = () => {
    const ativos = Object.values(testes);
    return ativos.length === 0 ? [] : veiculos.filter((veiculo) => ativos.every((teste) => teste(veiculo)));
  };
  let achados = filtrar();
  const exato = achados.length > 0;
  if (!exato && (testes.placa || testes.modelo)) {
    for (const solto of ["km", "preco", "ano", "cor"] as const) {
      if (!testes[solto]) continue;
      delete testes[solto];
      achados = filtrar();
      if (achados.length > 0) break;
    }
  }
  const alvoKm = descricao.km == null ? null : kmDito(descricao.km);
  const distancia = (veiculo: VeiculoAssistente) => (alvoKm == null ? 0 : Math.abs((veiculo.km ?? Number.MAX_SAFE_INTEGER) - alvoKm));
  const ordenados = [...achados].sort((a, b) => distancia(a) - distancia(b) || a.placa.localeCompare(b.placa));
  return { exato, veiculos: ordenados.slice(0, limite), total: ordenados.length };
}

export function resumoVeiculo(veiculo: VeiculoAssistente): VeiculoResumo {
  const ano = veiculo.anoFab && veiculo.anoMod ? `${veiculo.anoFab}/${veiculo.anoMod}` : veiculo.anoMod ?? veiculo.anoFab;
  return {
    carroId: veiculo.id,
    placa: veiculo.placa,
    titulo: veiculo.modelo ?? "Sem modelo",
    detalhe: [veiculo.cor, ano, veiculo.km == null ? null : `${formatKm(veiculo.km)} km`, formatBRL(veiculo.preco)].filter(Boolean).join(" · ")
  };
}
