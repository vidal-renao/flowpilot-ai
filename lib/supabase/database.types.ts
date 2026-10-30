// © 2026 VIDAL ECOSYSTEM
// Tipos del schema `flowpilot` (migraciones 20261029233221 → 0004 invitaciones y auditoría).
// Mantener alineado con supabase/migrations/. Agente responsable: `db`.

export type MemberRole = "owner" | "editor" | "reviewer";
export type Locale = "de" | "en" | "es";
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
    };
    Views: { [_ in never]: never };
    Functions: {
      create_workspace: { Args: { p_name: string; p_locale?: string }; Returns: string };
      is_member: { Args: { ws: string }; Returns: boolean };
      has_role: { Args: { ws: string; roles: MemberRole[] }; Returns: boolean };
      create_invitation: { Args: { p_workspace: string; p_email: string; p_role: MemberRole }; Returns: string };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      accept_invitation_by_id: { Args: { p_invitation: string }; Returns: string };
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
    Enums: { member_role: MemberRole };
    CompositeTypes: { [_ in never]: never };
  };
};
