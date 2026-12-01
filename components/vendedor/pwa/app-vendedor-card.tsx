"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import profileStyles from "@/components/profile/profile.module.css";
import type { RequestAuth } from "@/components/ui-grid/types";
import {
  desligarNotificacoes,
  enviarTestePush,
  inscricaoAtual,
  isIos,
  ligarNotificacoes,
  listarAparelhosPush,
  suportePush,
  useInstalacao,
  type PushSuporte
} from "@/components/vendedor/pwa/pwa-client";
import type { AparelhoPush } from "@/lib/domain/push/types";
import styles from "@/components/vendedor/pwa/pwa.module.css";

type Mensagem = { tone: "ok" | "error"; text: string } | null;

function quando(iso: string | null) {
  if (!iso) return "nunca recebeu";
  return `último aviso ${new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Perfil do vendedor → "App do vendedor": instalar o app (logo na tela inicial) e
 * ligar as notificações deste aparelho (veículo novo no estoque e preço alterado).
 */
export function AppVendedorCard({ auth }: { auth: RequestAuth }) {
  const { podeInstalar, instalado, instalar } = useInstalacao();
  const [suporte, setSuporte] = useState<PushSuporte>("sem-suporte");
  const [permissao, setPermissao] = useState<NotificationPermission | "indisponivel">("indisponivel");
  const [esteEndpoint, setEsteEndpoint] = useState<string | null>(null);
  const [aparelhos, setAparelhos] = useState<AparelhoPush[]>([]);
  const [configurado, setConfigurado] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const [ios, setIos] = useState(false);

  const token = auth.accessToken;
  const recarregar = useCallback(async () => {
    const atual = await inscricaoAtual().catch(() => null);
    setEsteEndpoint(atual?.endpoint ?? null);
    try {
      const data = await listarAparelhosPush(auth);
      setAparelhos(data.aparelhos);
      setConfigurado(data.configurado);
    } catch (error) {
      setMensagem({ tone: "error", text: error instanceof Error ? error.message : "Falha ao carregar os aparelhos." });
    }
    // auth é recriado a cada render; depende só do token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    setSuporte(suportePush());
    setIos(isIos());
    if ("Notification" in window) setPermissao(Notification.permission);
    void recarregar();
  }, [recarregar]);

  const ligadoAqui = Boolean(esteEndpoint && aparelhos.some((aparelho) => aparelho.endpoint === esteEndpoint));

  async function ligar() {
    setOcupado(true);
    setMensagem(null);
    try {
      const resultado = await ligarNotificacoes(auth);
      setPermissao(Notification.permission);
      setMensagem(
        resultado === "ok"
          ? { tone: "ok", text: "Notificações ligadas neste aparelho." }
          : { tone: "error", text: "O navegador bloqueou as notificações. Libere nas configurações do site e tente de novo." }
      );
      await recarregar();
    } catch (error) {
      setMensagem({ tone: "error", text: error instanceof Error ? error.message : "Falha ao ligar as notificações." });
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true);
    setMensagem(null);
    try {
      const resultado = await enviarTestePush(auth);
      setMensagem(
        resultado.enviados > 0
          ? { tone: "ok", text: `Teste enviado para ${resultado.enviados} aparelho(s). Deve chegar em segundos.` }
          : { tone: "error", text: "Nenhum aparelho aceitou o teste. Desligue e ligue de novo neste aparelho." }
      );
      await recarregar();
    } catch (error) {
      setMensagem({ tone: "error", text: error instanceof Error ? error.message : "Falha ao enviar o teste." });
    } finally {
      setOcupado(false);
    }
  }

  async function desligar(alvo?: AparelhoPush) {
    setOcupado(true);
    setMensagem(null);
    try {
      if (alvo && alvo.endpoint !== esteEndpoint) await desligarNotificacoes(auth, { id: alvo.id });
      else await desligarNotificacoes(auth);
      setMensagem({ tone: "ok", text: alvo && alvo.endpoint !== esteEndpoint ? "Aparelho removido." : "Notificações desligadas neste aparelho." });
      await recarregar();
    } catch (error) {
      setMensagem({ tone: "error", text: error instanceof Error ? error.message : "Falha ao desligar." });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={profileStyles.card} aria-labelledby="app-vendedor-title" data-testid="app-vendedor-card">
      <div className={profileStyles.cardHead}>
        <h2 id="app-vendedor-title">App do vendedor</h2>
        <p>Instale na tela inicial e receba aviso de veículo novo no estoque e de preço alterado.</p>
      </div>

      <div className={styles.rows}>
        <div className={styles.row}>
          <Image className={styles.appIcon} src="/icons/vendedor-192.png" alt="" width={44} height={44} />
          <div className={styles.rowText}>
            <strong>Instalar o app</strong>
            <span>
              {instalado
                ? "Você está usando o app instalado."
                : podeInstalar
                  ? "Abre em tela cheia, com o logo da loja na tela inicial."
                  : ios
                    ? "No Safari: toque em Compartilhar e depois em “Adicionar à Tela de Início”."
                    : "Use o menu do navegador (⋮) → “Instalar app” ou “Adicionar à tela inicial”."}
            </span>
          </div>
          {!instalado && podeInstalar ? (
            <button type="button" className={profileStyles.primaryBtn} onClick={() => void instalar()} data-testid="pwa-instalar">
              Instalar
            </button>
          ) : instalado ? (
            <span className={styles.pill} data-tone="ok">
              Instalado
            </span>
          ) : null}
        </div>

        <div className={styles.row}>
          <span className={styles.bell} aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />
            </svg>
          </span>
          <div className={styles.rowText}>
            <strong>Notificações neste aparelho</strong>
            <span>
              {!configurado
                ? "O servidor ainda não está pronto para enviar notificações."
                : suporte === "ios-instalar"
                  ? "No iPhone, instale o app na tela inicial primeiro (iOS 16.4 ou mais novo)."
                  : suporte === "sem-suporte"
                    ? "Este navegador não recebe notificações."
                    : permissao === "denied"
                      ? "Bloqueadas pelo navegador: libere nas configurações do site."
                      : ligadoAqui
                        ? "Ligadas: veículo novo no estoque e preço alterado."
                        : "Desligadas."}
            </span>
          </div>
          {configurado && suporte === "ok" && permissao !== "denied" ? (
            ligadoAqui ? (
              <span className={styles.actions}>
                <button type="button" className={profileStyles.primaryBtn} onClick={() => void testar()} disabled={ocupado} data-testid="pwa-push-testar">
                  Enviar teste
                </button>
                <button type="button" className={profileStyles.ghostBtn} onClick={() => void desligar()} disabled={ocupado} data-testid="pwa-push-desligar">
                  Desligar
                </button>
              </span>
            ) : (
              <button type="button" className={profileStyles.primaryBtn} onClick={() => void ligar()} disabled={ocupado} data-testid="pwa-push-ligar">
                {ocupado ? "Ligando…" : "Ligar"}
              </button>
            )
          ) : null}
        </div>
      </div>

      {aparelhos.length > 0 ? (
        <div className={styles.devices}>
          <span className={styles.devicesTitle}>Seus aparelhos com notificação</span>
          <ul>
            {aparelhos.map((aparelho) => (
              <li key={aparelho.id} data-testid="pwa-aparelho">
                <span>
                  {aparelho.userAgent ?? "Aparelho"}
                  {aparelho.endpoint === esteEndpoint ? <em> · este</em> : null}
                </span>
                <small>{quando(aparelho.ultimoEnvioEm)}</small>
                <button type="button" onClick={() => void desligar(aparelho)} disabled={ocupado} aria-label={`Remover ${aparelho.userAgent ?? "aparelho"}`}>
                  Remover
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {mensagem ? (
        <div className={profileStyles.cardFoot}>
          <span className={profileStyles.message} data-tone={mensagem.tone} role={mensagem.tone === "error" ? "alert" : "status"}>
            {mensagem.text}
          </span>
        </div>
      ) : null}
    </section>
  );
}
