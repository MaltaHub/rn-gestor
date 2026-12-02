"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { isAnyDialogOpen, useDialogLayer } from "@/components/ui/dialog/dialog-stack";
import styles from "@/components/ui/dialog/dialog.module.css";

export type FocusDialogSize = "sm" | "md" | "lg" | "xl";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/** Painel acoplado ao lado do conteúdo (não sobrepõe): largura arrastável e lembrada. */
export type FocusDialogDock = {
  storageKey: string;
  defaultWidth: number;
  minWidth?: number;
};

/** Painel solto num canto: não cobre a página nem prende o foco; arrasta pelo cabeçalho e recolhe. */
export type FocusDialogFloating = {
  storageKey: string;
  minimized: boolean;
  onToggleMinimize: () => void;
};

type Ponto = { x: number; y: number };

const FLOATING_MARGIN = 8;
/** Abaixo disto o painel ocupa a largura e fica preso embaixo (celular): não arrasta. */
const FLOATING_MIN_VIEWPORT = 720;

function readFloatingPosition(floating: FocusDialogFloating | undefined): Ponto | null {
  if (!floating || typeof window === "undefined") return null;
  try {
    const { x, y } = JSON.parse(window.localStorage.getItem(floating.storageKey) ?? "null") as Ponto;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  } catch {
    return null;
  }
}

/** Dentro da janela, mesmo depois de ela encolher. */
function clampFloating(ponto: Ponto, root: HTMLElement): Ponto {
  const max = (tamanho: number, janela: number) => Math.max(FLOATING_MARGIN, janela - tamanho - FLOATING_MARGIN);
  return {
    x: Math.round(Math.min(Math.max(FLOATING_MARGIN, ponto.x), max(root.offsetWidth, window.innerWidth))),
    y: Math.round(Math.min(Math.max(FLOATING_MARGIN, ponto.y), max(root.offsetHeight, window.innerHeight)))
  };
}

/** O conteúdo ao lado (grid) nunca fica mais estreito que isto. */
const DOCK_MIN_SIBLING = 360;
const DOCK_STEP = 24;

function readDockWidth(dock: FocusDialogDock | undefined) {
  if (!dock) return 0;
  if (typeof window === "undefined") return dock.defaultWidth;
  try {
    const stored = Number(window.localStorage.getItem(dock.storageKey));
    return Number.isFinite(stored) && stored > 0 ? stored : dock.defaultWidth;
  } catch {
    return dock.defaultWidth;
  }
}

function saveDockWidth(dock: FocusDialogDock, width: number) {
  try {
    window.localStorage.setItem(dock.storageKey, String(Math.round(width)));
  } catch {
    // Sem storage: a largura vale só nesta sessão.
  }
}

/**
 * Casca ÚNICA de todo form flutuante do app (registro, confirmação, escolha):
 * foco preso dentro, Esc fecha, foco volta para quem abriu, e o diálogo aberto
 * por último fica na frente. Visual do seletor de coluna do OCR.
 *
 * Com `dock`, a mesma casca vira painel ACOPLADO ao lado do conteúdo (form
 * principal do grid no desktop): não sobrepõe nem prende o foco — dá para
 * seguir clicando no grid — e os forms abertos a partir dele flutuam por cima.
 *
 * Com `floating`, fica SOLTO num canto da tela (assistente): a página continua
 * usável por baixo e qualquer outro diálogo abre por cima.
 */
