export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          avatar_url: string | null;
          cefr_level: string;
          timezone: string;
          daily_goal_minutes: number;
          reminder_time: string | null;
          theme: string;
          filler_words: string[];
          long_pause_ms: number;
          streak_min_minutes: number;
          notification_prefs: Json;
          onboarded: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string;
          avatar_url?: string | null;
          cefr_level?: string;
          timezone?: string;
          daily_goal_minutes?: number;
          reminder_time?: string | null;
          theme?: string;
          filler_words?: string[];
          long_pause_ms?: number;
          streak_min_minutes?: number;
          notification_prefs?: Json;
          onboarded?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          avatar_url?: string | null;
          cefr_level?: string;
          timezone?: string;
          daily_goal_minutes?: number;
          reminder_time?: string | null;
          theme?: string;
          filler_words?: string[];
          long_pause_ms?: number;
          streak_min_minutes?: number;
          notification_prefs?: Json;
          onboarded?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_stats: {
        Row: {
          user_id: string;
          points_balance: number;
          lifetime_points: number;
          level: number;
          current_streak: number;
          longest_streak: number;
          total_practice_days: number;
          last_practice_date: string | null;
          streak_freezes: number;
          total_practice_seconds: number;
          total_sessions: number;
          camps_completed: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          points_balance?: number;
          lifetime_points?: number;
          level?: number;
          current_streak?: number;
          longest_streak?: number;
          total_practice_days?: number;
          last_practice_date?: string | null;
          streak_freezes?: number;
          total_practice_seconds?: number;
          total_sessions?: number;
          camps_completed?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          points_balance?: number;
          lifetime_points?: number;
          level?: number;
          current_streak?: number;
          longest_streak?: number;
          total_practice_days?: number;
          last_practice_date?: string | null;
          streak_freezes?: number;
          total_practice_seconds?: number;
          total_sessions?: number;
          camps_completed?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_stats_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
