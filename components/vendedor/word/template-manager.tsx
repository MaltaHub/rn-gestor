"use client";

import { useEffect, useMemo, useState } from "react";
import type { JSONContent } from "@tiptap/core";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import { confirmDialog } from "@/components/ui/dialog/confirm";
import type { RequestAuth } from "@/components/ui-grid/types";
import type { DocumentoTemplateRow } from "@/lib/domain/db";
import { CATEGORIAS, categoriaLabel, isCategoriaDocumento, sugerirCategoria } from "@/lib/domain/venda-documentos/categorias";
import { modeloDaCategoria, type ModeloDocumento } from "@/lib/domain/venda-documentos/modelos";
import { EMPTY_DOC } from "@/components/vendedor/word/tiptap-config";
import { DocThumbPage, THUMB_TYPOGRAPHY_CSS } from "@/components/vendedor/word/doc-thumb";
import { modeloBaseDe } from "@/components/vendedor/word/opcoes-modelo";
import type { TemplateEmEdicao } from "@/components/vendedor/word/template-editor";
import { deleteTemplate, fetchTemplates } from "@/components/vendedor/word/api";
import { Icon } from "@/components/vendedor/ui/icons";

/**
 * Gestão de templates (GERENTE+): templates da loja por categoria e os modelos do sistema
 * ("Personalizar" copia para um template editável). Aqui é a LISTA; a edição abre no palco
 * do Word, com a tela inteira (TemplateEditor).
 */
export function TemplateManager({ auth, onClose, onEditar }: { auth: RequestAuth; onClose: () => void; onEditar: (template: TemplateEmEdicao) => void }) {
  const [templates, setTemplates] = useState<DocumentoTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchTemplates(auth, true)
      .then(setTemplates)
      .catch((err) => setError(err instanceof Error ? err.message : "Falha ao carregar templates."))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth]);

  function startNew() {
    onEditar({ id: null, titulo: "", descricao: "", categoria: "", isActive: true, modeloBase: null, conteudo: EMPTY_DOC });
  }

  function startEdit(tpl: DocumentoTemplateRow) {
    const conteudo = (tpl.conteudo as JSONContent) ?? EMPTY_DOC;
    onEditar({
      id: tpl.id,
      titulo: tpl.titulo,
      descricao: tpl.descricao ?? "",
      categoria: isCategoriaDocumento(tpl.categoria) ? tpl.categoria : sugerirCategoria(tpl.titulo) ?? "",
      isActive: tpl.is_active,
      modeloBase: modeloBaseDe(conteudo),
      conteudo
    });
  }

  function personalizar(modelo: ModeloDocumento) {
    onEditar({
      id: null,
      titulo: modelo.titulo,
      descricao: modelo.descricao,
      categoria: modelo.categoria,
      isActive: true,
      modeloBase: modelo.id,
      conteudo: modelo.conteudo as JSONContent
    });
  }

  async function handleDelete(tpl: DocumentoTemplateRow) {
    const ok = await confirmDialog({
      title: `Excluir "${tpl.titulo}"?`,
      message: "Documentos já gerados com ele continuam como estão.",
      confirmLabel: "Excluir",
      tone: "danger"
    });
    if (!ok) return;
    try {
      await deleteTemplate(auth, tpl.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao excluir template.");
    }
  }

  const grupos = useMemo(() => {
    const ordem = new Map(CATEGORIAS.map((categoria, index) => [categoria.key as string, index]));
    const map = new Map<string, DocumentoTemplateRow[]>();
    for (const tpl of templates) {
      const key = isCategoriaDocumento(tpl.categoria) ? tpl.categoria : "";
      map.set(key, [...(map.get(key) ?? []), tpl]);
    }
    return Array.from(map.entries()).sort(([a], [b]) => (ordem.get(a) ?? 99) - (ordem.get(b) ?? 99));
  }, [templates]);

  const personalizados = useMemo(() => new Set(templates.map((tpl) => modeloBaseDe(tpl.conteudo)).filter(Boolean)), [templates]);

  const modelos = useMemo(() => CATEGORIAS.map((categoria) => modeloDaCategoria(categoria.key)).filter((modelo) => modelo !== null), []);

  return (
    <FocusDialog
      open
      onClose={onClose}
      title="Templates de documentos"
      subtitle="Um template por categoria basta: forma de pagamento, IPVA e troca se ajustam à venda."
      size="xl"
      testId="template-manager"
    >
      {error ? <p className={dialogStyles.error}>{error}</p> : null}

      <div className="word-tpl-list">
        <style dangerouslySetInnerHTML={{ __html: THUMB_TYPOGRAPHY_CSS }} />
        <div className="word-tpl-list-head">
          <h3>Templates da loja</h3>
          <button type="button" className="word-action-btn is-primary" onClick={startNew}>
            <Icon name="plus" size={16} />
            Novo template
          </button>
        </div>
        {loading ? <p className={dialogStyles.hint}>Carregando...</p> : null}
        {!loading && templates.length === 0 ? (
          <p className={dialogStyles.hint}>Nenhum template próprio ainda — os modelos do sistema abaixo já atendem; personalize se quiser.</p>
        ) : null}
        {grupos.map(([categoria, itens]) => (
          <div key={categoria || "sem"} className="word-tpl-group">
            <span className="word-tpl-group-label">{categoria ? categoriaLabel(categoria) : "Sem categoria"}</span>
            <div className="word-thumb-grid">
              {itens.map((tpl) => (
                <div key={tpl.id} className={`word-thumb ${!tpl.is_active ? "is-inactive" : ""}`.trim()}>
                  <DocThumbPage conteudo={tpl.conteudo as JSONContent} />
                  <button type="button" className="word-thumb-open" aria-label={`Editar template ${tpl.titulo}`} title={`Editar "${tpl.titulo}"`} onClick={() => startEdit(tpl)} />
                  <div className="word-thumb-meta">
                    <span className="word-thumb-title" title={tpl.descricao ?? undefined}>
                      {tpl.titulo}
                      {!tpl.is_active ? <span className="word-badge"> inativo</span> : null}
                    </span>
                    <button type="button" className="word-doc-del" title="Excluir template" aria-label={`Excluir template ${tpl.titulo}`} onClick={() => void handleDelete(tpl)}>
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        <div className="word-tpl-list-head">
          <h3>Modelos do sistema</h3>
          <span className={dialogStyles.hint}>Prontos e dinâmicos. Usados quando a categoria não tem template próprio.</span>
        </div>
        <div className="word-thumb-grid">
          {modelos.map((modelo) => {
            const jaPersonalizado = personalizados.has(modelo.id);
            return (
              <div key={modelo.id} className="word-thumb">
                <DocThumbPage conteudo={modelo.conteudo as JSONContent} />
                <button
                  type="button"
                  className="word-thumb-open"
                  aria-label={`Personalizar ${modelo.titulo}`}
                  title={jaPersonalizado ? "Já personalizado — cria outra cópia" : "Personalizar (cria um template editável)"}
                  onClick={() => personalizar(modelo)}
                />
                <div className="word-thumb-meta">
                  <span className="word-thumb-title">{modelo.titulo}</span>
                  {jaPersonalizado ? <span className="word-badge">personalizado</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </FocusDialog>
  );
}
