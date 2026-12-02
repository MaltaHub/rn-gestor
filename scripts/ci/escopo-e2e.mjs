// Decide o que o E2E precisa rodar (GitHub Actions). Na dúvida, roda TUDO.
//   pular  — este mesmo commit já passou em outra rodada (ci/* antes da main);
//   falhas — a rodada anterior do branch falhou: roda só o que falhou. Se a correção mexeu
//            só em specs/documentação, basta; se mexeu no app, `depois=tudo` roda a suíte
//            inteira UMA vez, e só quando as falhas já passaram;
//   tudo   — o resto.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Arquivos que não podem quebrar outra tela: a própria spec e documentação. */
export function soTesteOuDoc(arquivos) {
  return arquivos.every((arquivo) => /^tests\/e2e\/.+\.spec\.ts$/.test(arquivo) || /^docs\//.test(arquivo) || /\.md$/.test(arquivo));
}

/**
 * @param {{ jaPassou: boolean, sobDemanda: boolean, falhas: { status: string, failedTests: string[] } | null, arquivosDesdeBase: string[] | null }} entrada
 */
export function decidir({ jaPassou, sobDemanda, falhas, arquivosDesdeBase }) {
  if (sobDemanda) return { escopo: "tudo", depois: "nada" };
  if (jaPassou) return { escopo: "pular", depois: "nada" };
  const usavel = falhas && falhas.status === "failed" && falhas.failedTests.length > 0 && arquivosDesdeBase;
  if (!usavel) return { escopo: "tudo", depois: "nada" };
  return { escopo: "falhas", depois: soTesteOuDoc(arquivosDesdeBase) ? "nada" : "tudo" };
}

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tentar = (fn) => {
  try {
    return fn();
  } catch (error) {
    console.log(`(ignorado) ${String(error?.message ?? error).split("\n")[0]}`);
    return null;
  }
};

function rodadas(filtro) {
  const campos = "databaseId,conclusion,headSha,status";
  const saida = run("gh", ["run", "list", "--workflow", "e2e.yml", ...filtro, "--limit", "20", "--json", campos]);
  return JSON.parse(saida).filter((item) => String(item.databaseId) !== process.env.GITHUB_RUN_ID);
}

function main() {
  const sha = process.env.GITHUB_SHA;
  const sobDemanda = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  const jaPassou = tentar(() => rodadas(["--commit", sha]).some((item) => item.conclusion === "success")) ?? false;

  let falhas = null;
  let arquivosDesdeBase = null;
  let base = sha;
  if (!sobDemanda && !jaPassou) {
    tentar(() => {
      const anterior = rodadas(["--branch", process.env.GITHUB_REF_NAME]).find((item) => item.status === "completed");
      if (!anterior || anterior.conclusion !== "failure") return;
      run("git", ["merge-base", "--is-ancestor", anterior.headSha, sha]);
      run("gh", ["run", "download", String(anterior.databaseId), "--name", "e2e-falhas", "--dir", "e2e-falhas"]);
      const lidas = JSON.parse(readFileSync("e2e-falhas/last-run.json", "utf8"));
      const baseLida = readFileSync("e2e-falhas/base.txt", "utf8").trim();
      if (!/^[0-9a-f]{40}$/.test(baseLida)) return;
      arquivosDesdeBase = run("git", ["diff", "--name-only", baseLida, sha]).split("\n").filter(Boolean);
      falhas = lidas;
      base = baseLida;
    });
  }

  const decisao = decidir({ jaPassou, sobDemanda, falhas, arquivosDesdeBase });
  if (decisao.escopo === "falhas") {
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/.last-run.json", JSON.stringify(falhas));
  } else {
    base = sha;
  }
  console.log(`escopo=${decisao.escopo} depois=${decisao.depois} base=${base}${falhas ? ` falhas=${falhas.failedTests.length}` : ""}`);
  if (process.env.GITHUB_OUTPUT && existsSync(process.env.GITHUB_OUTPUT)) {
    appendFileSync(process.env.GITHUB_OUTPUT, `escopo=${decisao.escopo}\ndepois=${decisao.depois}\nbase=${base}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
