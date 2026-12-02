import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

/**
 * Claude só como TRADUTOR de texto para um JSON com formato fixo (só servidor): não vê
 * dados do sistema, não tem ferramentas e não decide acesso. Modelo mais barato da família.
 */
const MODELO = "claude-haiku-5-5";

let cliente: Anthropic | null = null;

export function llmDisponivel(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/** `null` = sem chave, recusa ou falha (logada com o código). Quem chama decide o que fazer. */
export async function extrairJson<T extends z.ZodType>(input: {
  formato: T;
  instrucoes: string;
  texto: string;
  maxTokens: number;
  erro: string;
}): Promise<z.infer<T> | null> {
  if (!llmDisponivel()) return null;
  cliente ??= new Anthropic({ timeout: 10_000, maxRetries: 1 });

  try {
    const resposta = await cliente.messages.parse({
      model: MODELO,
      max_tokens: input.maxTokens,
      thinking: { type: "disabled" },
      output_config: { effort: "low", format: zodOutputFormat(input.formato) },
      system: input.instrucoes,
      messages: [{ role: "user", content: input.texto }]
    });
    if (resposta.stop_reason === "refusal") return null;
    return resposta.parsed_output ?? null;
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error(`[${input.erro}]`, { status: error.status, message: error.message });
    } else {
      console.error(`[${input.erro}]`, { error: error instanceof Error ? error.message : String(error) });
    }
    return null;
  }
}
