"use client";

import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";

import { confirmDialog } from "@/components/ui/dialog/confirm";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";

import {
  ApiClientError,
  atualizarPostit,
  criarPostit,
  excluirPostit,
  fetchEnvelopesAbertosCount,
  fetchAllSheetRows,
  fetchUrgentesCount,
  listPostitsAtivos,
  resolverPostit,
  type ObservacaoTipo,
  type PostitRow
} from "@/components/ui-grid/api";
import { EnvelopeDialog, type CarroOption } from "@/components/ui-grid/envelope-dialog";
import type { RequestAuth, Role, SheetKey } from "@/components/ui-grid/types";
import { hasRequiredRole } from "@/lib/domain/access";

type VehicleShortcutsProps = {
  requestAuth: RequestAuth;
  /** SECRETARIO+ pode resolver post-its. */
  canResolvePostits: boolean;
  /** Cargo do usuario logado; usado pra liberar o modo ADM no envelope. */
  role: Role;
  onNavigateToTable: (key: SheetKey) => void;
  /** Barra apertada: os botões vão para o "Mais", que abre os mesmos painéis por aqui. */
  openRef?: MutableRefObject<VehicleShortcutsHandle | null>;
};

export type VehicleShortcutsHandle = { openEnvelope: () => void; openPostit: () => void };

function errorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

function buildCarroLabel(row: Record<string, unknown>): string {
  return String(row.placa ?? "").trim() || String(row.id ?? "");
}

const TIPO_META: Record<ObservacaoTipo, { label: string; icon: string }> = {
  fixo: { label: "Fixo", icon: "📌" },
  urgente: { label: "Urgente", icon: "🔴" },
  observacao: { label: "Observacao", icon: "📝" }
};

type PostitFilter = "todos" | ObservacaoTipo;

/** Info de prazo relativo. Compara componentes YYYY-MM-DD (sem shift de fuso). */
function prazoInfo(prazo: string | null): { label: string; tone: "overdue" | "soon" | "ok" } | null {
  const match = prazo ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(prazo) : null;
  if (!match) return null;
  const due = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((due - today) / 86_400_000);
  const dm = `${match[3]}/${match[2]}`;
  if (days < 0) return { label: `Atrasado ${Math.abs(days)}d`, tone: "overdue" };
  if (days === 0) return { label: "Vence hoje", tone: "overdue" };
  if (days <= 3) return { label: `Em ${days}d · ${dm}`, tone: "soon" };
  return { label: dm, tone: "ok" };
}

