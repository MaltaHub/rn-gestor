import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/lib/api/auth";
import {
  atualizarEnvelopeSchema,
  desfazerGuardado,
  noEnvelopeSchema,
  registrarPosseSchema
} from "@/lib/domain/controle-envelopes/service";

const carroId = "11111111-1111-4111-8111-111111111111";
const userAuthId = "22222222-2222-4222-8222-222222222222";

describe("registrarPosseSchema", () => {
  it("sem posse = registro, que precisa da observacao", () => {
    const parsed = registrarPosseSchema.safeParse({ carro_id: carroId, item: "envelope", observacao: "Com o despachante" });
    expect(parsed.success && parsed.data.posse).toBe("com_usuario");
    for (const observacao of [undefined, null, "   "]) {
      expect(registrarPosseSchema.safeParse({ carro_id: carroId, item: "envelope", observacao }).success).toBe(false);
    }
  });

  it("aceita No envelope e procuracao", () => {
    const parsed = registrarPosseSchema.safeParse({ carro_id: carroId, item: "procuracao", posse: "no_envelope" });
    expect(parsed.success).toBe(true);
  });

  it("aceita overrides ADM (usuario e data retroativa) e apara a observacao", () => {
    const parsed = registrarPosseSchema.safeParse({
      carro_id: carroId,
      item: "chave_reserva",
      usuario_auth_user_id: userAuthId,
      retirado_em: "2026-05-01T10:30:00Z",
      observacao: "  spaces  "
    });
    expect(parsed.success && parsed.data.observacao).toBe("spaces");
  });

  it("rejeita item, posse, data e usuario invalidos", () => {
    expect(registrarPosseSchema.safeParse({ carro_id: carroId, item: "boleto", observacao: "x" }).success).toBe(false);
    expect(registrarPosseSchema.safeParse({ carro_id: carroId, item: "envelope", posse: "devolvido", observacao: "x" }).success).toBe(false);
    expect(registrarPosseSchema.safeParse({ carro_id: carroId, item: "envelope", observacao: "x", retirado_em: "ontem" }).success).toBe(false);
    expect(registrarPosseSchema.safeParse({ carro_id: carroId, item: "envelope", observacao: "x", usuario_auth_user_id: "kaic" }).success).toBe(false);
  });
});

describe("noEnvelopeSchema", () => {
  it("aceita vazio e a data retroativa (nome novo e o antigo)", () => {
    expect(noEnvelopeSchema.safeParse({}).success).toBe(true);
    expect(noEnvelopeSchema.safeParse({ retirado_em: "2026-05-15T14:00:00Z" }).success).toBe(true);
    expect(noEnvelopeSchema.safeParse({ devolvido_em: "2026-05-15T14:00:00Z" }).success).toBe(true);
  });

  it("rejeita data invalida", () => {
    expect(noEnvelopeSchema.safeParse({ retirado_em: "hoje" }).success).toBe(false);
  });
});

describe("atualizarEnvelopeSchema", () => {
  it("aceita patch parcial com a posse nova", () => {
    expect(atualizarEnvelopeSchema.safeParse({ status: "no_envelope", retirado_em: "2026-05-20T10:00:00Z" }).success).toBe(true);
  });

  it("aceita usuario nulo", () => {
    expect(atualizarEnvelopeSchema.safeParse({ usuario_auth_user_id: null }).success).toBe(true);
  });

  it("rejeita patch vazio e status antigo", () => {
    expect(atualizarEnvelopeSchema.safeParse({}).success).toBe(false);
    expect(atualizarEnvelopeSchema.safeParse({ status: "devolvido" }).success).toBe(false);
  });
});

describe("desfazerGuardado", () => {
  const actor: ActorContext = { authUserId: "a", role: "VENDEDOR", status: "APROVADO", userId: "u", userName: "Teste", userEmail: null };
  const agora = () => new Date().toISOString();

  function banco(pilha: Array<{ id: string; status: string; created_at: string }>, autor: string | null = "u") {
    const apagado = vi.fn();
    const supabase = {
      from: (tabela: string) => {
        const consulta = {
          select: () => consulta,
          eq: () => consulta,
          order: () => consulta,
          limit: () => Object.assign(Promise.resolve({ data: pilha.slice(0, 2), error: null }), consulta),
          maybeSingle: async () => ({ data: { autor_usuario_id: autor }, error: null }),
          delete: () => ({
            eq: async (_coluna: string, id: string) => {
              apagado(tabela, id);
              return { error: null };
            }
          })
        };
        return consulta;
      }
    } as never;
    return { supabase, apagado };
  }
  const antes = { id: "antes", status: "com_usuario", created_at: "2026-11-01T10:00:00Z" };
  const pedido = { carroId, item: "envelope" as const, origem: "pelo assistente" };

  it("tira a linha que a própria pessoa registrou", async () => {
    const { supabase, apagado } = banco([{ id: "nova", status: "no_envelope", created_at: agora() }, antes]);
    await desfazerGuardado(supabase, actor, pedido);
    expect(apagado).toHaveBeenCalledWith("controle_envelopes", "nova");
  });

  it.each([
    ["de outra pessoa", [{ id: "nova", status: "no_envelope", created_at: agora() }, antes], "outro"],
    ["automático (sem autor)", [{ id: "nova", status: "no_envelope", created_at: agora() }, antes], null],
    ["de mais de 24 horas", [{ id: "nova", status: "no_envelope", created_at: "2026-11-02T10:00:00Z" }, antes], "u"],
    ["já mudou depois", [{ id: "nova", status: "com_usuario", created_at: agora() }, antes], "u"],
    ["sem nada antes", [{ id: "nova", status: "no_envelope", created_at: agora() }], "u"]
  ])("%s: recusa sem apagar", async (_caso, pilha, autor) => {
    const { supabase, apagado } = banco(pilha, autor);
    await expect(desfazerGuardado(supabase, actor, pedido)).rejects.toMatchObject({ status: 409 });
    expect(apagado).not.toHaveBeenCalled();
  });
});
