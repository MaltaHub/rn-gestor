"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { urlParaMetricas } from "@/lib/ux/url-metricas";

/** Speed Insights e Analytics da Vercel (só em produção). Nada do endereço identifica veículo ou pessoa. */
export function VercelMetricas() {
  return (
    <>
      <Analytics beforeSend={(evento) => ({ ...evento, url: urlParaMetricas(evento.url) })} />
      <SpeedInsights beforeSend={(evento) => ({ ...evento, url: urlParaMetricas(evento.url) })} />
    </>
  );
}
