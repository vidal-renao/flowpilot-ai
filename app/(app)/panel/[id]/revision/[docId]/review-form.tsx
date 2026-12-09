// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, type FormEvent } from "react";
import type de from "@/messages/de.json";
import { rejectAction, reviewAction, type ReviewState } from "../actions";
import { CategoryField, type CategoryProposal } from "./category-field";

/** Claves del espacio de nombres `campos`: una etiqueta mal escrita no compila. */
type FieldLabel = keyof typeof de.campos;

const FIELDS: {
  name: string;
  label: FieldLabel;
  type?: string;
  inputMode?: "decimal";
}[] = [
  { name: "supplier_name", label: "supplier_name" },
  { name: "supplier_vat_id", label: "supplier_vat_id" },
  { name: "invoice_number", label: "invoice_number" },
  { name: "invoice_date", label: "invoice_date", type: "date" },
  { name: "due_date", label: "due_date", type: "date" },
  { name: "currency", label: "currency" },
  { name: "net_amount", label: "net_amount", inputMode: "decimal" },
  { name: "vat_rate", label: "vat_rate_pct", inputMode: "decimal" },
  { name: "vat_amount", label: "vat_amount", inputMode: "decimal" },
  { name: "total_amount", label: "total_amount", inputMode: "decimal" },
  { name: "iban", label: "iban" },
];

const empty: ReviewState = {};

export function ReviewForm(props: {
  /** false si no hay datos extraídos: solo se puede rechazar. */
  canEdit: boolean;
  workspaceId: string;
  documentId: string;
  version: number;
  values: Record<string, string>;
  doubtful: string[];
  fails: { code: string; message: string }[];
  rejectReasons: { value: string; label: string }[];
  approveReasons: { value: string; label: string }[];
  /** Categoría contable guardada, si la hay. */
  category: string;
  categoryMaxLength: number;
  /** Propuestas de B11. Promesa a propósito: la pantalla no espera por ellas. */
  categoryProposals: Promise<CategoryProposal[]>;
}) {
  const t = useTranslations("revisionDoc");
  const tCampos = useTranslations("campos");
  const [state, review, reviewing] = useActionState(reviewAction, empty);
  const [rejected, reject, rejecting] = useActionState(rejectAction, empty);
  // React vacía el formulario al terminar una acción, también si devolvió un error. Enviándola a mano
  // se conserva lo escrito; `action` sigue puesto para que antes de hidratar no vaya por GET.
  const submitReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => review(data));
  };
  // Los de la página más los que haya creado la corrección que se acaba de enviar.
  const fails = [...props.fails, ...(state.fails ?? []).filter((f) => !props.fails.some((p) => p.code === f.code))];
  const hidden = (
    <>
      <input type="hidden" name="workspaceId" value={props.workspaceId} />
      <input type="hidden" name="documentId" value={props.documentId} />
      <input type="hidden" name="version" value={props.version} />
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      {!props.canEdit ? (
        <p className="text-sm text-muted">{t("sinDatos")}</p>
      ) : (
        // `key`: al guardar cambia la versión y el formulario se rehace con lo que quedó guardado.
        <form key={props.version} action={review} onSubmit={submitReview} className="flex flex-col gap-3">
          {hidden}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FIELDS.map((field) => {
              const invalid = state.fields?.includes(field.name);
              const doubtful = props.doubtful.includes(field.name);
              return (
                <label key={field.name} className="flex flex-col gap-1 text-sm">
                  <span>
                    {tCampos(field.label)}
                    {doubtful ? <span className="ml-1 text-warn-fg">{t("dudoso")}</span> : null}
                  </span>
                  <input
                    name={field.name}
                    type={field.type ?? "text"}
                    inputMode={field.inputMode}
                    defaultValue={props.values[field.name] ?? ""}
                    aria-invalid={invalid || undefined}
                    className={`rounded-md border px-2 py-1 ${invalid ? "border-danger-fg" : doubtful ? "border-warn-line" : "border-line-strong"}`}
                  />
                </label>
              );
            })}
          </div>

          <CategoryField
            current={props.category}
            maxLength={props.categoryMaxLength}
            proposals={props.categoryProposals}
          />

          {fails.length > 0 ? (
            <fieldset className="flex flex-col gap-2 rounded-md border border-danger-line p-3 text-sm">
              <legend className="px-1 font-medium">{t("conErrores.titulo")}</legend>
              <p className="text-muted">{t("conErrores.explicacion")}</p>
              {fails.map((fail) => (
                <label key={fail.code} className="flex items-start gap-2">
                  <input type="checkbox" name="confirmed" value={fail.code} className="mt-1" />
                  <span>{t("conErrores.confirmo", { mensaje: fail.message })}</span>
                </label>
              ))}
              <div className="flex flex-col gap-1">
                <label htmlFor="approve-reason">{t("conErrores.motivo")}</label>
                <select
                  id="approve-reason"
                  name="approveReason"
                  defaultValue=""
                  className="rounded-md border border-line-strong px-2 py-1"
                >
                  <option value="" disabled>
                    {t("conErrores.elige")}
                  </option>
                  {props.approveReasons.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </fieldset>
          ) : null}

          {state.error ? (
            <p role="alert" className="text-sm text-danger-fg">
              {state.error}
            </p>
          ) : null}
          {state.saved ? (
            <p role="status" className="text-sm text-success-fg">
              {t("guardado")}
            </p>
          ) : null}

          <div className="flex gap-2">
            <button
              type="submit"
              name="intent"
              value="save"
              disabled={reviewing}
              className="rounded-md border border-line-strong px-3 py-2 text-sm"
            >
              {t("guardar")}
            </button>
            <button
              type="submit"
              name="intent"
              value="approve"
              disabled={reviewing}
              className="rounded-md bg-emerald-700 px-3 py-2 text-sm text-white"
            >
              {t("aprobar")}
            </button>
          </div>
        </form>
      )}

      <form action={reject} className="flex items-end gap-2 border-t border-line pt-4">
        {hidden}
        <label className="flex flex-col gap-1 text-sm">
          <span>{t("rechazo.etiqueta")}</span>
          <select name="reason" required defaultValue="" className="rounded-md border border-line-strong px-2 py-1">
            <option value="" disabled>
              {t("rechazo.elige")}
            </option>
            {props.rejectReasons.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={rejecting}
          className="rounded-md border border-danger-line px-3 py-2 text-sm text-danger-fg"
        >
          {t("rechazo.boton")}
        </button>
        {rejected.error ? (
          <p role="alert" className="text-sm text-danger-fg">
            {rejected.error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
