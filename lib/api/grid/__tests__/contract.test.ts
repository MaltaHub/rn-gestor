import { describe, expect, it } from "vitest";
import { ApiHttpError } from "../../errors";
import { getGridTableConfig } from "../../grid-config";
import { parseGridRequestContractInput } from "../contract";
import { resolveGridHeader } from "../header";

function getCarrosConfig() {
  const config = getGridTableConfig("carros");
  if (!config) throw new Error("missing carros config");
  return config;
}

function getConfig(table: string) {
  const config = getGridTableConfig(table);
  if (!config) throw new Error(`missing ${table} config`);
  return config;
}

describe("grid contract service", () => {
  it("accepts sort/filter/matchMode when allow-listed", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams({
      page: "2",
      pageSize: "25",
      query: "abc",
      matchMode: "starts",
      sort: JSON.stringify([{ column: "created_at", dir: "desc" }]),
      filters: JSON.stringify({ placa: "=ABC1234" })
    });

    const contract = parseGridRequestContractInput({ method: "GET", searchParams }, config);

    expect(contract.page).toBe(2);
    expect(contract.pageSize).toBe(25);
    expect(contract.matchMode).toBe("starts");
    expect(contract.sort).toEqual([{ column: "created_at", dir: "desc" }]);
    expect(contract.filters).toEqual({ placa: "=ABC1234" });
  });

  it("keeps carros chassi available and excludes obsolete columns", () => {
    const config = getCarrosConfig();

    expect(config.readableColumns).not.toContain("os_supply_appscript");
    expect(config.readableColumns).toContain("os_supply_appscript_check");
    expect(config.readableColumns).toContain("ano_ipva_pago");
    expect(config.readableColumns).toContain("chassi");
    expect(config.readableColumns).toContain("tirou_fotos");
    expect(config.editableColumns).toContain("chassi");
    expect(config.formColumns).toContain("chassi");
    expect(config.editableColumns).not.toContain("tirou_fotos");
    expect(config.formColumns).not.toContain("tirou_fotos");
  });

  it("allows filters on readable feed columns, not only searchable columns", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams({
      filters: JSON.stringify({ local: "=loja_3", modelo_id: "=modelo-1", em_estoque: "=true" })
    });

    const contract = parseGridRequestContractInput({ method: "GET", searchParams }, config);

    expect(config.searchableColumns).not.toEqual(expect.arrayContaining(["local", "modelo_id", "em_estoque"]));
    expect(config.filterableColumns).toEqual(expect.arrayContaining(["local", "modelo_id", "em_estoque"]));
    expect(config.filterableColumns).not.toContain("os_supply_appscript_check");
    expect(contract.filters).toEqual({ local: "=loja_3", modelo_id: "=modelo-1", em_estoque: "=true" });
  });

  it("exposes carros check fields (tem_*) in the visible grid header and keeps them editable", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams();

    expect(config.readableColumns).toEqual(expect.arrayContaining(["tem_chave_r", "tem_manual", "renavam"]));
    expect(config.formColumns).toEqual(expect.arrayContaining(["tem_chave_r", "tem_manual", "renavam"]));
    expect(config.editableColumns).toEqual(expect.arrayContaining(["tem_chave_r", "tem_manual", "renavam"]));
    // tem_chave_r / tem_manual agora aparecem na grade (pedido do usuario) e
    // continuam editaveis; renavam segue visivel.
    expect(config.defaultHeader).toContain("tem_chave_r");
    expect(config.defaultHeader).toContain("tem_manual");
    expect(config.defaultHeader).toContain("tirou_fotos");
    expect(config.defaultHeader).toContain("renavam");

    const contract = parseGridRequestContractInput(
      {
        method: "POST",
        searchParams,
        body: {
          row: {
            id: "id-1",
            tem_chave_r: true,
            tem_manual: false
          }
        }
      },
      config
    );

    expect(contract.body?.row).toMatchObject({
      id: "id-1",
      tem_chave_r: true,
      tem_manual: false
    });
    const header = resolveGridHeader(config, [
      {
        id: "id-1",
        placa: "ABC1D23",
        chassi: "9BWZZZ377VT004251",
        tem_chave_r: true,
        tem_manual: false
      }
    ]);

    expect(header).toEqual(expect.arrayContaining(["chassi"]));
    expect(header).toEqual(expect.arrayContaining(["tem_chave_r", "tem_manual"]));
  });

  it("keeps anuncio insight columns virtual and out of write/sort contracts", () => {
    const config = getConfig("anuncios");

    expect(config.virtualColumns).toEqual(expect.arrayContaining(["preco_carro_atual", "__insight_message"]));
    expect(config.defaultHeader).toEqual(expect.arrayContaining(["no_instagram"]));
    expect(config.editableColumns).toEqual([
      "carro_id",
      "estado_anuncio",
      "valor_anuncio",
      "descricao",
      "anuncio_legado",
      "id_anuncio_legado",
      "no_instagram"
    ]);
    expect(config.formColumns).toEqual(config.editableColumns);
    expect(config.sortableColumns).not.toEqual(expect.arrayContaining(["preco_carro_atual", "__insight_message"]));
    expect(config.filterableColumns).not.toEqual(expect.arrayContaining(["preco_carro_atual", "__insight_message"]));

    expect(() =>
      parseGridRequestContractInput(
        {
          method: "GET",
          searchParams: new URLSearchParams({
            sort: JSON.stringify([{ column: "preco_carro_atual", dir: "desc" }])
          })
        },
        config
      )
    ).toThrowError(ApiHttpError);
  });

  it("uses dedicated form columns per table instead of falling back to generic headers", () => {
    expect(getConfig("modelos").formColumns).toEqual(["modelo", "codigo_oficial"]);
    expect(getConfig("documentos").formColumns).toEqual([
      "carro_id",
      "origem",
      "origem_venda_id",
      "remetente_id",
      "valor_compra",
      "estado_transferencia",
      "responsavel_virado_id",
      "envelope",
      "observacao"
    ]);
    // Notas e perícias: o vínculo com o arquivo é do sistema (não entra no form).
    expect(getConfig("notas_fiscais").formColumns).not.toContain("arquivo_id");
    expect(getConfig("pericias").formColumns).toEqual(["carro_id", "status", "data_pericia", "autorizada", "hodometro", "observacao"]);
    expect(getConfig("caracteristicas_tecnicas").formColumns).toEqual(["caracteristica"]);
    expect(getConfig("carro_caracteristicas_tecnicas").formColumns).toEqual(["carro_id", "caracteristica_id"]);
    expect(getConfig("finalizados").formColumns).toEqual([]);
    expect(getConfig("log_alteracoes").formColumns).toEqual([]);
  });

  it("lookup tables expose the primary key so INSERT forms can set the code", () => {
    const lookupTables = [
      "lookup_locations",
      "lookup_sale_statuses",
      "lookup_announcement_statuses",
      "lookup_vehicle_states",
      "lookup_user_roles",
      "lookup_user_statuses",
      "lookup_audit_actions"
    ] as const;

    for (const table of lookupTables) {
      const config = getConfig(table);
      expect(config.primaryKey).toBe("code");
      expect(config.formColumns).toEqual(["code", "name", "description", "is_active", "sort_order"]);
      expect(config.editableColumns).toEqual(["code", "name", "description", "is_active", "sort_order"]);
      // code stays locked from inline grid edits so it cannot be changed on update.
      expect(config.lockedColumns).toContain("code");
    }
  });

  it("accepts INSERT body that carries the user-provided primary key for lookup tables", () => {
    const config = getConfig("lookup_locations");

    const contract = parseGridRequestContractInput(
      {
        method: "POST",
        searchParams: new URLSearchParams(),
        body: {
          row: {
            code: "loja_centro",
            name: "Loja Centro",
            description: null,
            is_active: true,
            sort_order: 1
          }
        }
      },
      config
    );

    expect(contract.body?.row).toMatchObject({
      code: "loja_centro",
      name: "Loja Centro",
      sort_order: 1
    });
  });

  it("rejects non allow-listed sort column", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams({
      sort: JSON.stringify([{ column: "inexistente", dir: "asc" }])
    });

    expect(() => parseGridRequestContractInput({ method: "GET", searchParams }, config)).toThrowError(ApiHttpError);

    try {
      parseGridRequestContractInput({ method: "GET", searchParams }, config);
    } catch (error) {
      const e = error as ApiHttpError;
      expect(e.code).toBe("GRID_CONTRACT_INVALID_SORT");
    }
  });

  it("rejects invalid match mode", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams({ matchMode: "regex" });

    try {
      parseGridRequestContractInput({ method: "GET", searchParams }, config);
      throw new Error("expected failure");
    } catch (error) {
      const e = error as ApiHttpError;
      expect(e.code).toBe("GRID_CONTRACT_INVALID_MATCH_MODE");
    }
  });

  it("rejects post payload with blocked column", () => {
    const config = getCarrosConfig();
    const searchParams = new URLSearchParams();

    try {
      parseGridRequestContractInput(
        {
          method: "POST",
          searchParams,
          body: {
            row: {
              id: "id-1",
              hacker_column: "x"
            }
          }
        },
        config
      );
      throw new Error("expected failure");
    } catch (error) {
      const e = error as ApiHttpError;
      expect(e.code).toBe("GRID_CONTRACT_INVALID_EDIT_COLUMN");
    }
  });
});
