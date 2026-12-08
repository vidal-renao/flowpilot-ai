// © 2026 VIDAL ECOSYSTEM
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { isFinished, POLL_MS, SLOW_AFTER_S, STOP_AFTER_S, type UploadStage } from "@/lib/intake-progress";
import { uploadProgress } from "./intake-actions";

const STEPS = ["recibido", "en_cola", "procesando", "listo"] as const;

/** Paso en curso de cada etapa; con `listo` todos quedan hechos. */
const CURRENT: Record<Exclude<UploadStage, "fallido">, number> = {
  en_cola: 1,
  reintento: 1,
  procesando: 2,
  listo: STEPS.length,
};

export function UploadProgress(props: { workspaceId: string; documentId: string; executionId: string }) {
  const { workspaceId, documentId, executionId } = props;
  const t = useTranslations("espacio.subir.progreso");
  const [stage, setStage] = useState<UploadStage>("en_cola");
  const [seconds, setSeconds] = useState(0);
  const finished = isFinished(stage);
  const stopped = !finished && seconds >= STOP_AFTER_S;
  const waiting = !finished && !stopped;

  useEffect(() => {
    if (!waiting) return;
    const clock = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(clock);
  }, [waiting]);

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await uploadProgress(workspaceId, executionId);
        if (active && next) setStage(next);
      } catch {
        // Un fallo puntual de red no detiene el seguimiento: se vuelve a preguntar.
      }
      if (active) timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [waiting, workspaceId, executionId]);

  return (
    <div className="flex w-full flex-col gap-2 rounded-md border border-line p-3 text-sm">
      <p role="status" className={stage === "fallido" ? "text-danger-fg" : undefined}>
        {t(`estado.${stage}`)}
      </p>
      {stage === "fallido" ? (
        <Link href={`/panel/${workspaceId}/ejecuciones`} className="self-start underline">
          {t("verEjecuciones")}
        </Link>
      ) : (
        <ol className="flex flex-wrap gap-x-4 gap-y-1">
          {STEPS.map((step, index) => {
            const done = index < CURRENT[stage];
            const current = index === CURRENT[stage];
            return (
              <li
                key={step}
                aria-current={current ? "step" : undefined}
                className={current ? "font-medium" : done ? "text-success-fg" : "text-subtle"}
              >
                <span aria-hidden="true">{done ? "✓ " : current ? "● " : "○ "}</span>
                {t(`pasos.${step}`)}
              </li>
            );
          })}
        </ol>
      )}
      {waiting ? <p className="font-mono text-xs tabular-nums text-subtle">{t("tiempo", { segundos: seconds })}</p> : null}
      {waiting && seconds >= SLOW_AFTER_S ? <p className="text-warn-fg">{t("lento")}</p> : null}
      {stopped ? <p className="text-warn-fg">{t("detenido")}</p> : null}
      {stage === "listo" ? (
        <Link href={`/panel/${workspaceId}/revision/${documentId}`} className="self-start underline">
          {t("abrir")}
        </Link>
      ) : null}
    </div>
  );
}
