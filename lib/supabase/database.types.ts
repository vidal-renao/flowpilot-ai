// © 2026 VIDAL ECOSYSTEM
// Tipos del schema `flowpilot` (migraciones 20261029233221–20261029233316).
// Mantener alineado con supabase/migrations/. Agente responsable: `db`.

export type MemberRole = "owner" | "editor" | "reviewer";
export type Locale = "de" | "en" | "es";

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
    };
    Views: { [_ in never]: never };
    Functions: {
      create_workspace: { Args: { p_name: string; p_locale?: string }; Returns: string };
      is_member: { Args: { ws: string }; Returns: boolean };
      has_role: { Args: { ws: string; roles: MemberRole[] }; Returns: boolean };
    };
    Enums: { member_role: MemberRole };
    CompositeTypes: { [_ in never]: never };
  };
};
