// © 2026 VIDAL ECOSYSTEM
// Acciones de `audit_log` que escriben las migraciones; cada una tiene texto en `espacio.registro.acciones`.

export const AUDIT_ACTIONS = [
  "workspace.created",
  "workspace.updated",
  "workspace.retention_changed",
  "ai_consent.granted",
  "ai_consent.revoked",
  "member.added",
  "member.role_changed",
  "member.removed",
  "invitation.created",
  "invitation.accepted",
  "invitation.revoked",
  "source.created",
  "source.rotated",
  "source.disabled",
  "source.enabled",
  "document.received",
  "document.corrected",
  "document.approved",
  "document.rejected",
  "document.categorized",
  "execution.failed",
  "execution.retried",
  "export.created",
  "retention.purged",
  "retention.storage_purged",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}
