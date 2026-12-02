"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { confirmDialog } from "@/components/ui/dialog/confirm";
import { FocusDialog, dialogStyles } from "@/components/ui/dialog/focus-dialog";
import type { RequestAuth } from "@/components/ui-grid/types";
import { CATEGORIAS, isCategoriaDocumento, type CategoriaDocumento } from "@/lib/domain/venda-documentos/categorias";
import { amostrasVenda } from "@/lib/domain/venda-documentos/amostras";
import { buildExtensions, normalizeDoc } from "@/components/vendedor/word/tiptap-config";
import { renderDocumentHTML } from "@/components/vendedor/word/print-document";
import { WordSurface } from "@/components/vendedor/word/word-surface";
import { docTypographyCss } from "@/components/vendedor/word/doc-styles";
import { MARGINS, asMarginKey, type MarginKey } from "@/components/vendedor/word/margins";
import { createTemplate, updateTemplate } from "@/components/vendedor/word/api";
import { Icon } from "@/components/vendedor/ui/icons";
import styles from "@/components/vendedor/word/word-workspace.module.css";

const PREVIEW_TYPOGRAPHY_CSS = docTypographyCss(".word-preview .word-print");

/** O que abre no editor: um template da loja, uma cópia do modelo do sistema ou um novo. */
export type TemplateEmEdicao = {
  id: string | null;
  titulo: string;
  descricao: string;
  categoria: CategoriaDocumento | "";
  isActive: boolean;
  modeloBase: string | null;
  conteudo: JSONContent;
};

/**
 * Edição do template no PALCO do Word (a mesma tela do documento): título e ações na barra
 * fixa, ribbon logo abaixo e o resto da tela é papel. "Simular venda" mostra o mesmo template
 * se ajustando a cada dinâmica (à vista, financiado, troca...).
 */
