// © 2026 VIDAL ECOSYSTEM
"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { createSource, rotateSource, uploadDocument, type SourceSecretState, type UploadState } from "./intake-actions";
import { UploadProgress } from "./upload-progress";

const noSecret: SourceSecretState = {};
const noUpload: UploadState = {};

function CopyButton({ value, label }: { value: string; label: string }) {
  const t = useTranslations("comun");
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="self-start rounded-md border border-line-strong bg-surface px-3 py-1"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
      }}
    >
      {done ? t("copiado") : label}
    </button>
  );
}

function SecretBox({ url, secret }: { url: string; secret: string }) {
  const t = useTranslations("espacio.entradas.secreto");
  return (
    <div className="flex flex-col gap-2 rounded-md border border-success-line bg-success-bg p-3 text-sm">
      <p>
        {t.rich("aviso", {
          destacado: (chunks) => <strong>{chunks}</strong>,
          codigo: (chunks) => <code>{chunks}</code>,
        })}
      </p>
      <span className="text-xs text-muted">{t("url")}</span>
      <code className="break-all rounded bg-surface p-2">{url}</code>
      <CopyButton value={url} label={t("copiarUrl")} />
      <span className="text-xs text-muted">{t("secreto")}</span>
      <code className="break-all rounded bg-surface p-2">{secret}</code>
      <CopyButton value={secret} label={t("copiarSecreto")} />
    </div>
  );
}

export function CreateSourceForm({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations("espacio.entradas");
  const [state, action, pending] = useActionState(createSource, noSecret);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="flex flex-col gap-1 text-sm">
          {t("nombre")}
          <input
            name="name"
            required
            maxLength={80}
            placeholder={t("nombreEjemplo")}
            className="w-64 rounded-md border border-line-strong px-3 py-2"
          />
        </label>
        <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-fg disabled:opacity-60">
          {pending ? t("creando") : t("crear")}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-sm text-danger-fg">{state.error}</p> : null}
      {state.url && state.secret ? <SecretBox url={state.url} secret={state.secret} /> : null}
    </div>
  );
}

export function RotateSourceButton({ workspaceId, sourceId }: { workspaceId: string; sourceId: string }) {
  const t = useTranslations("espacio.entradas");
  const [state, action, pending] = useActionState(rotateSource, noSecret);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="sourceId" value={sourceId} />
        <button type="submit" disabled={pending} className="underline disabled:opacity-60">
          {pending ? t("rotando") : t("rotar")}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-danger-fg">{state.error}</p> : null}
      {state.url && state.secret ? <SecretBox url={state.url} secret={state.secret} /> : null}
    </div>
  );
}

export function UploadForm({ workspaceId, maxMb }: { workspaceId: string; maxMb: number }) {
  const t = useTranslations("espacio.subir");
  const [state, action, pending] = useActionState(uploadDocument, noUpload);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <label className="flex flex-col gap-1 text-sm">
        {t("etiqueta", { mb: maxMb })}
        <input name="file" type="file" accept="application/pdf,.pdf" required className="text-sm" />
      </label>
      <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-fg disabled:opacity-60">
        {pending ? t("subiendo") : t("subir")}
      </button>
      {state.error ? <p role="alert" className="w-full text-sm text-danger-fg">{state.error}</p> : null}
      {state.uploaded ? (
        <UploadProgress key={state.uploaded.executionId} workspaceId={workspaceId} {...state.uploaded} />
      ) : null}
    </form>
  );
}
