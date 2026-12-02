"use client";

import { useSyncExternalStore } from "react";
import { fetchEstadoAssistente } from "@/components/vendedor/assistente/api";
import type { RequestAuth } from "@/components/ui-grid/types";
import type { DesfazerPendencia, EstadoAssistente, PendenciasAssistente, RespostaAssistente } from "@/lib/domain/assistente/tipos";

/**
 * O assistente vive FORA das páginas: a conversa e o que foi confirmado continuam ao trocar de
 * tela. Só na memória da aba; trocar de usuário ou sair limpa tudo.
 */
export type ItemConversa =
  | { id: number; de: "pessoa"; texto: string }
  | { id: number; de: "assistente"; resposta: RespostaAssistente; encerrada?: boolean; /** Ninguém respondeu: veio outro pedido. */ substituida?: boolean };

/** Pendência mexida nesta sessão: `desfazer` = confirmada e dá para voltar atrás. */
export type Marca = { estado: "confirmada"; desfazer: DesfazerPendencia } | { estado: "retida" };

export type AssistenteState = {
  aberto: boolean;
  minimizado: boolean;
  estado: EstadoAssistente | null;
  erro: string | null;
  conversa: ItemConversa[];
  marcas: Record<string, Marca>;
  /** Confirmada sai da lista do servidor, mas fica aqui (no lugar) para poder desconfirmar. */
  lista: PendenciasAssistente;
};

const LISTA_VAZIA: PendenciasAssistente = { precos: [], fotos: [], envelopes: [] };
const INICIAL: AssistenteState = { aberto: false, minimizado: false, estado: null, erro: null, conversa: [], marcas: {}, lista: LISTA_VAZIA };

export const chavePreco = (anuncioId: string) => `preco:${anuncioId}`;
export const chaveEnvelope = (carroId: string, item: string) => `envelope:${carroId}:${item}`;

let estado = INICIAL;
let dono: string | null = null;
let proximoId = 1;
let cargas = 0;
const ouvintes = new Set<() => void>();

export function atualizarAssistente(mudanca: Partial<AssistenteState> | ((atual: AssistenteState) => Partial<AssistenteState>)) {
  estado = { ...estado, ...(typeof mudanca === "function" ? mudanca(estado) : mudanca) };
  ouvintes.forEach((ouvinte) => ouvinte());
}

export function useAssistente(): AssistenteState {
  return useSyncExternalStore(
    (ouvinte) => {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
    () => estado,
    () => INICIAL
  );
}

/** Conversa de uma pessoa nunca aparece para outra. */
export function definirDono(usuario: string | null) {
  if (dono === usuario) return;
  dono = usuario;
  atualizarAssistente(INICIAL);
}

export function incluirNaConversa(item: { de: "pessoa"; texto: string } | { de: "assistente"; resposta: RespostaAssistente }) {
  const id = proximoId++;
  atualizarAssistente((atual) => ({ conversa: [...atual.conversa, { ...item, id }] }));
}

/** Mantém a ordem de antes; some só o que foi resolvido fora daqui. */
export function juntarLista<T>(antes: T[], agora: T[], chave: (item: T) => string, marcada: (chave: string) => boolean): T[] {
  const novos = new Map(agora.map((item) => [chave(item), item]));
  const mantidos = antes.flatMap((item) => {
    const atual = novos.get(chave(item));
    if (atual) {
      novos.delete(chave(item));
      return [atual];
    }
    return marcada(chave(item)) ? [item] : [];
  });
  return [...mantidos, ...novos.values()];
}

export async function carregarAssistente(auth: RequestAuth): Promise<void> {
  const deQuem = dono;
  const carga = ++cargas;
  // Só vale a última leitura: uma antiga traria de volta o que acabou de ser confirmado.
  const velha = () => deQuem !== dono || carga !== cargas;
  try {
    const dados = await fetchEstadoAssistente(auth);
    if (velha()) return;
    if (!dados?.pendencias) return atualizarAssistente({ estado: null, erro: null });
    atualizarAssistente((atual) => {
      // Reabriu depois de confirmada (o preço mudou de novo): volta a ser pendência.
      const reabertas = new Set([
        ...dados.pendencias.precos.map((item) => chavePreco(item.anuncioId)),
        ...dados.pendencias.envelopes.map((item) => chaveEnvelope(item.veiculo.carroId, item.item))
      ]);
      const marcas = Object.fromEntries(Object.entries(atual.marcas).filter(([chave, marca]) => marca.estado === "retida" || !reabertas.has(chave)));
      const marcada = (chave: string) => marcas[chave]?.estado === "confirmada";
      return {
        estado: dados,
        erro: null,
        marcas,
        lista: {
          precos: juntarLista(atual.lista.precos, dados.pendencias.precos, (item) => chavePreco(item.anuncioId), marcada),
          fotos: dados.pendencias.fotos,
          envelopes: juntarLista(atual.lista.envelopes, dados.pendencias.envelopes, (item) => chaveEnvelope(item.veiculo.carroId, item.item), marcada)
        }
      };
    });
  } catch (err) {
    // O selo é só um lembrete: sem ele, a área do vendedor segue normal.
    if (!velha()) atualizarAssistente({ erro: err instanceof Error ? err.message : "Falha ao carregar as pendências." });
  }
}

export function totalPendencias(pendencias: PendenciasAssistente): number {
  return pendencias.precos.length + pendencias.fotos.length + pendencias.envelopes.length;
}
