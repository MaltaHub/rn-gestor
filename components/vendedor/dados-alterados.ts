"use client";

import { useEffect, useRef } from "react";

const EVENTO = "vendedor:dados-alterados";

/** Algo fora da tela (o assistente) gravou: quem mostra veículo recarrega. */
export function avisarDadosAlterados() {
  window.dispatchEvent(new Event(EVENTO));
}

export function useDadosAlterados(recarregar: () => void) {
  const ref = useRef(recarregar);
  useEffect(() => {
    ref.current = recarregar;
  });
  useEffect(() => {
    const aoAlterar = () => ref.current();
    window.addEventListener(EVENTO, aoAlterar);
    return () => window.removeEventListener(EVENTO, aoAlterar);
  }, []);
}
