import { isEstadoVendaDisponivel } from "@/lib/domain/carros/service";
import { formatBRL } from "@/lib/domain/venda-documentos/formato";

/**
 * Quais mudanças em `carros` viram notificação para os vendedores (pedido do
 * Kaic, 2026-12-01): veículo NOVO na vitrine e PREÇO alterado de um veículo na
 * vitrine. Vitrine = a lista "Disponíveis" do vendedor: estado DISPONÍVEL/NOVO,
 * em estoque e propósito VENDA (repasse não é vitrine).
 * Puro: a trigger manda o "antes", a rota lê o "depois" e decide aqui.
 */

export type CarroPushEstado = {
  estado_venda: string | null;
  em_estoque: boolean | null;
  proposito: string | null;
  preco_original: number | null;
};

export type CarroPushDepois = CarroPushEstado & {
  id: string;
  placa: string;
  modelo: string | null;
  ano_fab: number | null;
  ano_mod: number | null;
};

export type EventoPush = "novo" | "preco";

export type PushMensagem = { title: string; body: string; url: string; tag: string };

// Voltar de reserva/venda desfeita não é "novo no estoque".
const SAIU_DE_VENDA = new Set(["RESERVADO", "VENDIDO"]);

export function naVitrine(carro: CarroPushEstado | null): boolean {
  return Boolean(carro && carro.em_estoque && carro.proposito === "VENDA" && isEstadoVendaDisponivel(carro.estado_venda));
}

export function classificarEventoPush(antes: CarroPushEstado | null, depois: CarroPushEstado): EventoPush | null {
  if (!naVitrine(depois)) return null;
  if (!naVitrine(antes)) {
    const estadoAnterior = (antes?.estado_venda ?? "").trim().toUpperCase();
    return SAIU_DE_VENDA.has(estadoAnterior) ? null : "novo";
  }
  if (antes && antes.preco_original != null && depois.preco_original != null && antes.preco_original !== depois.preco_original) {
    return "preco";
  }
  return null;
}

function titulo(carro: CarroPushDepois) {
  const anos = carro.ano_fab && carro.ano_mod ? ` ${carro.ano_fab}/${carro.ano_mod}` : carro.ano_mod ? ` ${carro.ano_mod}` : "";
  return `${carro.modelo ?? carro.placa}${anos}`;
}

export function mensagemPush(evento: EventoPush, carro: CarroPushDepois, precoAnterior: number | null): PushMensagem {
  const preco = formatBRL(carro.preco_original);
  const base = { url: `/vendedor/veiculo/${carro.id}`, tag: `carro-${carro.id}` };
  if (evento === "novo") {
    return { ...base, title: `Novo no estoque: ${titulo(carro)}`, body: [carro.placa, preco].filter(Boolean).join(" · ") };
  }
  const anterior = formatBRL(precoAnterior);
  return {
    ...base,
    title: `Preço alterado: ${titulo(carro)}`,
    body: `${carro.placa} · ${anterior ? `de ${anterior} ` : ""}por ${preco ?? "—"}`
  };
}
