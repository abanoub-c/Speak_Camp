export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      ai_clips: {
        Row: {
          accent: string;
          audio_path: string;
          cefr_level: string;
          created_at: string;
          duration_seconds: number;
          id: string;
          script: string;
          speed: number;
          topic: string;
          updated_at: string;
          user_id: string;
          voice: string;
          word_timings: Json;
        };
        Insert: {
          accent?: string;
          audio_path: string;
          cefr_level?: string;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          script: string;
          speed?: number;
          topic: string;
          updated_at?: string;
          user_id: string;
          voice?: string;
          word_timings?: Json;
        };
        Update: {
          accent?: string;
          audio_path?: string;
          cefr_level?: string;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          script?: string;
          speed?: number;
          topic?: string;
          updated_at?: string;
          user_id?: string;
          voice?: string;
          word_timings?: Json;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          count: number;
          created_at: string;
          id: string;
          kind: string;
          local_date: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          count?: number;
          created_at?: string;
          id?: string;
          kind: string;
          local_date: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          count?: number;
          created_at?: string;
          id?: string;
          kind?: string;
          local_date?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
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
      categories: {
        Row: {
          color: string;
          created_at: string;
          exercise_type: string;
          icon: string;
          id: string;
          is_custom: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          color?: string;
          created_at?: string;
          exercise_type?: string;
          icon?: string;
          id?: string;
          is_custom?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          color?: string;
          created_at?: string;
          exercise_type?: string;
          icon?: string;
          id?: string;
          is_custom?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      metric_results: {
        Row: {
          camp_id: string | null;
          created_at: string;
          exercise_type: string;
          id: string;
          local_date: string;
          metric_key: string;
          recording_id: string | null;
          session_id: string;
          user_id: string;
          value: number;
        };
        Insert: {
          camp_id?: string | null;
          created_at?: string;
          exercise_type: string;
          id?: string;
          local_date: string;
          metric_key: string;
          recording_id?: string | null;
          session_id: string;
          user_id: string;
          value: number;
        };
        Update: {
          camp_id?: string | null;
          created_at?: string;
          exercise_type?: string;
          id?: string;
          local_date?: string;
          metric_key?: string;
          recording_id?: string | null;
          session_id?: string;
          user_id?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "metric_results_camp_id_fkey";
            columns: ["camp_id"];
            isOneToOne: false;
            referencedRelation: "camps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "metric_results_recording_id_fkey";
            columns: ["recording_id"];
            isOneToOne: false;
            referencedRelation: "recordings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "metric_results_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "practice_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      practice_sessions: {
        Row: {
          ai_clip_id: string | null;
          camp_id: string | null;
          category_id: string | null;
          comfort_score: number | null;
          created_at: string;
          difficulty: number | null;
          duration_seconds: number;
          ended_at: string | null;
          exercise_type: string;
          id: string;
          local_date: string;
          notes: string;
          pattern: number[] | null;
          points_awarded: number;
          retest_of_session_id: string | null;
          started_at: string;
          status: string;
          topic: string;
          updated_at: string;
          user_id: string;
          video_id: string | null;
        };
        Insert: {
          ai_clip_id?: string | null;
          camp_id?: string | null;
          category_id?: string | null;
          comfort_score?: number | null;
          created_at?: string;
          difficulty?: number | null;
          duration_seconds?: number;
          ended_at?: string | null;
          exercise_type: string;
          id?: string;
          local_date: string;
          notes?: string;
          pattern?: number[] | null;
          points_awarded?: number;
          retest_of_session_id?: string | null;
          started_at?: string;
          status?: string;
          topic?: string;
          updated_at?: string;
          user_id: string;
          video_id?: string | null;
        };
        Update: {
          ai_clip_id?: string | null;
          camp_id?: string | null;
          category_id?: string | null;
          comfort_score?: number | null;
          created_at?: string;
          difficulty?: number | null;
          duration_seconds?: number;
          ended_at?: string | null;
          exercise_type?: string;
          id?: string;
          local_date?: string;
          notes?: string;
          pattern?: number[] | null;
          points_awarded?: number;
          retest_of_session_id?: string | null;
          started_at?: string;
          status?: string;
          topic?: string;
          updated_at?: string;
          user_id?: string;
          video_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "practice_sessions_ai_clip_id_fkey";
            columns: ["ai_clip_id"];
            isOneToOne: false;
            referencedRelation: "ai_clips";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "practice_sessions_camp_id_fkey";
            columns: ["camp_id"];
            isOneToOne: false;
            referencedRelation: "camps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "practice_sessions_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "practice_sessions_retest_of_session_id_fkey";
            columns: ["retest_of_session_id"];
            isOneToOne: false;
            referencedRelation: "practice_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "practice_sessions_video_id_fkey";
            columns: ["video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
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
      recordings: {
        Row: {
          analysis: Json | null;
          audio_path: string;
          created_at: string;
          duration_seconds: number;
          error_message: string | null;
          id: string;
          mime_type: string;
          pauses: Json;
          round_index: number;
          session_id: string;
          status: string;
          target_seconds: number | null;
          transcript: string | null;
          updated_at: string;
          user_id: string;
          words: Json | null;
        };
        Insert: {
          analysis?: Json | null;
          audio_path: string;
          created_at?: string;
          duration_seconds?: number;
          error_message?: string | null;
          id?: string;
          mime_type: string;
          pauses?: Json;
          round_index?: number;
          session_id: string;
          status?: string;
          target_seconds?: number | null;
          transcript?: string | null;
          updated_at?: string;
          user_id: string;
          words?: Json | null;
        };
        Update: {
          analysis?: Json | null;
          audio_path?: string;
          created_at?: string;
          duration_seconds?: number;
          error_message?: string | null;
          id?: string;
          mime_type?: string;
          pauses?: Json;
          round_index?: number;
          session_id?: string;
          status?: string;
          target_seconds?: number | null;
          transcript?: string | null;
          updated_at?: string;
          user_id?: string;
          words?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "recordings_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "practice_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      topics: {
        Row: {
          category_id: string;
          cefr_level: string;
          created_at: string;
          id: string;
          prompt: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          category_id: string;
          cefr_level?: string;
          created_at?: string;
          id?: string;
          prompt: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          category_id?: string;
          cefr_level?: string;
          created_at?: string;
          id?: string;
          prompt?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "topics_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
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
      videos: {
        Row: {
          accent: string;
          category: string;
          cefr_level: string;
          channel: string;
          created_at: string;
          duration_seconds: number;
          id: string;
          thumbnail_url: string;
          title: string;
          transcript: Json;
          updated_at: string;
          user_id: string | null;
          youtube_id: string;
        };
        Insert: {
          accent?: string;
          category?: string;
          cefr_level?: string;
          channel?: string;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          thumbnail_url?: string;
          title: string;
          transcript?: Json;
          updated_at?: string;
          user_id?: string | null;
          youtube_id: string;
        };
        Update: {
          accent?: string;
          category?: string;
          cefr_level?: string;
          channel?: string;
          created_at?: string;
          duration_seconds?: number;
          id?: string;
          thumbnail_url?: string;
          title?: string;
          transcript?: Json;
          updated_at?: string;
          user_id?: string | null;
          youtube_id?: string;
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
