"use client";

import { useState } from "react";
import { copyDialog } from "@/components/ui/dialog/confirm";
import { Icon } from "@/components/vendedor/ui/icons";
import type { RespostaAssistente } from "@/lib/domain/assistente/tipos";
import styles from "@/components/vendedor/assistente/assistente.module.css";

type RespostaArquivos = Extract<RespostaAssistente, { tipo: "arquivos" }>;

const INTERVALO_MS = 300;

function baixar(url: string, nome: string) {
  const ancora = document.createElement("a");
  ancora.href = url;
  ancora.download = nome;
  ancora.rel = "noopener";
  document.body.appendChild(ancora);
  ancora.click();
  ancora.remove();
}

async function copiar(titulo: string, url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    await copyDialog({ title: "Copie o link", message: titulo, value: url });
    return false;
  }
}

/** Documentos, fotos e links do veículo: baixar, copiar ou compartilhar. */
export function AssistenteArquivos({ resposta }: { resposta: RespostaArquivos }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const podeCompartilhar = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const absoluta = (url: string) => new URL(url, window.location.origin).href;

  async function aoCopiar(titulo: string, url: string) {
    if (await copiar(titulo, url)) setCopiado(url);
  }

  async function aoCompartilhar(titulo: string, url: string) {
    try {
      await navigator.share({ title: titulo, url });
    } catch (error) {
      // Fechar a janela de compartilhar não é erro.
      if (!(error instanceof DOMException && error.name === "AbortError")) await aoCopiar(titulo, url);
    }
  }

  const acoesDoLink = (titulo: string, url: string) => (
    <>
      <button type="button" className={styles.acaoArquivo} onClick={() => void aoCopiar(titulo, url)} data-testid="assistente-copiar">
        <Icon name={copiado === url ? "check" : "copy"} size={14} />
        {copiado === url ? "Copiado" : "Copiar link"}
      </button>
      {podeCompartilhar ? (
        <button type="button" className={styles.acaoArquivo} onClick={() => void aoCompartilhar(titulo, url)} data-testid="assistente-compartilhar">
          <Icon name="send" size={14} />
          Compartilhar
        </button>
      ) : null}
    </>
  );

  const fotos = resposta.fotos.filter((foto) => foto.baixarUrl);

  return (
    <div className={styles.assistente} data-testid="assistente-arquivos">
      <p className={styles.texto}>{resposta.texto}</p>
      {fotos.length > 0 ? (
        <button
          type="button"
          className={styles.acaoArquivo}
          onClick={() => fotos.forEach((foto, indice) => window.setTimeout(() => baixar(foto.baixarUrl ?? "", foto.nome), indice * INTERVALO_MS))}
          data-testid="assistente-baixar-fotos"
        >
          <Icon name="download" size={14} />
          Baixar {fotos.length === 1 ? "a foto" : `as ${fotos.length} fotos`}
        </button>
      ) : null}
      {resposta.arquivos.map((arquivo) => {
        const url = arquivo.abrirUrl ?? arquivo.baixarUrl;
        return (
          <div key={arquivo.id} className={styles.arquivo}>
            <strong>{arquivo.rotulo}</strong>
            <small>{arquivo.nome}</small>
            <div className={styles.acoesArquivo}>
              {arquivo.baixarUrl ? (
                <a className={styles.acaoArquivo} href={arquivo.baixarUrl} download={arquivo.nome} data-testid="assistente-baixar">
                  <Icon name="download" size={14} />
                  Baixar
                </a>
              ) : null}
              {arquivo.abrirUrl ? (
                <a className={styles.acaoArquivo} href={arquivo.abrirUrl} target="_blank" rel="noopener noreferrer">
                  <Icon name="eye" size={14} />
                  Abrir
                </a>
              ) : null}
              {url ? acoesDoLink(`${arquivo.rotulo} · ${resposta.titulo}`, url) : null}
            </div>
          </div>
        );
      })}
      {resposta.arquivos.length > 0 ? <p className={styles.nota}>O link do documento vale por 30 minutos; depois, peça de novo.</p> : null}
      {resposta.links.map((link) => {
        const url = absoluta(link.url);
        return (
          <div key={link.url} className={styles.arquivo}>
            <strong>{link.rotulo}</strong>
            {link.detalhe ? <small>{link.detalhe}</small> : null}
            <div className={styles.acoesArquivo}>
              <a className={styles.acaoArquivo} href={url} target={link.compartilhavel ? "_blank" : undefined} rel="noopener noreferrer">
                <Icon name="external" size={14} />
                Abrir
              </a>
              {link.compartilhavel ? acoesDoLink(resposta.titulo, url) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