export function FocusDialog(props: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Conteúdo extra no cabeçalho (ex.: navegação anterior/próximo). */
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: FocusDialogSize;
  /** Tarja de aviso no cabeçalho (ex.: campos importantes faltando). */
  tone?: "default" | "warning" | "danger";
  testId?: string;
  /** testid do cabeçalho (título + ações). */
  headTestId?: string;
  overlayTestId?: string;
  closeTestId?: string;
  /** Clique fora fecha? (forms com dados digitados preferem não). */
  closeOnBackdrop?: boolean;
  /** Enquanto salva: Esc/fechar ficam bloqueados. */
  busy?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Envolve o corpo+rodapé num <form> (Enter envia). */
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  formRef?: RefObject<HTMLFormElement | null>;
  /** Avisado quando o usuário mexe em qualquer campo (para confirmar descarte). */
  onFieldChange?: () => void;
  bodyClassName?: string;
  /** Flutua encostado à direita, na altura toda (pop-up lateral). */
  side?: boolean;
  /** Acopla ao lado do conteúdo em vez de flutuar (o pai é uma linha flex). */
  dock?: FocusDialogDock;
  /** Solto num canto, sem cobrir a página. */
  floating?: FocusDialogFloating;
}) {
  const { open, onClose, busy, dock, floating } = props;
  // Acoplado ou solto: não entra na pilha, não prende o foco nem bloqueia a página.
  const docked = Boolean(dock) || Boolean(floating);
  const { isTop, zIndex } = useDialogLayer(open && !docked);
  const dialogRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  const [dockWidth, setDockWidth] = useState(() => readDockWidth(dock));
  const dockWidthRef = useRef(dockWidth);
  const [position, setPosition] = useState<Ponto | null>(() => readFloatingPosition(floating));
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    dockWidthRef.current = dockWidth;
  }, [dockWidth]);

  // Foco inicial e devolução do foco ao fechar.
  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let firstFocused: Element | null = null;
    const frame = window.requestAnimationFrame(() => {
      const root = dialogRef.current;
      if (!root) return;
      const body = root.querySelector<HTMLElement>(`.${styles.body}`) ?? root;
      // Primeiro CAMPO antes de qualquer link/botão (chips no topo do form não roubam o foco).
      const firstField = focusables(body).find((el) => el.matches("input, select, textarea"));
      const target =
        props.initialFocusRef?.current ??
        root.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ??
        firstField ??
        focusables(body)[0] ??
        root;
      target.focus({ preventScroll: true });
      firstFocused = target;
    });
    // Conteúdo que monta depois (dados carregando): o campo marcado como foco
    // inicial ganha o foco quando aparecer — se o usuário ainda não mexeu.
    const retries = [350, 1000].map((delay) =>
      window.setTimeout(() => {
        const root = dialogRef.current;
        const auto = root?.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
        const active = document.activeElement;
        if (auto && active !== auto && (active === firstFocused || active === root || active === document.body)) {
          auto.focus({ preventScroll: true });
          firstFocused = auto;
        }
      }, delay)
    );
    return () => {
      window.cancelAnimationFrame(frame);
      retries.forEach((timer) => window.clearTimeout(timer));
      const opener = openerRef.current;
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
    // initialFocusRef é estável por contrato (ref).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Acoplado: Esc fecha quando o foco está no painel e nada flutua por cima.
  useEffect(() => {
    if (!open || !docked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isAnyDialogOpen()) return;
      const root = dialogRef.current;
      if (!root || !(event.target instanceof Node) || !root.contains(event.target)) return;
      if (event.target instanceof Element && event.target.closest("[data-dialog-esc='local']")) return;
      event.preventDefault();
      if (!busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, docked, onClose, open]);

  // Esc fecha só o diálogo do topo; Tab circula dentro dele.
  useEffect(() => {
    if (!open || !isTop || docked) return;
    const onKey = (event: KeyboardEvent) => {
      const root = dialogRef.current;
      if (!root) return;
      if (event.key === "Escape") {
        // Listas/menus dentro do form tratam o próprio Esc (fecham só a lista).
        if (event.target instanceof Element && event.target.closest("[data-dialog-esc='local']")) return;
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables(root);
      if (items.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!root.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, docked, isTop, onClose, open]);

  // Janela mudou de tamanho, ou o painel abriu/recolheu: continua inteiro na tela.
  const floatingMinimized = floating?.minimized;
  useEffect(() => {
    if (!open || !mounted || floatingMinimized === undefined) return;
    const ajustar = () => {
      const root = dialogRef.current;
      if (root) setPosition((atual) => atual && clampFloating(atual, root));
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  }, [floatingMinimized, mounted, open]);

  if (!open || !mounted) return null;

  function startFloatingDrag(event: React.PointerEvent<HTMLElement>) {
    const root = dialogRef.current;
    if (!floating || !root || event.button !== 0 || window.innerWidth <= FLOATING_MIN_VIEWPORT) return;
    if (event.target instanceof Element && event.target.closest("button, a, input")) return;
    event.preventDefault();
    const { left, top } = root.getBoundingClientRect();
    const desvio = { x: event.clientX - left, y: event.clientY - top };
    let ultima: Ponto = { x: left, y: top };
    const onMove = (moveEvent: PointerEvent) => {
      ultima = clampFloating({ x: moveEvent.clientX - desvio.x, y: moveEvent.clientY - desvio.y }, root);
      setPosition(ultima);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      try {
        window.localStorage.setItem(floating.storageKey, JSON.stringify(ultima));
      } catch {
        // Sem storage: a posição vale só nesta sessão.
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function resizeDock(next: number) {
    if (!dock) return dockWidthRef.current;
    const available = dialogRef.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    const min = dock.minWidth ?? 320;
    const max = Math.max(min, available - DOCK_MIN_SIBLING);
    const width = Math.round(Math.min(max, Math.max(min, next)));
    dockWidthRef.current = width;
    setDockWidth(width);
    return width;
  }

  function startDockDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!dock || event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = dialogRef.current?.getBoundingClientRect().width ?? dockWidthRef.current;
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (moveEvent: PointerEvent) => {
      resizeDock(startWidth + (startX - moveEvent.clientX));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
      saveDockWidth(dock, dockWidthRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const body = (
    <>
      <div className={`${styles.body} ${props.bodyClassName ?? ""}`}>{props.children}</div>
      {props.footer ? <footer className={styles.foot}>{props.footer}</footer> : null}
    </>
  );

  const header = (
    <header className={styles.head} data-testid={props.headTestId} onPointerDown={floating ? startFloatingDrag : undefined}>
      <div className={styles.titles}>
        <strong id={titleId} className={styles.title}>
          {props.title}
        </strong>
        {props.subtitle ? <small className={styles.subtitle}>{props.subtitle}</small> : null}
      </div>
      {props.headerExtra}
      {floating ? (
        <button
          type="button"
          className={styles.close}
          onClick={floating.onToggleMinimize}
          aria-expanded={!floating.minimized}
          aria-label={floating.minimized ? "Expandir" : "Recolher"}
          title={floating.minimized ? "Expandir" : "Recolher"}
          data-testid="floating-minimize"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={floating.minimized ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
          </svg>
        </button>
      ) : null}
      <button
        type="button"
        className={styles.close}
        onClick={onClose}
        disabled={busy}
        aria-label="Fechar"
        title="Fechar (Esc)"
        data-testid={props.closeTestId}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </header>
  );

  const content = props.onSubmit ? (
    <form className={styles.formWrap} onSubmit={props.onSubmit} ref={props.formRef} onChangeCapture={props.onFieldChange} noValidate>
      {body}
    </form>
  ) : (
    body
  );

  if (dock) {
    return (
      <>
        <div
          className={styles.dockHandle}
          role="separator"
          aria-orientation="vertical"
          aria-label="Largura do painel"
          title="Arraste para mudar a largura (duplo clique volta ao padrão)"
          tabIndex={0}
          data-testid="dock-resize"
          onPointerDown={startDockDrag}
          onDoubleClick={() => saveDockWidth(dock, resizeDock(dock.defaultWidth))}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            saveDockWidth(dock, resizeDock(dockWidthRef.current + (event.key === "ArrowLeft" ? DOCK_STEP : -DOCK_STEP)));
          }}
        />
        <aside
          ref={dialogRef}
          className={`${styles.dialog} ${styles.docked}`}
          data-tone={props.tone ?? "default"}
          style={{ width: dockWidth }}
          aria-labelledby={titleId}
          tabIndex={-1}
          data-testid={props.testId}
        >
          {header}
          {content}
        </aside>
      </>
    );
  }

  if (floating) {
    return createPortal(
      <div
        ref={(node) => {
          dialogRef.current = node;
        }}
        className={`${styles.dialog} ${styles.floating}`}
        data-tone={props.tone ?? "default"}
        data-minimized={floating.minimized ? "true" : undefined}
        style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={props.testId}
      >
        {header}
        {content}
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      className={styles.overlay}
      style={{ zIndex }}
      data-testid={props.overlayTestId}
      data-top={isTop ? "true" : undefined}
      data-side={props.side ? "true" : undefined}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (isTop && props.closeOnBackdrop !== false && !busy) onClose();
      }}
    >
      <div
        ref={(node) => {
          dialogRef.current = node;
        }}
        className={styles.dialog}
        data-size={props.size ?? "md"}
        data-side={props.side ? "true" : undefined}
        data-tone={props.tone ?? "default"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={props.testId}
      >
        {header}
        {content}
      </div>
    </div>,
    document.body
  );
}

export { styles as dialogStyles };
