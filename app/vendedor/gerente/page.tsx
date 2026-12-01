import { Suspense } from "react";
import { GerenteWorkspace } from "@/components/vendedor/gerente/gerente-workspace";

export const dynamic = "force-dynamic";

export default function VendedorGerentePage() {
  // Suspense: GerenteWorkspace lê ?aba= e ?carro= via useSearchParams.
  return (
    <Suspense fallback={null}>
      <GerenteWorkspace />
    </Suspense>
  );
}
