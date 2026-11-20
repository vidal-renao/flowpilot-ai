// © 2026 VIDAL ECOSYSTEM
// Tipos del schema `flowpilot` (migraciones 20261029233221 → 0004 invitaciones y auditoría).
// Mantener alineado con supabase/migrations/. Agente responsable: `db`.

export type MemberRole = "owner" | "editor" | "reviewer";
export type Locale = "de" | "en" | "es";
export type DocumentKind = "factura" | "presupuesto" | "pedido" | "desconocido";
export type DocumentStatus = "recibido" | "extrayendo" | "revision" | "aprobado" | "rechazado" | "fallido";
export type ExecutionStatus = "en_cola" | "en_curso" | "completado" | "fallido";
export type JobStatus = "pending" | "running" | "done" | "failed";
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  flowpilot: {
    Tables: {
      workspaces: {
        Row: {
          id: string;
          name: string;
          locale: Locale;
          plan: "free";
          data_region: "ch";
          retention_days: number;
          ai_external_consent_at: string | null;
          ai_external_consent_by: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: {
          name?: string;
          locale?: Locale;
          retention_days?: number;
          ai_external_consent_at?: string | null;
        };
        Relationships: [];
      };
      memberships: {
        Row: {
          workspace_id: string;
          user_id: string;
          role: MemberRole;
          created_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          role: MemberRole;
        };
        Update: {
          role?: MemberRole;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          id: string;
          workspace_id: string;
          email: string;
          role: Exclude<MemberRole, "owner">;
          token_hash: string;
          invited_by: string;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: number;
          workspace_id: string | null;
          actor_id: string | null;
          action: string;
          target_type: "workspace" | "membership" | "invitation" | null;
          target_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sources: {
        Row: {
          id: string;
          workspace_id: string;
          name: string;
          kind: "webhook";
          secret_ciphertext: string;
          secret_key_version: number;
          active: boolean;
          last_used_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { workspace_id: string; name: string; secret_ciphertext: string; secret_key_version?: number };
        Update: { name?: string; active?: boolean; secret_ciphertext?: string; secret_key_version?: number };
        Relationships: [];
      };
      documents: {
        Row: {
          id: string;
          workspace_id: string;
          source_id: string | null;
          uploaded_by: string | null;
          storage_path: string;
          original_name: string;
          size_bytes: number;
          sha256: string;
          kind: DocumentKind;
          status: DocumentStatus;
          extracted: Json | null;
          confidence: number | null;
          /** Spec 006: `no_text_layer` si el PDF se abrió pero no tenía capa de texto. */
          extraction_diagnostic: "no_text_layer" | null;
          validation: Json | null;
          reviewed: Json | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          review_version: number;
          exported_at: string | null;
          purged_at: string | null;
          storage_purged_at: string | null;
          category: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      document_embeddings: {
        Row: {
          document_id: string;
          workspace_id: string;
          content: string;
          /** `extensions.vector(384)`; PostgREST lo entrega en texto. La app no lo lee. */
          embedding: string;
          model: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      executions: {
        Row: {
          id: string;
          workspace_id: string;
          document_id: string;
          workflow: "documents";
          status: ExecutionStatus;
          attempt: number;
          last_error: string | null;
          started_at: string | null;
          finished_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      execution_steps: {
        Row: {
          id: number;
          execution_id: string;
          workspace_id: string;
          attempt: number;
          step: string;
          status: "ok" | "error";
          duration_ms: number | null;
          error_code: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      jobs: {
        Row: {
          id: number;
          execution_id: string;
          workspace_id: string;
          status: JobStatus;
          attempts: number;
          run_after: string;
          locked_at: string | null;
          locked_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_workspace: { Args: { p_name: string; p_locale?: string }; Returns: string };
      is_member: { Args: { ws: string }; Returns: boolean };
      has_role: { Args: { ws: string; roles: MemberRole[] }; Returns: boolean };
      create_invitation: { Args: { p_workspace: string; p_email: string; p_role: MemberRole }; Returns: string };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      accept_invitation_by_id: { Args: { p_invitation: string }; Returns: string };
      webhook_gate: { Args: { p_source: string; p_signature_hash: string; p_limit: number }; Returns: string };
      claim_jobs: {
        Args: { p_worker: string; p_limit: number; p_lock_seconds: number };
        Returns: { job_id: number; execution_id: string; attempt: number }[];
      };
      release_job: { Args: { p_job: number; p_attempt: number }; Returns: boolean };
      record_step: {
        Args: {
          p_execution: string;
          p_attempt: number;
          p_step: string;
          p_status: string;
          p_duration: number;
          p_error: string | null;
        };
        Returns: string;
      };
      finish_for_review: { Args: { p_execution: string; p_attempt: number; p_duration: number }; Returns: string };
      fail_attempt: { Args: { p_execution: string; p_attempt: number; p_step: string; p_error: string }; Returns: string };
      review_document: {
        Args: {
          p_actor: string;
          p_document: string;
          p_version: number;
          p_reviewed: Json | null;
          p_validation: Json;
          p_confirmed: string[];
          p_reason: string | null;
          p_approve: boolean;
        };
        Returns: string;
      };
      reject_document: { Args: { p_actor: string; p_document: string; p_version: number; p_reason: string }; Returns: string };
      retry_execution: { Args: { p_actor: string; p_execution: string }; Returns: string };
      mark_exported: { Args: { p_actor: string; p_workspace: string; p_documents: string[] }; Returns: number };
      save_embedding: {
        Args: { p_document: string; p_content: string; p_embedding: number[]; p_model: string };
        Returns: string;
      };
      set_category: { Args: { p_actor: string; p_document: string; p_category: string | null }; Returns: string };
      suggest_category: {
        Args: { p_actor: string; p_document: string; p_limit?: number };
        Returns: { category: string; score: number; source: "proveedor" | "similitud" }[];
      };
      validation_context: { Args: { p_execution: string }; Returns: { duplicate: boolean; iban_changed: boolean }[] };
      save_validation: { Args: { p_execution: string; p_attempt: number; p_validation: Json; p_duration: number }; Returns: string };
      save_extraction: {
        Args: {
          p_execution: string;
          p_attempt: number;
          p_kind: DocumentKind;
          p_extracted: Json;
          p_confidence: number;
          p_diagnostic: "no_text_layer" | null;
        };
        Returns: string;
      };
      record_ai_call: {
        Args: {
          p_execution: string;
          p_attempt: number;
          p_provider: "simulated" | "local" | "openai" | "anthropic";
          p_model: string;
          p_input_tokens: number;
          p_output_tokens: number;
          p_cost_usd: number;
          p_duration: number;
          p_status: "ok" | "invalid_output" | "provider_error" | "blocked_no_consent";
          p_error: string | null;
        };
        Returns: boolean;
      };
      ingest_document: {
        Args: {
          p_document: string;
          p_workspace: string;
          p_source: string | null;
          p_uploaded_by: string | null;
          p_original: string;
          p_size: number;
          p_sha256: string;
        };
        Returns: string;
      };
      purge_expired: {
        Args: { p_workspace: string | null; p_limit: number; p_dry_run: boolean };
        Returns: Json;
      };
      mark_storage_purged: { Args: { p_documents: string[] }; Returns: number };
      my_pending_invitations: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          workspace_id: string;
          workspace_name: string;
          role: MemberRole;
          expires_at: string;
        }[];
      };
    };
    Enums: {
      member_role: MemberRole;
      document_kind: DocumentKind;
      document_status: DocumentStatus;
      execution_status: ExecutionStatus;
      job_status: JobStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
