// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaygroundWorkbook } from "@/components/playground/types";

const nuvem = vi.hoisted(() => ({
  registro: null as { workbook: unknown; revisao: number } | null,
  salvos: [] as Array<{ workbook: PlaygroundWorkbook; revisaoBase: number }>
}));

vi.mock("@/components/playground/infra/playground-cloud", () => ({
  fetchCloudWorkbook: vi.fn(async () => (nuvem.registro ? JSON.parse(JSON.stringify(nuvem.registro)) : null)),
  saveCloudWorkbook: vi.fn(async (_auth: unknown, params: { workbook: PlaygroundWorkbook; revisaoBase: number }) => {
    nuvem.salvos.push(params);
    const revisao = (nuvem.registro?.revisao ?? 0) + 1;
    nuvem.registro = { workbook: JSON.parse(JSON.stringify(params.workbook)), revisao };
    return { revisao };
  }),
  conflictRecord: () => null,
  isCloudConflict: () => false
}));

import { usePlaygroundStoredState } from "@/components/playground/hooks/use-playground-stored-state";
import { createWorkbook } from "@/components/playground/grid-utils";

const actor = { userId: "u-1", authUserId: "a-1", role: "ADMINISTRADOR", userName: "Kaic", userEmail: null } as never;
const auth = { accessToken: "t" };

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function titulo(workbook: PlaygroundWorkbook | null) {
  return workbook?.pages[0]?.name;
}

describe("Playground na nuvem: edição depois de recarregar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    nuvem.salvos = [];
    const base = createWorkbook();
    nuvem.registro = { workbook: base, revisao: 5 };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a PRIMEIRA edição depois de a nuvem carregar sobe e sobrevive ao recarregar", async () => {
    // 1ª sessão: carrega da nuvem e edita uma vez.
    const primeira = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth }));
    await flush(10);
    expect(primeira.result.current.cloud.status).not.toBe("carregando");

    const pageId = primeira.result.current.workbook!.pages[0].id;
    act(() => primeira.result.current.updatePageById(pageId, (page) => ({ ...page, name: "EDITADA-1" })));
    await flush(2000);
    expect(nuvem.salvos.map((item) => item.workbook.pages[0].name)).toContain("EDITADA-1");
    primeira.unmount();

    // Recarrega: o que vale é a edição.
    const segunda = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth }));
    await flush(10);
    expect(titulo(segunda.result.current.workbook)).toBe("EDITADA-1");

    // E a primeira edição desta nova sessão também precisa subir.
    act(() => segunda.result.current.updatePageById(pageId, (page) => ({ ...page, name: "EDITADA-2" })));
    await flush(2000);
    segunda.unmount();

    const terceira = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth }));
    await flush(10);
    expect(titulo(terceira.result.current.workbook)).toBe("EDITADA-2");
    terceira.unmount();
  });

  it("a nuvem chegando depois avisa como 'cloud' (a tela não deve ser zerada)", async () => {
    const onHydrate = vi.fn();
    const hook = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth, onHydrate }));
    await flush(10);
    expect(onHydrate.mock.calls.map((call) => call[2])).toEqual(["local", "cloud"]);
    hook.unmount();
  });

  it("recarregar ANTES de a nuvem gravar não perde a edição", async () => {
    const primeira = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth }));
    await flush(10);
    const pageId = primeira.result.current.workbook!.pages[0].id;
    act(() => primeira.result.current.updatePageById(pageId, (page) => ({ ...page, name: "RAPIDA" })));
    await flush(300); // copia local gravada, nuvem ainda não
    primeira.unmount();

    const segunda = renderHook(() => usePlaygroundStoredState({ actor, requestAuth: auth }));
    await flush(10);
    expect(titulo(segunda.result.current.workbook)).toBe("RAPIDA");
    await flush(2000);
    expect(nuvem.registro && (nuvem.registro.workbook as PlaygroundWorkbook).pages[0].name).toBe("RAPIDA");
    segunda.unmount();
  });
});
