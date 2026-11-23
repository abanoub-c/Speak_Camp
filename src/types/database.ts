export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      camp_exercises: {
        Row: {
          camp_id: string;
          created_at: string;
          exercise_type: string;
          id: string;
          settings: Json;
          sort_order: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          camp_id: string;
          created_at?: string;
          exercise_type: string;
          id?: string;
          settings?: Json;
          sort_order?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          camp_id?: string;
          created_at?: string;
          exercise_type?: string;
          id?: string;
          settings?: Json;
          sort_order?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "camp_exercises_camp_id_fkey";
            columns: ["camp_id"];
            isOneToOne: false;
            referencedRelation: "camps";
            referencedColumns: ["id"];
          },
        ];
      };
      camp_goals: {
        Row: {
          achieved_at: string | null;
          camp_id: string;
          created_at: string;
          direction: string;
          id: string;
          metric_key: string;
          target: number | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          achieved_at?: string | null;
          camp_id: string;
          created_at?: string;
          direction: string;
          id?: string;
          metric_key: string;
          target?: number | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          achieved_at?: string | null;
          camp_id?: string;
          created_at?: string;
          direction?: string;
          id?: string;
          metric_key?: string;
          target?: number | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "camp_goals_camp_id_fkey";
            columns: ["camp_id"];
            isOneToOne: false;
            referencedRelation: "camps";
            referencedColumns: ["id"];
          },
        ];
      };
      camps: {
        Row: {
          color: string;
          completed_at: string | null;
          created_at: string;
          description: string;
          emoji: string;
          end_date: string;
          id: string;
          name: string;
          num_days: number;
          practice_weekdays: number[];
          reminder_time: string | null;
          start_date: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          color?: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string;
          emoji?: string;
          end_date: string;
          id?: string;
          name: string;
          num_days: number;
          practice_weekdays?: number[];
          reminder_time?: string | null;
          start_date: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          color?: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string;
          emoji?: string;
          end_date?: string;
          id?: string;
          name?: string;
          num_days?: number;
          practice_weekdays?: number[];
          reminder_time?: string | null;
          start_date?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          cefr_level: string;
          created_at: string;
          daily_goal_minutes: number;
          display_name: string;
          filler_words: string[];
          id: string;
          long_pause_ms: number;
          notification_prefs: Json;
          onboarded: boolean;
          reminder_time: string | null;
          streak_min_minutes: number;
          theme: string;
          timezone: string;
          updated_at: string;
        };
        Insert: {
          avatar_url?: string | null;
          cefr_level?: string;
          created_at?: string;
          daily_goal_minutes?: number;
          display_name?: string;
          filler_words?: string[];
          id: string;
          long_pause_ms?: number;
          notification_prefs?: Json;
          onboarded?: boolean;
          reminder_time?: string | null;
          streak_min_minutes?: number;
          theme?: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          cefr_level?: string;
          created_at?: string;
          daily_goal_minutes?: number;
          display_name?: string;
          filler_words?: string[];
          id?: string;
          long_pause_ms?: number;
          notification_prefs?: Json;
          onboarded?: boolean;
          reminder_time?: string | null;
          streak_min_minutes?: number;
          theme?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      quotes: {
        Row: {
          author: string;
          created_at: string;
          id: string;
          text: string;
        };
        Insert: {
          author?: string;
          created_at?: string;
          id?: string;
          text: string;
        };
        Update: {
          author?: string;
          created_at?: string;
          id?: string;
          text?: string;
        };
        Relationships: [];
      };
      user_stats: {
        Row: {
          camps_completed: number;
          created_at: string;
          current_streak: number;
          last_practice_date: string | null;
          level: number;
          lifetime_points: number;
          longest_streak: number;
          points_balance: number;
          streak_freezes: number;
          total_practice_days: number;
          total_practice_seconds: number;
          total_sessions: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          camps_completed?: number;
          created_at?: string;
          current_streak?: number;
          last_practice_date?: string | null;
          level?: number;
          lifetime_points?: number;
          longest_streak?: number;
          points_balance?: number;
          streak_freezes?: number;
          total_practice_days?: number;
          total_practice_seconds?: number;
          total_sessions?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          camps_completed?: number;
          created_at?: string;
          current_streak?: number;
          last_practice_date?: string | null;
          level?: number;
          lifetime_points?: number;
          longest_streak?: number;
          points_balance?: number;
          streak_freezes?: number;
          total_practice_days?: number;
          total_practice_seconds?: number;
          total_sessions?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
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
};
