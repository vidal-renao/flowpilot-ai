// © 2026 VIDAL ECOSYSTEM
// Campo de categoría contable con las propuestas de B11.
// Las propuestas llegan como promesa desde el servidor: el formulario se dibuja y se puede
// usar desde el primer momento, y si la sugerencia tarda o falla simplemente no aparece.
// Rellenar el campo es un gesto de la persona; nada se guarda al pulsar una propuesta.
"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Suspense, use, useState } from "react";

/** Misma forma que `CategorySuggestion` de `lib/server/embeddings`, sin importar nada del servidor. */
export type CategoryProposal = { category: string; score: number; source: "proveedor" | "similitud" };

export function CategoryField(props: {
  current: string;
  maxLength: number;
  proposals: Promise<CategoryProposal[]>;
}) {
  const t = useTranslations("revisionDoc");
  const [value, setValue] = useState(props.current);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t("categoria.etiqueta")}</span>
        <input
          name="category"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={props.maxLength}
          placeholder={t("categoria.ejemplo")}
          className="rounded-md border border-zinc-300 px-2 py-1"
        />
      </label>
      <p className="text-xs text-zinc-600">{t("categoria.aviso")}</p>
      <Suspense fallback={null}>
        <Proposals proposals={props.proposals} onPick={setValue} />
      </Suspense>
    </div>
  );
}

function Proposals({ proposals, onPick }: { proposals: Promise<CategoryProposal[]>; onPick: (value: string) => void }) {
  const t = useTranslations("revisionDoc");
  const format = useFormatter();
  const list = use(proposals);
  if (list.length === 0) return null;

  return (
    <ul className="flex flex-col gap-1" aria-label={t("categoria.propuestas")}>
      {list.map((proposal) => (
        <li key={`${proposal.source}:${proposal.category}`}>
          <button
            type="button"
            onClick={() => onPick(proposal.category)}
            title={t("categoria.usar", { categoria: proposal.category })}
            className="flex w-full flex-col items-start gap-0 rounded-md border border-zinc-200 px-2 py-1 text-left text-sm hover:bg-zinc-50"
          >
            <span className="font-medium">{proposal.category}</span>
            <span className="text-xs text-zinc-600">
              {proposal.source === "proveedor"
                ? t("categoria.fuente.proveedor")
                : t("categoria.fuente.similitud", {
                    parecido: format.number(proposal.score, { style: "percent", maximumFractionDigits: 0 }),
                  })}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
