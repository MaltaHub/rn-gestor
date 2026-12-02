"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import { confirmDialog } from "@/components/ui/dialog/confirm";
import {
  ApiClientError,
  atualizarEnvelope,
  excluirEnvelope,
  listAccessUsers,
  listEnvelopesDoCarro,
  listEnvelopesRecentes,
  noEnvelope,
  registrarPosseEnvelope,
  type AccessUserOption,
  type EnvelopeItem,
  type EnvelopePosse,
  type EnvelopeRow
} from "@/components/ui-grid/api";
import type { RequestAuth, SheetKey } from "@/components/ui-grid/types";
import { guardadoLabel, situacaoEnvelope } from "@/lib/domain/controle-envelopes/rotulos";

export type CarroOption = { id: string; label: string };

const ITEM_LABEL: Record<EnvelopeItem, string> = {
  envelope: "Envelope",
  chave_reserva: "Chave reserva",
  procuracao: "Procuração"
};

const BASE_ITEMS: EnvelopeItem[] = ["envelope", "chave_reserva"];

function errorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiClientError || err instanceof Error) return err.message;
  return fallback;
}

/** Converte string do <input type="datetime-local"> em ISO 8601. */
function localDateTimeToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** ISO -> valor de <input type="datetime-local"> no fuso local. */
function isoToLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function formatDateTimeBr(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function registroMeta(row: Pick<EnvelopeRow, "status" | "usuario_nome" | "retirado_em">) {
  const autor = row.status === "com_usuario" && row.usuario_nome ? ` · registrado por ${row.usuario_nome}` : "";
  return `desde ${formatDateTimeBr(row.retirado_em)}${autor}`;
}

type EditPatch = { item: EnvelopeItem; usuario_auth_user_id: string; retirado_em: string; status: EnvelopePosse; observacao: string };

type EnvelopeDialogProps = {
  open: boolean;
  onClose: () => void;
  requestAuth: RequestAuth;
  isAdmin: boolean;
  carros: CarroOption[];
  onNavigateToTable: (key: SheetKey) => void;
  /** Avisado depois de cada gravacao (atualiza o selo do atalho). */
  onChanged: () => void;
};

/**
 * Controle de envelopes em PILHA: cada registro e explicado na observacao (o usuario e
 * so quem registrou); vale o ultimo de cada item. "Guardado" (envelope) / "No envelope"
 * (demais) some quando o item ja esta la; o ADM escolhe quem registrou e a hora.
 */
export function EnvelopeDialog({ open, onClose, requestAuth, isAdmin, carros, onNavigateToTable, onChanged }: EnvelopeDialogProps) {
  const [carroLabel, setCarroLabel] = useState("");
  const [item, setItem] = useState<EnvelopeItem>("envelope");
  const [obs, setObs] = useState("");
  const [atual, setAtual] = useState<EnvelopeRow[]>([]);
  const [historico, setHistorico] = useState<EnvelopeRow[]>([]);
  const [recentes, setRecentes] = useState<EnvelopeRow[]>([]);
  const [procuracaoDisponivel, setProcuracaoDisponivel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [admMode, setAdmMode] = useState(false);
  const [admUserAuthId, setAdmUserAuthId] = useState("");
  const [admWhen, setAdmWhen] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [admUsers, setAdmUsers] = useState<AccessUserOption[]>([]);
  const admUsersLoadedRef = useRef(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingPatch, setEditingPatch] = useState<EditPatch | null>(null);

  const carroIdByLabel = useMemo(() => new Map(carros.map((option) => [option.label, option.id])), [carros]);
  const carroLabelById = useMemo(() => new Map(carros.map((option) => [option.id, option.label])), [carros]);
  const carroId = carroIdByLabel.get(carroLabel) ?? "";

  const items = useMemo<EnvelopeItem[]>(
    () => (procuracaoDisponivel ? [...BASE_ITEMS, "procuracao"] : BASE_ITEMS),
    [procuracaoDisponivel]
  );

  useEffect(() => {
    if (!items.includes(item)) setItem("envelope");
  }, [item, items]);

  const loadCarro = useCallback(
    async (id: string) => {
      if (!id) {
        setAtual([]);
        setHistorico([]);
        setProcuracaoDisponivel(false);
        return;
      }
      try {
        const payload = await listEnvelopesDoCarro({ carroId: id, requestAuth, includeHistory: isAdmin && showHistory });
        setAtual(payload.atual);
        setHistorico(payload.include_closed ? payload.rows : []);
        setProcuracaoDisponivel(payload.procuracao_disponivel);
      } catch (err) {
        setError(errorMessage(err, "Falha ao carregar os envelopes."));
      }
    },
    [requestAuth, isAdmin, showHistory]
  );

  const loadRecentes = useCallback(async () => {
    try {
      const { recentes: rows } = await listEnvelopesRecentes(requestAuth);
      setRecentes(rows);
    } catch (err) {
      setError(errorMessage(err, "Falha ao carregar as pendências."));
    }
  }, [requestAuth]);

  useEffect(() => {
    if (open) void loadCarro(carroId);
  }, [open, carroId, loadCarro]);

  useEffect(() => {
    if (open) void loadRecentes();
  }, [open, loadRecentes]);

  useEffect(() => {
    if (!open || !isAdmin || admUsersLoadedRef.current) return;
    admUsersLoadedRef.current = true;
    listAccessUsers(requestAuth)
      .then(({ users }) => setAdmUsers(users))
      .catch((err) => {
        admUsersLoadedRef.current = false;
        setError(errorMessage(err, "Falha ao carregar usuários."));
      });
  }, [open, isAdmin, requestAuth]);

  async function afterWrite(message: string) {
    setMsg(message);
    await loadCarro(carroId);
    void loadRecentes();
    onChanged();
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setError(null);
    setMsg(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function submitPosse(posse: EnvelopePosse) {
    if (!carroId) {
      setError("Selecione um veículo.");
      return;
    }
    if (posse === "com_usuario" && !obs.trim()) {
      setError("Explique o registro na observação.");
      return;
    }
    const useAdm = isAdmin && admMode;
    void run(async () => {
      await registrarPosseEnvelope({
        requestAuth,
        carroId,
        item,
        posse,
        observacao: obs,
        usuarioAuthUserId: useAdm && posse === "com_usuario" && admUserAuthId ? admUserAuthId : undefined,
        retiradoEm: useAdm ? localDateTimeToIso(admWhen) : null
      });
      setObs("");
      if (useAdm) setAdmWhen("");
      await afterWrite(`${ITEM_LABEL[item]}: ${posse === "no_envelope" ? guardadoLabel(item).toLowerCase() : "registrado"}.`);
    }, "Falha ao registrar.");
  }

  function submitNoEnvelope(row: EnvelopeRow) {
    void run(async () => {
      await noEnvelope({ requestAuth, id: row.id });
      await afterWrite(`${ITEM_LABEL[row.item] ?? row.item}: ${guardadoLabel(row.item).toLowerCase()}.`);
    }, "Falha ao registrar.");
  }

  function startEdit(row: EnvelopeRow) {
    setEditingRowId(row.id);
    setEditingPatch({
      item: row.item,
      usuario_auth_user_id: row.usuario_auth_user_id ?? "",
      retirado_em: isoToLocalInput(row.retirado_em),
      status: row.status,
      observacao: row.observacao ?? ""
    });
  }

  function cancelEdit() {
    setEditingRowId(null);
    setEditingPatch(null);
  }

  function submitEdit() {
    if (!editingRowId || !editingPatch) return;
    void run(async () => {
      await atualizarEnvelope({
        requestAuth,
        id: editingRowId,
        patch: {
          status: editingPatch.status,
          usuario_auth_user_id: editingPatch.status === "com_usuario" ? editingPatch.usuario_auth_user_id || null : null,
          retirado_em: localDateTimeToIso(editingPatch.retirado_em) || undefined,
          observacao: editingPatch.observacao.trim() || null
        }
      });
      cancelEdit();
      await afterWrite("Registro atualizado.");
    }, "Falha ao atualizar.");
  }

  async function submitDelete(id: string) {
    const ok = await confirmDialog({
      title: "Apagar este registro de envelope?",
      message: "O registro anterior volta a valer. Esta ação não pode ser desfeita.",
      confirmLabel: "Apagar",
      tone: "danger"
    });
    if (!ok) return;
    void run(async () => {
      await excluirEnvelope({ requestAuth, id });
      await afterWrite("Registro excluído.");
    }, "Falha ao excluir.");
  }

  function renderAdmActions(row: EnvelopeRow, prefix: string) {
    if (!isAdmin) return null;
    return (
      <>
        <button type="button" className="vshort-link" onClick={() => startEdit(row)} disabled={busy} data-testid={`${prefix}-edit-${row.id}`}>
          Editar
        </button>
        <button type="button" className="vshort-danger" onClick={() => void submitDelete(row.id)} disabled={busy} data-testid={`${prefix}-delete-${row.id}`}>
          Excluir
        </button>
      </>
    );
  }

  const atualDoItem = atual.find((row) => row.item === item) ?? null;

  return (
    <FocusDialog
      open={open}
      onClose={onClose}
      title="Controle de envelopes"
      size="md"
      testId="envelope-dialog"
      headerExtra={
        <button
          type="button"
          className={dialogStyles.btn}
          data-testid="envelope-goto-table"
          onClick={() => {
            onNavigateToTable("controle_envelopes" as SheetKey);
            onClose();
          }}
        >
          Ir para a tabela
        </button>
      }
    >
      <div className="vshort-body">
        <div className="vshort-postit-form is-compact vshort-env-form" data-testid="envelope-form">
          <div className="vshort-postit-form-head">
            <strong>Registrar</strong>
          </div>

          <div className="vshort-row">
            <label className="vshort-field">
              <span>Veículo</span>
              <input
                list="vshort-carros-env"
                value={carroLabel}
                placeholder="Busque por placa"
                data-testid="envelope-carro"
                onChange={(event) => setCarroLabel(event.target.value)}
              />
              <datalist id="vshort-carros-env">
                {carros.map((option) => (
                  <option key={option.id} value={option.label} />
                ))}
              </datalist>
            </label>

            <label className="vshort-field vshort-field-item">
              <span>Item</span>
              <select value={item} data-testid="envelope-item" onChange={(event) => setItem(event.target.value as EnvelopeItem)}>
                {items.map((entry) => (
                  <option key={entry} value={entry}>
                    {ITEM_LABEL[entry]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {carroId && atualDoItem ? (
            <p className="vshort-meta" data-testid="envelope-posse-atual">
              Agora: <strong>{situacaoEnvelope(atualDoItem)}</strong> · {registroMeta(atualDoItem)}
            </p>
          ) : null}

          <label className="vshort-field">
            <span>Observação</span>
            <textarea value={obs} rows={2} data-testid="envelope-obs" onChange={(event) => setObs(event.target.value)} />
          </label>

          {isAdmin ? (
            <div className="vshort-adm" data-testid="envelope-adm">
              <label className="vshort-adm-toggle">
                <input type="checkbox" checked={admMode} onChange={(event) => setAdmMode(event.target.checked)} data-testid="envelope-adm-toggle" />
                <span>Modo administrador — quem registrou e quando</span>
              </label>

              {admMode ? (
                <div className="vshort-adm-grid">
                  <label className="vshort-field">
                    <span>Registrado por</span>
                    <select value={admUserAuthId} onChange={(event) => setAdmUserAuthId(event.target.value)} data-testid="envelope-adm-user">
                      <option value="">— o usuário logado —</option>
                      {admUsers
                        .filter((user) => user.auth_user_id)
                        .map((user) => (
                          <option key={user.id} value={user.auth_user_id ?? ""}>
                            {user.nome}
                            {user.email ? ` (${user.email})` : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="vshort-field">
                    <span>Desde (retroativo)</span>
                    <input type="datetime-local" value={admWhen} onChange={(event) => setAdmWhen(event.target.value)} data-testid="envelope-adm-when" />
                  </label>
                  <label className="vshort-adm-toggle">
                    <input
                      type="checkbox"
                      checked={showHistory}
                      onChange={(event) => setShowHistory(event.target.checked)}
                      data-testid="envelope-adm-history-toggle"
                    />
                    <span>Mostrar a pilha completa do veículo</span>
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="vshort-row-actions">
            <button
              type="button"
              className="vshort-primary"
              onClick={() => submitPosse("com_usuario")}
              disabled={busy || !carroId}
              data-testid="envelope-submit"
            >
              Registrar
            </button>
            {atualDoItem?.status !== "no_envelope" ? (
              <button
                type="button"
                className="vshort-secondary"
                onClick={() => submitPosse("no_envelope")}
                disabled={busy || !carroId}
                data-testid="envelope-no-envelope"
              >
                {guardadoLabel(item)}
              </button>
            ) : null}
          </div>
        </div>

        {carroId ? (
          <div className="vshort-list" data-testid="envelope-atual">
            <span className="vshort-list-title">Situação atual</span>
            {atual.length === 0 ? (
              <p className="vshort-empty">Nenhum registro para este veículo.</p>
            ) : (
              atual.map((row) => (
                <div key={row.id} className={`vshort-list-item vshort-hist ${row.status === "no_envelope" ? "is-closed" : "is-open"}`}>
                  <span>
                    <strong>{ITEM_LABEL[row.item] ?? row.item}</strong>
                    <small className="vshort-meta">
                      {" "}
                      · {situacaoEnvelope(row)} · {registroMeta(row)}
                    </small>
                  </span>
                  <div className="vshort-row-actions">
                    {row.status === "com_usuario" ? (
                      <button
                        type="button"
                        className="vshort-secondary"
                        onClick={() => submitNoEnvelope(row)}
                        disabled={busy}
                        data-testid={`envelope-devolver-${row.item}`}
                      >
                        {guardadoLabel(row.item)}
                      </button>
                    ) : null}
                    {renderAdmActions(row, "envelope")}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="vshort-list" data-testid="envelope-recentes">
            <span className="vshort-list-title">Fora do envelope</span>
            {recentes.length === 0 ? (
              <p className="vshort-empty">Tudo guardado. Selecione um veículo para registrar.</p>
            ) : (
              <div className="vshort-list-scroll">
                {recentes.map((row) => (
                  <div key={`rec-${row.id}`} className="vshort-list-item vshort-hist is-open">
                    <span>
                      <strong>{ITEM_LABEL[row.item] ?? row.item}</strong>
                      <small className="vshort-meta">
                        {" "}
                        · {carroLabelById.get(row.carro_id) ?? "Veículo"} · {situacaoEnvelope(row)} · {registroMeta(row)}
                      </small>
                    </span>
                    <div className="vshort-row-actions">
                      <button
                        type="button"
                        className="vshort-secondary"
                        onClick={() => submitNoEnvelope(row)}
                        disabled={busy}
                        data-testid={`envelope-recente-devolver-${row.id}`}
                      >
                        {guardadoLabel(row.item)}
                      </button>
                      {renderAdmActions(row, "envelope-recente")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {isAdmin && showHistory && carroId ? (
          <div className="vshort-list" data-testid="envelope-historico">
            <span className="vshort-list-title">Pilha completa (mais recente primeiro)</span>
            {historico.length === 0 ? (
              <p className="vshort-empty">Sem registros.</p>
            ) : (
              historico.map((row) => (
                <div key={`hist-${row.id}`} className={`vshort-list-item vshort-hist ${row.status === "no_envelope" ? "is-closed" : "is-open"}`}>
                  <span>
                    <strong>{ITEM_LABEL[row.item] ?? row.item}</strong>
                    <small className="vshort-meta">
                      {" "}
                      · {situacaoEnvelope(row)} · {registroMeta(row)}
                      {row.status === "no_envelope" && row.observacao ? ` · ${row.observacao}` : ""}
                    </small>
                  </span>
                  <div className="vshort-row-actions">{renderAdmActions(row, "envelope-hist")}</div>
                </div>
              ))
            )}
          </div>
        ) : null}

        {isAdmin && editingRowId && editingPatch ? (
          <div className="vshort-edit-panel" data-testid="envelope-edit-panel">
            <span className="vshort-list-title">Editar registro</span>
            <div className="vshort-adm-grid">
              <label className="vshort-field">
                <span>Situação</span>
                <select
                  value={editingPatch.status}
                  onChange={(event) => setEditingPatch({ ...editingPatch, status: event.target.value as EnvelopePosse })}
                >
                  <option value="com_usuario">Conforme a observação</option>
                  <option value="no_envelope">{guardadoLabel(editingPatch.item)}</option>
                </select>
              </label>
              <label className="vshort-field">
                <span>Registrado por</span>
                <select
                  value={editingPatch.usuario_auth_user_id}
                  disabled={editingPatch.status !== "com_usuario"}
                  onChange={(event) => setEditingPatch({ ...editingPatch, usuario_auth_user_id: event.target.value })}
                >
                  <option value="">— sem usuário —</option>
                  {admUsers
                    .filter((user) => user.auth_user_id)
                    .map((user) => (
                      <option key={user.id} value={user.auth_user_id ?? ""}>
                        {user.nome}
                        {user.email ? ` (${user.email})` : ""}
                      </option>
                    ))}
                </select>
              </label>
              <label className="vshort-field">
                <span>Desde</span>
                <input
                  type="datetime-local"
                  value={editingPatch.retirado_em}
                  onChange={(event) => setEditingPatch({ ...editingPatch, retirado_em: event.target.value })}
                />
              </label>
              <label className="vshort-field vshort-field-full">
                <span>Observação</span>
                <textarea
                  rows={2}
                  value={editingPatch.observacao}
                  onChange={(event) => setEditingPatch({ ...editingPatch, observacao: event.target.value })}
                />
              </label>
            </div>
            <div className="vshort-row-actions">
              <button type="button" className="vshort-primary" onClick={submitEdit} disabled={busy} data-testid="envelope-edit-save">
                Salvar alterações
              </button>
              <button type="button" className="vshort-link" onClick={cancelEdit} disabled={busy}>
                Cancelar
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="vshort-error" data-testid="envelope-error">
            {error}
          </p>
        ) : null}
        {msg ? (
          <p className="vshort-ok" data-testid="envelope-msg">
            {msg}
          </p>
        ) : null}
      </div>
    </FocusDialog>
  );
}