export function VehicleShortcuts({ requestAuth, canResolvePostits, role, onNavigateToTable, openRef }: VehicleShortcutsProps) {
  const isAdmin = hasRequiredRole(role, "ADMINISTRADOR");

  const [carros, setCarros] = useState<CarroOption[]>([]);
  const carrosLoadedRef = useRef(false);
  const [urgentes, setUrgentes] = useState(0);
  // Selo do botao de envelope: retiradas em aberto (com algum usuario) em todos os veiculos.
  const [envAbertosCount, setEnvAbertosCount] = useState(0);

  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [postitOpen, setPostitOpen] = useState(false);
  const [postCarroLabel, setPostCarroLabel] = useState("");
  const [postTipo, setPostTipo] = useState<ObservacaoTipo>("observacao");
  const [postTexto, setPostTexto] = useState("");
  const [postPrazo, setPostPrazo] = useState("");
  const [postTitulo, setPostTitulo] = useState("");
  const [postFeedback, setPostFeedback] = useState("");
  const [postFiltro, setPostFiltro] = useState<PostitFilter>("todos");
  const [postAtivos, setPostAtivos] = useState<PostitRow[]>([]);
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [postMsg, setPostMsg] = useState<string | null>(null);
  /** Quando setado: form opera em modo "editar este post-it". */
  const [editingPostitId, setEditingPostitId] = useState<string | null>(null);

  const carroIdByLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of carros) map.set(option.label, option.id);
    return map;
  }, [carros]);

  const carroLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of carros) map.set(option.id, option.label);
    return map;
  }, [carros]);

  const postCarroId = carroIdByLabel.get(postCarroLabel) ?? "";

  const refreshUrgentes = useCallback(async () => {
    try {
      const { count } = await fetchUrgentesCount(requestAuth);
      setUrgentes(count);
    } catch {
      // silencioso: o badge e informativo
    }
  }, [requestAuth]);

  const refreshEnvAbertos = useCallback(async () => {
    try {
      const { count } = await fetchEnvelopesAbertosCount(requestAuth);
      setEnvAbertosCount(count);
    } catch {
      // silencioso: o selo e informativo
    }
  }, [requestAuth]);

  useEffect(() => {
    void refreshUrgentes();
    void refreshEnvAbertos();
  }, [refreshUrgentes, refreshEnvAbertos]);

  const ensureCarros = useCallback(async () => {
    if (carrosLoadedRef.current) return;
    carrosLoadedRef.current = true;
    try {
      // Dominio COMPLETO (paginado): a lista de carros do atalho precisa de todos
      // os veiculos. Um fetch unico com pageSize grande e clampado pelo servidor.
      const payload = await fetchAllSheetRows({
        table: "carros" as SheetKey,
        requestAuth
      });
      const options = payload.rows
        .map((row) => ({ id: String(row.id ?? ""), label: buildCarroLabel(row) }))
        .filter((option) => option.id);
      setCarros(options);
    } catch {
      carrosLoadedRef.current = false;
    }
  }, [requestAuth]);

  // ---- Envelope ----
  function openEnvelope() {
    setEnvelopeOpen(true);
    void ensureCarros();
  }

  function closeEnvelope() {
    setEnvelopeOpen(false);
  }

  // ---- Post-it ----
  // Com carroId: post-its do veiculo. Sem carroId: os 10 mais recentes (qualquer veiculo).
  const loadAtivos = useCallback(
    async (carroId: string) => {
      try {
        const { ativas } = await listPostitsAtivos({ carroId: carroId || null, requestAuth });
        setPostAtivos(ativas);
      } catch (err) {
        setPostError(errorMessage(err, "Falha ao carregar post-its."));
      }
    },
    [requestAuth]
  );

  useEffect(() => {
    if (!postitOpen) return;
    void loadAtivos(postCarroId);
  }, [postitOpen, postCarroId, loadAtivos]);

  function openPostit() {
    setPostError(null);
    setPostMsg(null);
    setPostitOpen(true);
    void ensureCarros();
  }

  function closePostit() {
    setPostitOpen(false);
  }

  function resetPostitForm() {
    setEditingPostitId(null);
    setPostTexto("");
    setPostPrazo("");
    setPostTitulo("");
    setPostFeedback("");
    setPostTipo("observacao");
    setPostCarroLabel("");
  }

  function startEditPostit(row: PostitRow) {
    setEditingPostitId(row.id);
    setPostTexto(row.texto ?? "");
    setPostPrazo(row.prazo ?? "");
    setPostTitulo(row.titulo ?? "");
    setPostTipo(row.tipo);
    setPostFeedback(row.feedback_solucao ?? "");
    setPostCarroLabel(row.carro_id ? carroLabelById.get(row.carro_id) ?? "" : "");
    setPostError(null);
    setPostMsg(null);
  }

  async function submitPostit() {
    setPostError(null);
    setPostMsg(null);
    if (!postTexto.trim()) {
      setPostError("Escreva a observacao.");
      return;
    }
    setPostBusy(true);
    try {
      if (editingPostitId) {
        await atualizarPostit({
          requestAuth,
          id: editingPostitId,
          patch: {
            titulo: postCarroId ? null : postTitulo || null,
            tipo: postTipo,
            texto: postTexto.trim(),
            prazo: postPrazo || null,
            feedback_solucao: postFeedback.trim() || null
          }
        });
        setPostMsg("Post-it atualizado.");
      } else {
        await criarPostit({
          requestAuth,
          carroId: postCarroId || null,
          titulo: postCarroId ? null : postTitulo || null,
          tipo: postTipo,
          texto: postTexto.trim(),
          prazo: postPrazo || null
        });
        setPostMsg("Post-it criado.");
      }
      resetPostitForm();
      await Promise.all([loadAtivos(postCarroId), refreshUrgentes()]);
    } catch (err) {
      setPostError(errorMessage(err, "Falha ao salvar o post-it."));
    } finally {
      setPostBusy(false);
    }
  }

  async function submitResolver() {
    if (!editingPostitId) {
      setPostError("Clique em um post-it para resolver.");
      return;
    }
    setPostError(null);
    setPostMsg(null);
    setPostBusy(true);
    try {
      await resolverPostit({
        requestAuth,
        id: editingPostitId,
        feedbackSolucao: postFeedback.trim() || null
      });
      setPostMsg("Post-it resolvido.");
      resetPostitForm();
      await Promise.all([loadAtivos(postCarroId), refreshUrgentes()]);
    } catch (err) {
      setPostError(errorMessage(err, "Falha ao resolver o post-it."));
    } finally {
      setPostBusy(false);
    }
  }

  async function submitDeletePostit() {
    if (!editingPostitId) {
      setPostError("Clique em um post-it para excluir.");
      return;
    }
    if (!(await confirmDialog({ title: "Apagar este post-it?", message: "Esta ação não pode ser desfeita.", confirmLabel: "Apagar", tone: "danger" }))) return;
    setPostError(null);
    setPostMsg(null);
    setPostBusy(true);
    try {
      await excluirPostit({ requestAuth, id: editingPostitId });
      setPostMsg("Post-it excluido.");
      resetPostitForm();
      await Promise.all([loadAtivos(postCarroId), refreshUrgentes()]);
    } catch (err) {
      setPostError(errorMessage(err, "Falha ao excluir o post-it."));
    } finally {
      setPostBusy(false);
    }
  }

  useEffect(() => {
    if (!openRef) return;
    openRef.current = { openEnvelope, openPostit };
    return () => {
      openRef.current = null;
    };
  });

  const carroDatalist = (id: string) => (
    <datalist id={id}>
      {carros.map((option) => (
        <option key={option.id} value={option.label} />
      ))}
    </datalist>
  );

  return (
    <>
      <button
        type="button"
        className={`vshort-trigger ${envAbertosCount > 0 ? "vshort-trigger-urgent" : ""}`}
        onClick={openEnvelope}
        data-testid="shortcut-envelope"
        aria-label="Envelope / chave reserva"
        title={
          envAbertosCount > 0
            ? `${envAbertosCount} item(ns) em posse de alguem`
            : "Registrar retirada/devolucao de envelope ou chave reserva"
        }
      >
        <span className="vshort-trigger-emoji" aria-hidden="true">✉</span>
        {envAbertosCount > 0 ? (
          <span className="vshort-badge" data-testid="envelope-abertos-badge">{envAbertosCount}</span>
        ) : null}
      </button>
      <button
        type="button"
        className={`vshort-trigger ${urgentes > 0 ? "vshort-trigger-urgent" : ""}`}
        onClick={openPostit}
        data-testid="shortcut-postit"
        aria-label="Post-its"
        title={urgentes > 0 ? `${urgentes} post-it(s) urgente(s) ativo(s)` : "Ver post-its recentes e criar novos"}
      >
        <span className="vshort-trigger-emoji" aria-hidden="true">📝</span>
        {urgentes > 0 ? <span className="vshort-badge" data-testid="postit-urgent-badge">{urgentes}</span> : null}
      </button>

      <EnvelopeDialog
        open={envelopeOpen}
        onClose={closeEnvelope}
        requestAuth={requestAuth}
        isAdmin={isAdmin}
        carros={carros}
        onNavigateToTable={onNavigateToTable}
        onChanged={() => void refreshEnvAbertos()}
      />

      <FocusDialog
        open={postitOpen}
        onClose={closePostit}
        title="Post-its"
        size="lg"
        testId="postit-dialog"
        headerExtra={
          <button
            type="button"
            className={dialogStyles.btn}
            data-testid="postit-goto-table"
            onClick={() => {
              onNavigateToTable("observacoes" as SheetKey);
              closePostit();
            }}
          >
            Ir para a tabela
          </button>
        }
      >
        <div className="vshort-body">
                  <div
                    className={`vshort-postit-form is-compact ${editingPostitId ? "is-editing" : ""}`}
                    data-testid="postit-form"
                  >
                    <div className="vshort-postit-form-head">
                      <strong>{editingPostitId ? "Editar post-it" : "Novo post-it"}</strong>
                      {editingPostitId ? (
                        <button
                          type="button"
                          className="vshort-link"
                          onClick={resetPostitForm}
                          disabled={postBusy}
                          data-testid="postit-cancel-edit"
                        >
                          Cancelar
                        </button>
                      ) : null}
                    </div>

                    <div className="vshort-row">
                      <label className="vshort-field">
                        <span>Veiculo</span>
                        <input
                          list="vshort-carros-post"
                          value={postCarroLabel}
                          placeholder="Placa"
                          data-testid="postit-carro"
                          disabled={Boolean(editingPostitId)}
                          onChange={(event) => setPostCarroLabel(event.target.value)}
                        />
                        {carroDatalist("vshort-carros-post")}
                      </label>
                      <label className="vshort-field vshort-field-tipo">
                        <span>Tipo</span>
                        <select
                          value={postTipo}
                          data-testid="postit-tipo"
                          onChange={(event) => setPostTipo(event.target.value as ObservacaoTipo)}
                        >
                          <option value="observacao">📝</option>
                          <option value="urgente">🔴</option>
                          <option value="fixo">📌</option>
                        </select>
                      </label>
                      <label className="vshort-field vshort-field-prazo">
                        <span>Prazo</span>
                        <input
                          type="date"
                          value={postPrazo}
                          data-testid="postit-prazo"
                          onChange={(event) => setPostPrazo(event.target.value)}
                        />
                      </label>
                    </div>

                    {!postCarroId ? (
                      <label className="vshort-field">
                        <span>Titulo (sem veiculo)</span>
                        <input
                          value={postTitulo}
                          placeholder="Ex.: Comprar material de limpeza"
                          maxLength={120}
                          data-testid="postit-titulo"
                          onChange={(event) => setPostTitulo(event.target.value)}
                        />
                      </label>
                    ) : null}

                    <label className="vshort-field">
                      <span>Texto</span>
                      <textarea
                        value={postTexto}
                        rows={editingPostitId ? 2 : 1}
                        placeholder="Escreva a observacao..."
                        data-testid="postit-texto"
                        onChange={(event) => setPostTexto(event.target.value)}
                      />
                    </label>

                    {editingPostitId ? (
                      <label className="vshort-field">
                        <span>Feedback de solucao (opcional)</span>
                        <textarea
                          value={postFeedback}
                          rows={2}
                          placeholder="Como foi/sera resolvido?"
                          data-testid="postit-feedback"
                          onChange={(event) => setPostFeedback(event.target.value)}
                        />
                      </label>
                    ) : null}

                    <div className="vshort-row-actions">
                      <button
                        type="button"
                        className="vshort-primary"
                        onClick={() => void submitPostit()}
                        disabled={postBusy || !postTexto.trim()}
                        data-testid="postit-submit"
                      >
                        {editingPostitId ? "Salvar alteracoes" : "Criar post-it"}
                      </button>
                      {editingPostitId && canResolvePostits ? (
                        <button
                          type="button"
                          className="vshort-secondary"
                          onClick={() => void submitResolver()}
                          disabled={postBusy}
                          data-testid="postit-resolve-with-feedback"
                          title={postFeedback.trim() ? "Resolver registrando o feedback" : "Resolver sem feedback"}
                        >
                          {postFeedback.trim() ? "Resolver com feedback" : "Resolver"}
                        </button>
                      ) : null}
                      {editingPostitId && isAdmin ? (
                        <button
                          type="button"
                          className="vshort-danger"
                          onClick={() => void submitDeletePostit()}
                          disabled={postBusy}
                          data-testid="postit-delete"
                          title="Excluir definitivamente este post-it"
                        >
                          Excluir
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="vshort-list-head">
                    <span className="vshort-list-title">
                      {postCarroId ? "Post-its do veiculo" : "Post-its recentes"}
                    </span>
                    <div className="vshort-filtros" data-testid="postit-filtros">
                      {(
                        [
                          ["todos", "Todos"],
                          ["fixo", "📌"],
                          ["urgente", "🔴"],
                          ["observacao", "📝"]
                        ] as [PostitFilter, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`vshort-chip ${postFiltro === key ? "is-active" : ""}`}
                          onClick={() => setPostFiltro(key)}
                          data-testid={`postit-filtro-${key}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const visiveis = postAtivos.filter((row) => postFiltro === "todos" || row.tipo === postFiltro);
                    if (visiveis.length === 0) {
                      return <p className="vshort-empty">Nenhum post-it nesta visao.</p>;
                    }
                    return (
                      <div className="vshort-postit-scroll" data-testid="postit-ativos">
                        <div className="vshort-postit-grid">
                          {visiveis.map((row) => {
                            const meta = TIPO_META[row.tipo];
                            const pinfo = prazoInfo(row.prazo);
                            const isSelected = editingPostitId === row.id;
                            return (
                              <button
                                key={row.id}
                                type="button"
                                className={`vshort-pcard is-${row.tipo} ${isSelected ? "is-selected" : ""}`}
                                data-testid={`postit-card-${row.id}`}
                                onClick={() => startEditPostit(row)}
                                title="Clique para editar este post-it"
                              >
                                <div className="vshort-pcard-head">
                                  <span className="vshort-pcard-tipo">
                                    {meta.icon} {meta.label}
                                  </span>
                                  {pinfo ? (
                                    <span className={`vshort-pcard-prazo is-${pinfo.tone}`}>⏰ {pinfo.label}</span>
                                  ) : null}
                                </div>
                                {!postCarroId ? (
                                  <span className="vshort-pcard-carro">
                                    {row.carro_id
                                      ? carroLabelById.get(row.carro_id) ?? "Veiculo"
                                      : row.titulo || "Sem titulo"}
                                  </span>
                                ) : null}
                                <p className="vshort-pcard-text">{row.texto}</p>
                                {row.feedback_solucao ? (
                                  <p className="vshort-pcard-feedback" title={row.feedback_solucao}>
                                    💡 {row.feedback_solucao}
                                  </p>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {postError ? <p className="vshort-error" data-testid="postit-error">{postError}</p> : null}
                  {postMsg ? <p className="vshort-ok" data-testid="postit-msg">{postMsg}</p> : null}
        </div>
      </FocusDialog>
    </>
  );
}
