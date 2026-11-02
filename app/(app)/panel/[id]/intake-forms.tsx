// © 2026 VIDAL ECOSYSTEM
"use client";

import { useActionState, useState } from "react";
import { createSource, rotateSource, uploadDocument, type SourceSecretState, type UploadState } from "./intake-actions";

const noSecret: SourceSecretState = {};
const noUpload: UploadState = {};

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="self-start rounded-md border border-zinc-300 bg-white px-3 py-1"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
      }}
    >
      {done ? "Copiado" : label}
    </button>
  );
}

function SecretBox({ url, secret }: { url: string; secret: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm">
      <p>
        Guarda el secreto ahora: <strong>no se volverá a mostrar</strong>. Si lo pierdes, pulsa «Rotar secreto». Firma cada
        envío con HMAC-SHA256 (ver <code>scripts/send-webhook.mjs</code>).
      </p>
      <span className="text-xs text-zinc-600">URL</span>
      <code className="break-all rounded bg-white p-2">{url}</code>
      <CopyButton value={url} label="Copiar URL" />
      <span className="text-xs text-zinc-600">Secreto</span>
      <code className="break-all rounded bg-white p-2">{secret}</code>
      <CopyButton value={secret} label="Copiar secreto" />
    </div>
  );
}

export function CreateSourceForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(createSource, noSecret);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="flex flex-col gap-1 text-sm">
          Nombre de la entrada
          <input name="name" required maxLength={80} placeholder="ERP Abacus" className="w-64 rounded-md border border-zinc-300 px-3 py-2" />
        </label>
        <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
          {pending ? "Creando…" : "Crear webhook"}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
      {state.url && state.secret ? <SecretBox url={state.url} secret={state.secret} /> : null}
    </div>
  );
}

export function RotateSourceButton({ workspaceId, sourceId }: { workspaceId: string; sourceId: string }) {
  const [state, action, pending] = useActionState(rotateSource, noSecret);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="sourceId" value={sourceId} />
        <button type="submit" disabled={pending} className="underline disabled:opacity-60">
          {pending ? "Rotando…" : "Rotar secreto"}
        </button>
      </form>
      {state.error ? <p role="alert" className="text-red-700">{state.error}</p> : null}
      {state.url && state.secret ? <SecretBox url={state.url} secret={state.secret} /> : null}
    </div>
  );
}

export function UploadForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(uploadDocument, noUpload);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <label className="flex flex-col gap-1 text-sm">
        PDF (máx. 10 MB)
        <input name="file" type="file" accept="application/pdf,.pdf" required className="text-sm" />
      </label>
      <button type="submit" disabled={pending} className="rounded-md bg-zinc-900 px-3 py-2 text-white disabled:opacity-60">
        {pending ? "Subiendo…" : "Subir PDF"}
      </button>
      {state.error ? <p role="alert" className="w-full text-sm text-red-700">{state.error}</p> : null}
      {state.ok ? <p role="status" className="w-full text-sm text-emerald-700">Documento recibido y en cola.</p> : null}
    </form>
  );
}
