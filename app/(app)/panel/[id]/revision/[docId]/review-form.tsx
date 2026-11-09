// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState } from "react";
import { rejectAction, reviewAction, type ReviewState } from "../actions";

const FIELDS: {
  name: string;
  label: string;
  type?: string;
  inputMode?: "decimal";
}[] = [
  { name: "supplier_name", label: "Proveedor" },
  { name: "supplier_vat_id", label: "Número CHE" },
  { name: "invoice_number", label: "Número de factura" },
  { name: "invoice_date", label: "Fecha", type: "date" },
  { name: "due_date", label: "Vencimiento", type: "date" },
  { name: "currency", label: "Moneda" },
  { name: "net_amount", label: "Neto", inputMode: "decimal" },
  { name: "vat_rate", label: "Tipo de IVA (%)", inputMode: "decimal" },
  { name: "vat_amount", label: "IVA", inputMode: "decimal" },
  { name: "total_amount", label: "Total", inputMode: "decimal" },
  { name: "iban", label: "IBAN" },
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
}) {
  const [state, review, reviewing] = useActionState(reviewAction, empty);
  const [rejected, reject, rejecting] = useActionState(rejectAction, empty);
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
        <p className="text-sm text-zinc-600">
          Este documento no tiene datos extraídos. Solo se puede rechazar.
        </p>
      ) : (
        <form action={review} className="flex flex-col gap-3">
          {hidden}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FIELDS.map((field) => {
              const invalid = state.fields?.includes(field.name);
              const doubtful = props.doubtful.includes(field.name);
              return (
                <label key={field.name} className="flex flex-col gap-1 text-sm">
                  <span>
                    {field.label}
                    {doubtful ? (
                      <span className="ml-1 text-amber-700">· dudoso</span>
                    ) : null}
                  </span>
                  <input
                    name={field.name}
                    type={field.type ?? "text"}
                    inputMode={field.inputMode}
                    defaultValue={props.values[field.name] ?? ""}
                    aria-invalid={invalid || undefined}
                    className={`rounded-md border px-2 py-1 ${invalid ? "border-red-500" : doubtful ? "border-amber-400" : "border-zinc-300"}`}
                  />
                </label>
              );
            })}
          </div>

          {props.fails.length > 0 ? (
            <fieldset className="flex flex-col gap-2 rounded-md border border-red-200 p-3 text-sm">
              <legend className="px-1 font-medium">Aprobar con errores</legend>
              <p className="text-zinc-600">
                Solo si has comprobado cada error. Queda registrado con tu
                nombre y el motivo.
              </p>
              {props.fails.map((fail) => (
                <label key={fail.code} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    name="confirmed"
                    value={fail.code}
                    className="mt-1"
                  />
                  <span>Confirmo: {fail.message}</span>
                </label>
              ))}
              <label className="flex flex-col gap-1">
                <span>Motivo</span>
                <input
                  name="reason"
                  maxLength={200}
                  className="rounded-md border border-zinc-300 px-2 py-1"
                  placeholder="Ej.: el proveedor cambió de banco"
                />
              </label>
            </fieldset>
          ) : null}

          {state.error ? (
            <p role="alert" className="text-sm text-red-700">
              {state.error}
            </p>
          ) : null}
          {state.saved ? (
            <p role="status" className="text-sm text-emerald-700">
              Correcciones guardadas. Las reglas se han recalculado.
            </p>
          ) : null}

          <div className="flex gap-2">
            <button
              type="submit"
              name="intent"
              value="save"
              disabled={reviewing}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm"
            >
              Guardar correcciones
            </button>
            <button
              type="submit"
              name="intent"
              value="approve"
              disabled={reviewing}
              className="rounded-md bg-emerald-700 px-3 py-2 text-sm text-white"
            >
              Aprobar
            </button>
          </div>
        </form>
      )}

      <form
        action={reject}
        className="flex items-end gap-2 border-t border-zinc-200 pt-4"
      >
        {hidden}
        <label className="flex flex-col gap-1 text-sm">
          <span>Motivo de rechazo</span>
          <select
            name="reason"
            required
            defaultValue=""
            className="rounded-md border border-zinc-300 px-2 py-1"
          >
            <option value="" disabled>
              Elige un motivo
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
          className="rounded-md border border-red-300 px-3 py-2 text-sm text-red-700"
        >
          Rechazar
        </button>
        {rejected.error ? (
          <p role="alert" className="text-sm text-red-700">
            {rejected.error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
