"use client";

import { useAuthActionsContext, useAuthSessionState } from "@/components/auth/auth-provider";
import styles from "@/components/profile/profile.module.css";
import { ROLE_ORDER, type AppRole } from "@/lib/domain/access";

const CARGO_LABEL: Record<AppRole, string> = {
  VENDEDOR: "Vendedor",
  SECRETARIO: "Secretário",
  GERENTE: "Gerente",
  ADMINISTRADOR: "Administrador"
};

/** Só para o administrador de verdade: usar o app com o acesso de outro cargo, para testar. */
export function AcessoTesteCard() {
  const { actor } = useAuthSessionState();
  const { testarCargo } = useAuthActionsContext();
  if (actor?.realRole !== "ADMINISTRADOR") return null;

  return (
    <section className={styles.card} aria-labelledby="profile-acesso-title" data-testid="profile-acesso-teste">
      <div className={styles.cardHead}>
        <h2 id="profile-acesso-title">Testar outro acesso</h2>
        <p>O app passa a funcionar com o cargo escolhido neste navegador. Seu cadastro continua administrador, e o que você gravar fica no seu nome.</p>
      </div>
      <div className={styles.cargos} role="group" aria-label="Cargo em uso">
        {ROLE_ORDER.map((cargo) => (
          <button
            key={cargo}
            type="button"
            className={styles.ghostBtn}
            aria-pressed={actor.role === cargo}
            disabled={actor.role === cargo}
            onClick={() => testarCargo(cargo === "ADMINISTRADOR" ? null : cargo)}
            data-testid={`profile-acesso-${cargo}`}
          >
            {CARGO_LABEL[cargo]}
          </button>
        ))}
      </div>
    </section>
  );
}