export function TemplateEditor({
  auth,
  template,
  barHeadEl,
  barRibbonEl,
  onVoltar,
  onSalvo
}: {
  auth: RequestAuth;
  template: TemplateEmEdicao;
  barHeadEl: HTMLElement | null;
  barRibbonEl: HTMLElement | null;
  onVoltar: () => void;
  onSalvo: () => void;
}) {
  const [titulo, setTitulo] = useState(template.titulo);
  const [descricao, setDescricao] = useState(template.descricao);
  const [categoria, setCategoria] = useState<CategoriaDocumento | "">(template.categoria);
  const [ativo, setAtivo] = useState(template.isActive);
  const [margin, setMargin] = useState<MarginKey>(asMarginKey(template.conteudo?.attrs?.pageMargin));
  const [detalhes, setDetalhes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [amostraKey, setAmostraKey] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const amostras = useMemo(() => amostrasVenda(), []);
  const amostra = amostras.find((item) => item.key === amostraKey) ?? null;
  const alteradoRef = useRef(false);
  const marcarAlterado = () => {
    alteradoRef.current = true;
  };

  const editor = useEditor({
    extensions: buildExtensions(),
    content: normalizeDoc(template.conteudo),
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: "word-editor-content", spellcheck: "true", lang: "pt-BR" } },
    onUpdate: marcarAlterado
  });

  function applyMargin(next: MarginKey) {
    setMargin(next);
    marcarAlterado();
    // Mantém o attr do doc em dia (o NodeView da quebra de página lê a margem).
    if (editor) editor.view.dispatch(editor.state.tr.setDocAttribute("pageMargin", next));
  }

  function alternarPreview() {
    if (preview != null || !editor) {
      setPreview(null);
      return;
    }
    setPreview(renderDocumentHTML(editor.getJSON(), amostra?.contexto ?? {}, amostra ? {} : { condicoes: "todas" }));
  }

  async function salvar() {
    if (!editor || saving) return;
    setSaving(true);
    setError(null);
    try {
      const conteudo = editor.getJSON();
      conteudo.attrs = { ...(conteudo.attrs ?? {}), pageMargin: margin, modeloBase: template.modeloBase };
      const payload = {
        titulo: titulo.trim() || "Template",
        descricao: descricao.trim() || null,
        categoria: categoria || null,
        conteudo,
        is_active: ativo
      };
      if (template.id) await updateTemplate(auth, template.id, payload);
      else await createTemplate(auth, payload);
      onSalvo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar template.");
      setSaving(false);
    }
  }

  async function voltar() {
    if (alteradoRef.current) {
      const ok = await confirmDialog({
        title: "Sair sem salvar?",
        message: "As alterações deste template serão perdidas.",
        confirmLabel: "Sair sem salvar",
        cancelLabel: "Continuar editando",
        tone: "danger"
      });
      if (!ok) return;
    }
    onVoltar();
  }

  const head = (
    <>
      <button type="button" className={styles.iconBtn} onClick={() => void voltar()} aria-label="Voltar para os templates" title="Voltar para os templates" data-testid="template-voltar">
        <Icon name="arrowLeft" size={18} />
      </button>
      <span className={styles.tag}>{template.id ? "Template" : "Novo template"}</span>
      <input
        className="word-title-input"
        placeholder="Título do template"
        value={titulo}
        onChange={(e) => {
          setTitulo(e.target.value);
          marcarAlterado();
        }}
        aria-label="Título do template"
      />
      <select
        className="word-tb-select word-categoria-select"
        value={categoria}
        onChange={(e) => {
          setCategoria(isCategoriaDocumento(e.target.value) ? e.target.value : "");
          marcarAlterado();
        }}
        aria-label="Categoria do template"
        data-testid="template-categoria"
      >
        <option value="">Sem categoria</option>
        {CATEGORIAS.map((item) => (
          <option key={item.key} value={item.key}>
            {item.label}
          </option>
        ))}
      </select>
      <button type="button" className="word-action-btn" onClick={() => setDetalhes(true)} title="Descrição e se o template está ativo" data-testid="template-detalhes">
        <Icon name="info" size={16} />
        {ativo ? "Detalhes" : "Inativo"}
      </button>
      <div className="word-editor-actions">
        <select
          className="word-tb-select"
          value={amostraKey}
          onChange={(e) => {
            setAmostraKey(e.target.value);
            setPreview(null);
          }}
          aria-label="Simular venda"
          title="Simular venda: mostra o valor de cada variável nesta venda de exemplo"
          data-testid="template-simular"
        >
          <option value="">Simular venda…</option>
          {amostras.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        <button type="button" className="word-action-btn" onClick={alternarPreview} data-testid="template-visualizar">
          <Icon name={preview != null ? "edit" : "eye"} size={16} />
          {preview != null ? "Editar" : "Visualizar"}
        </button>
        <button type="button" className="word-action-btn is-primary" onClick={() => void salvar()} disabled={saving || !editor} data-testid="template-salvar">
          <Icon name="check" size={16} />
          {saving ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </>
  );

  return (
    <div className="word-editor" data-testid="template-editor">
      {barHeadEl ? createPortal(head, barHeadEl) : <div className="word-editor-head">{head}</div>}
      {error ? <p className={styles.error}>{error}</p> : null}
      {preview != null ? (
        <div className="word-preview">
          <style dangerouslySetInnerHTML={{ __html: PREVIEW_TYPOGRAPHY_CSS }} />
          <div className="word-print" style={{ padding: `${MARGINS[margin].mm}mm` }}>
            <div className="word-print-anchor" dangerouslySetInnerHTML={{ __html: preview }} />
          </div>
        </div>
      ) : (
        <WordSurface
          editor={editor}
          marginMm={MARGINS[margin].mm}
          marginKey={margin}
          onMarginChange={applyMargin}
          toolbarContainer={barRibbonEl}
          contexto={amostra?.contexto ?? null}
        />
      )}
      <FocusDialog
        open={detalhes}
        onClose={() => setDetalhes(false)}
        title="Detalhes do template"
        size="sm"
        testId="template-detalhes-dialog"
        footer={
          <button type="button" className={`${dialogStyles.btn} ${dialogStyles.primary}`} onClick={() => setDetalhes(false)}>
            Pronto
          </button>
        }
      >
        <label className={dialogStyles.field}>
          <span className={dialogStyles.fieldLabel}>Descrição (opcional)</span>
          <input
            value={descricao}
            onChange={(e) => {
              setDescricao(e.target.value);
              marcarAlterado();
            }}
            aria-label="Descrição do template"
          />
        </label>
        <label className="word-check">
          <input
            type="checkbox"
            checked={ativo}
            onChange={(e) => {
              setAtivo(e.target.checked);
              marcarAlterado();
            }}
          />
          Ativo (pode ser usado nas vendas)
        </label>
      </FocusDialog>
    </div>
  );
}
