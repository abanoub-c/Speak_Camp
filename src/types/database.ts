export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_clips: {
        Row: {
          accent: string
          audio_path: string
          cefr_level: string
          created_at: string
          duration_seconds: number
          id: string
          script: string
          speed: number
          topic: string
          updated_at: string
          user_id: string
          voice: string
          word_timings: Json
        }
        Insert: {
          accent?: string
          audio_path: string
          cefr_level?: string
          created_at?: string
          duration_seconds?: number
          id?: string
          script: string
          speed?: number
          topic: string
          updated_at?: string
          user_id: string
          voice?: string
          word_timings?: Json
        }
        Update: {
          accent?: string
          audio_path?: string
          cefr_level?: string
          created_at?: string
          duration_seconds?: number
          id?: string
          script?: string
          speed?: number
          topic?: string
          updated_at?: string
          user_id?: string
          voice?: string
          word_timings?: Json
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          count: number
          created_at: string
          id: string
          kind: string
          local_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          count?: number
          created_at?: string
          id?: string
          kind: string
          local_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          count?: number
          created_at?: string
          id?: string
          kind?: string
          local_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      camp_exercises: {
        Row: {
          camp_id: string
          created_at: string
          exercise_type: string
          id: string
          settings: Json
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          camp_id: string
          created_at?: string
          exercise_type: string
          id?: string
          settings?: Json
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          camp_id?: string
          created_at?: string
          exercise_type?: string
          id?: string
          settings?: Json
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "camp_exercises_camp_id_fkey"
            columns: ["camp_id"]
            isOneToOne: false
            referencedRelation: "camps"
            referencedColumns: ["id"]
          },
        ]
      }
      camp_goals: {
        Row: {
          achieved_at: string | null
          camp_id: string
          created_at: string
          direction: string
          id: string
          metric_key: string
          target: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          achieved_at?: string | null
          camp_id: string
          created_at?: string
          direction: string
          id?: string
          metric_key: string
          target?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          achieved_at?: string | null
          camp_id?: string
          created_at?: string
          direction?: string
          id?: string
          metric_key?: string
          target?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "camp_goals_camp_id_fkey"
            columns: ["camp_id"]
            isOneToOne: false
            referencedRelation: "camps"
            referencedColumns: ["id"]
          },
        ]
      }
      camps: {
        Row: {
          color: string
          completed_at: string | null
          created_at: string
          description: string
          emoji: string
          end_date: string
          id: string
          name: string
          num_days: number
          practice_weekdays: number[]
          reminder_time: string | null
          start_date: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          color?: string
          completed_at?: string | null
          created_at?: string
          description?: string
          emoji?: string
          end_date: string
          id?: string
          name: string
          num_days: number
          practice_weekdays?: number[]
          reminder_time?: string | null
          start_date: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string
          completed_at?: string | null
          created_at?: string
          description?: string
          emoji?: string
          end_date?: string
          id?: string
          name?: string
          num_days?: number
          practice_weekdays?: number[]
          reminder_time?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          color: string
          created_at: string
          exercise_type: string
          icon: string
          id: string
          is_custom: boolean
          name: string
          sort_order: number
          updated_at: string
          user_id: string | null
        }
        Insert: {
          color?: string
          created_at?: string
          exercise_type?: string
          icon?: string
          id?: string
          is_custom?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          exercise_type?: string
          icon?: string
          id?: string
          is_custom?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      drill_attempts: {
        Row: {
          audio_path: string | null
          created_at: string
          feedback: string
          id: string
          item_kind: string
          item_prompt: string
          mistake_id: string
          passed: boolean
          score: number | null
          target_answer: string
          transcript: string
          user_id: string
        }
        Insert: {
          audio_path?: string | null
          created_at?: string
          feedback?: string
          id?: string
          item_kind?: string
          item_prompt: string
          mistake_id: string
          passed?: boolean
          score?: number | null
          target_answer?: string
          transcript?: string
          user_id: string
        }
        Update: {
          audio_path?: string | null
          created_at?: string
          feedback?: string
          id?: string
          item_kind?: string
          item_prompt?: string
          mistake_id?: string
          passed?: boolean
          score?: number | null
          target_answer?: string
          transcript?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drill_attempts_mistake_id_fkey"
            columns: ["mistake_id"]
            isOneToOne: false
            referencedRelation: "mistakes"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_attempts: {
        Row: {
          audio_path: string | null
          created_at: string
          feedback: string
          id: string
          improved_sentence: string
          item_id: string
          item_prompt: string
          lesson_id: string
          passed: boolean
          review_id: string | null
          score: number | null
          step: string
          transcript: string
          user_id: string
        }
        Insert: {
          audio_path?: string | null
          created_at?: string
          feedback?: string
          id?: string
          improved_sentence?: string
          item_id: string
          item_prompt?: string
          lesson_id: string
          passed?: boolean
          review_id?: string | null
          score?: number | null
          step: string
          transcript?: string
          user_id: string
        }
        Update: {
          audio_path?: string | null
          created_at?: string
          feedback?: string
          id?: string
          improved_sentence?: string
          item_id?: string
          item_prompt?: string
          lesson_id?: string
          passed?: boolean
          review_id?: string | null
          score?: number | null
          step?: string
          transcript?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_attempts_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_attempts_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "lesson_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_focus_checks: {
        Row: {
          correct_uses: number
          created_at: string
          errors: number
          examples: Json
          id: string
          lesson_id: string
          local_date: string
          recording_id: string
          session_id: string
          target_key: string
          user_id: string
        }
        Insert: {
          correct_uses?: number
          created_at?: string
          errors?: number
          examples?: Json
          id?: string
          lesson_id: string
          local_date: string
          recording_id: string
          session_id: string
          target_key: string
          user_id: string
        }
        Update: {
          correct_uses?: number
          created_at?: string
          errors?: number
          examples?: Json
          id?: string
          lesson_id?: string
          local_date?: string
          recording_id?: string
          session_id?: string
          target_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_focus_checks_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_focus_checks_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_focus_checks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_reviews: {
        Row: {
          after_recording_id: string | null
          before_recording_id: string | null
          created_at: string
          due_date: string
          good_use_dates: string[]
          id: string
          kind: string
          lapses: number
          last_reviewed_at: string | null
          learned_at: string | null
          lesson_id: string
          mistake_id: string | null
          relapse_count: number
          status: string
          step: number
          target_key: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          after_recording_id?: string | null
          before_recording_id?: string | null
          created_at?: string
          due_date: string
          good_use_dates?: string[]
          id?: string
          kind: string
          lapses?: number
          last_reviewed_at?: string | null
          learned_at?: string | null
          lesson_id: string
          mistake_id?: string | null
          relapse_count?: number
          status?: string
          step?: number
          target_key: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          after_recording_id?: string | null
          before_recording_id?: string | null
          created_at?: string
          due_date?: string
          good_use_dates?: string[]
          id?: string
          kind?: string
          lapses?: number
          last_reviewed_at?: string | null
          learned_at?: string | null
          lesson_id?: string
          mistake_id?: string | null
          relapse_count?: number
          status?: string
          step?: number
          target_key?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_reviews_after_recording_id_fkey"
            columns: ["after_recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_reviews_before_recording_id_fkey"
            columns: ["before_recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_reviews_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: true
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_reviews_mistake_id_fkey"
            columns: ["mistake_id"]
            isOneToOne: false
            referencedRelation: "mistakes"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          carried_from_date: string | null
          completed_at: string | null
          content: Json
          created_at: string
          duration_seconds: number
          growth_key: string | null
          id: string
          kind: string
          local_date: string
          mistake_id: string | null
          provider: string
          score: number | null
          source: string
          started_at: string | null
          status: string
          target_key: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          carried_from_date?: string | null
          completed_at?: string | null
          content?: Json
          created_at?: string
          duration_seconds?: number
          growth_key?: string | null
          id?: string
          kind: string
          local_date: string
          mistake_id?: string | null
          provider?: string
          score?: number | null
          source: string
          started_at?: string | null
          status?: string
          target_key: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          carried_from_date?: string | null
          completed_at?: string | null
          content?: Json
          created_at?: string
          duration_seconds?: number
          growth_key?: string | null
          id?: string
          kind?: string
          local_date?: string
          mistake_id?: string | null
          provider?: string
          score?: number | null
          source?: string
          started_at?: string | null
          status?: string
          target_key?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_mistake_id_fkey"
            columns: ["mistake_id"]
            isOneToOne: false
            referencedRelation: "mistakes"
            referencedColumns: ["id"]
          },
        ]
      }
      level_test_items: {
        Row: {
          analysis: Json | null
          audio_path: string | null
          created_at: string
          duration_seconds: number
          error_message: string | null
          id: string
          item_index: number
          item_score: number | null
          metrics: Json | null
          mime_type: string | null
          part_key: string
          part_order: number
          pauses: Json
          prompt_payload: Json
          status: string
          target_cefr: string
          test_id: string
          transcript: string | null
          updated_at: string
          user_id: string
          words: Json | null
        }
        Insert: {
          analysis?: Json | null
          audio_path?: string | null
          created_at?: string
          duration_seconds?: number
          error_message?: string | null
          id?: string
          item_index?: number
          item_score?: number | null
          metrics?: Json | null
          mime_type?: string | null
          part_key: string
          part_order: number
          pauses?: Json
          prompt_payload?: Json
          status?: string
          target_cefr: string
          test_id: string
          transcript?: string | null
          updated_at?: string
          user_id: string
          words?: Json | null
        }
        Update: {
          analysis?: Json | null
          audio_path?: string | null
          created_at?: string
          duration_seconds?: number
          error_message?: string | null
          id?: string
          item_index?: number
          item_score?: number | null
          metrics?: Json | null
          mime_type?: string | null
          part_key?: string
          part_order?: number
          pauses?: Json
          prompt_payload?: Json
          status?: string
          target_cefr?: string
          test_id?: string
          transcript?: string | null
          updated_at?: string
          user_id?: string
          words?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "level_test_items_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "level_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      level_tests: {
        Row: {
          applied_to_profile: boolean
          band_progress_pct: number | null
          cefr_level: string | null
          cefr_sub_level: string | null
          coach_summary: Json | null
          completed_at: string | null
          created_at: string
          current_part_index: number
          duration_seconds: number
          equivalents: Json | null
          form_id: string
          id: string
          local_date: string
          metric_benchmarks: Json | null
          mode: string
          next_cefr_level: string | null
          overall_score: number | null
          points_awarded: number
          points_to_next_level: number | null
          skill_scores: Json | null
          started_at: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          applied_to_profile?: boolean
          band_progress_pct?: number | null
          cefr_level?: string | null
          cefr_sub_level?: string | null
          coach_summary?: Json | null
          completed_at?: string | null
          created_at?: string
          current_part_index?: number
          duration_seconds?: number
          equivalents?: Json | null
          form_id: string
          id?: string
          local_date: string
          metric_benchmarks?: Json | null
          mode?: string
          next_cefr_level?: string | null
          overall_score?: number | null
          points_awarded?: number
          points_to_next_level?: number | null
          skill_scores?: Json | null
          started_at?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          applied_to_profile?: boolean
          band_progress_pct?: number | null
          cefr_level?: string | null
          cefr_sub_level?: string | null
          coach_summary?: Json | null
          completed_at?: string | null
          created_at?: string
          current_part_index?: number
          duration_seconds?: number
          equivalents?: Json | null
          form_id?: string
          id?: string
          local_date?: string
          metric_benchmarks?: Json | null
          mode?: string
          next_cefr_level?: string | null
          overall_score?: number | null
          points_awarded?: number
          points_to_next_level?: number | null
          skill_scores?: Json | null
          started_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      metric_results: {
        Row: {
          camp_id: string | null
          created_at: string
          exercise_type: string
          id: string
          local_date: string
          metric_key: string
          recording_id: string | null
          session_id: string
          user_id: string
          value: number
        }
        Insert: {
          camp_id?: string | null
          created_at?: string
          exercise_type: string
          id?: string
          local_date: string
          metric_key: string
          recording_id?: string | null
          session_id: string
          user_id: string
          value: number
        }
        Update: {
          camp_id?: string | null
          created_at?: string
          exercise_type?: string
          id?: string
          local_date?: string
          metric_key?: string
          recording_id?: string | null
          session_id?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "metric_results_camp_id_fkey"
            columns: ["camp_id"]
            isOneToOne: false
            referencedRelation: "camps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_results_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_results_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      mistake_occurrences: {
        Row: {
          context: string
          correction: string
          created_at: string
          id: string
          mistake_id: string
          original: string
          recording_id: string | null
          session_id: string | null
          user_id: string
        }
        Insert: {
          context?: string
          correction?: string
          created_at?: string
          id?: string
          mistake_id: string
          original?: string
          recording_id?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          context?: string
          correction?: string
          created_at?: string
          id?: string
          mistake_id?: string
          original?: string
          recording_id?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mistake_occurrences_mistake_id_fkey"
            columns: ["mistake_id"]
            isOneToOne: false
            referencedRelation: "mistakes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mistake_occurrences_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mistake_occurrences_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      mistakes: {
        Row: {
          archived_at: string | null
          clean_sessions_since_practice: number
          consecutive_drill_passes: number
          created_at: string
          drill_pack: Json | null
          examples: Json
          explanation: string
          id: string
          impact: number
          key: string
          last_practiced_at: string | null
          last_seen_at: string
          mastered_at: string | null
          occurrences: number
          pinned_next: boolean
          status: string
          title: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          clean_sessions_since_practice?: number
          consecutive_drill_passes?: number
          created_at?: string
          drill_pack?: Json | null
          examples?: Json
          explanation?: string
          id?: string
          impact?: number
          key: string
          last_practiced_at?: string | null
          last_seen_at?: string
          mastered_at?: string | null
          occurrences?: number
          pinned_next?: boolean
          status?: string
          title: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          clean_sessions_since_practice?: number
          consecutive_drill_passes?: number
          created_at?: string
          drill_pack?: Json | null
          examples?: Json
          explanation?: string
          id?: string
          impact?: number
          key?: string
          last_practiced_at?: string | null
          last_seen_at?: string
          mastered_at?: string | null
          occurrences?: number
          pinned_next?: boolean
          status?: string
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          dedupe_key: string | null
          id: string
          link: string
          metadata: Json
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          dedupe_key?: string | null
          id?: string
          link?: string
          metadata?: Json
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe_key?: string | null
          id?: string
          link?: string
          metadata?: Json
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      points_ledger: {
        Row: {
          amount: number
          created_at: string
          id: string
          idempotency_key: string | null
          metadata: Json
          reason: string
          ref_id: string | null
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          reason: string
          ref_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          reason?: string
          ref_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      practice_sessions: {
        Row: {
          ai_clip_id: string | null
          camp_id: string | null
          category_id: string | null
          comfort_score: number | null
          created_at: string
          difficulty: number | null
          duration_seconds: number
          ended_at: string | null
          exercise_type: string
          id: string
          local_date: string
          notes: string
          pattern: number[] | null
          points_awarded: number
          retest_of_session_id: string | null
          started_at: string
          status: string
          topic: string
          updated_at: string
          user_id: string
          video_id: string | null
        }
        Insert: {
          ai_clip_id?: string | null
          camp_id?: string | null
          category_id?: string | null
          comfort_score?: number | null
          created_at?: string
          difficulty?: number | null
          duration_seconds?: number
          ended_at?: string | null
          exercise_type: string
          id?: string
          local_date: string
          notes?: string
          pattern?: number[] | null
          points_awarded?: number
          retest_of_session_id?: string | null
          started_at?: string
          status?: string
          topic?: string
          updated_at?: string
          user_id: string
          video_id?: string | null
        }
        Update: {
          ai_clip_id?: string | null
          camp_id?: string | null
          category_id?: string | null
          comfort_score?: number | null
          created_at?: string
          difficulty?: number | null
          duration_seconds?: number
          ended_at?: string | null
          exercise_type?: string
          id?: string
          local_date?: string
          notes?: string
          pattern?: number[] | null
          points_awarded?: number
          retest_of_session_id?: string | null
          started_at?: string
          status?: string
          topic?: string
          updated_at?: string
          user_id?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "practice_sessions_ai_clip_id_fkey"
            columns: ["ai_clip_id"]
            isOneToOne: false
            referencedRelation: "ai_clips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_camp_id_fkey"
            columns: ["camp_id"]
            isOneToOne: false
            referencedRelation: "camps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_retest_of_session_id_fkey"
            columns: ["retest_of_session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          cefr_level: string
          created_at: string
          daily_goal_minutes: number
          display_name: string
          filler_words: string[]
          id: string
          long_pause_ms: number
          notification_prefs: Json
          onboarded: boolean
          reminder_time: string | null
          streak_min_minutes: number
          theme: string
          timezone: string
          updated_at: string
          verified_cefr_at: string | null
          verified_cefr_level: string | null
          verified_cefr_score: number | null
        }
        Insert: {
          avatar_url?: string | null
          cefr_level?: string
          created_at?: string
          daily_goal_minutes?: number
          display_name?: string
          filler_words?: string[]
          id: string
          long_pause_ms?: number
          notification_prefs?: Json
          onboarded?: boolean
          reminder_time?: string | null
          streak_min_minutes?: number
          theme?: string
          timezone?: string
          updated_at?: string
          verified_cefr_at?: string | null
          verified_cefr_level?: string | null
          verified_cefr_score?: number | null
        }
        Update: {
          avatar_url?: string | null
          cefr_level?: string
          created_at?: string
          daily_goal_minutes?: number
          display_name?: string
          filler_words?: string[]
          id?: string
          long_pause_ms?: number
          notification_prefs?: Json
          onboarded?: boolean
          reminder_time?: string | null
          streak_min_minutes?: number
          theme?: string
          timezone?: string
          updated_at?: string
          verified_cefr_at?: string | null
          verified_cefr_level?: string | null
          verified_cefr_score?: number | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          updated_at: string
          user_agent: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          updated_at?: string
          user_agent?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          updated_at?: string
          user_agent?: string
          user_id?: string
        }
        Relationships: []
      }
      quotes: {
        Row: {
          author: string
          created_at: string
          id: string
          text: string
        }
        Insert: {
          author?: string
          created_at?: string
          id?: string
          text: string
        }
        Update: {
          author?: string
          created_at?: string
          id?: string
          text?: string
        }
        Relationships: []
      }
      recordings: {
        Row: {
          analysis: Json | null
          audio_path: string
          created_at: string
          duration_seconds: number
          error_message: string | null
          id: string
          mime_type: string
          pauses: Json
          round_index: number
          session_id: string
          status: string
          target_seconds: number | null
          transcript: string | null
          updated_at: string
          user_id: string
          words: Json | null
        }
        Insert: {
          analysis?: Json | null
          audio_path: string
          created_at?: string
          duration_seconds?: number
          error_message?: string | null
          id?: string
          mime_type: string
          pauses?: Json
          round_index?: number
          session_id: string
          status?: string
          target_seconds?: number | null
          transcript?: string | null
          updated_at?: string
          user_id: string
          words?: Json | null
        }
        Update: {
          analysis?: Json | null
          audio_path?: string
          created_at?: string
          duration_seconds?: number
          error_message?: string | null
          id?: string
          mime_type?: string
          pauses?: Json
          round_index?: number
          session_id?: string
          status?: string
          target_seconds?: number | null
          transcript?: string | null
          updated_at?: string
          user_id?: string
          words?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "recordings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_items: {
        Row: {
          active: boolean
          created_at: string
          description: string
          id: string
          kind: string
          name: string
          payload: Json
          price: number
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          kind: string
          name: string
          payload?: Json
          price?: number
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          kind?: string
          name?: string
          payload?: Json
          price?: number
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      topics: {
        Row: {
          category_id: string
          cefr_level: string
          created_at: string
          id: string
          prompt: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          category_id: string
          cefr_level?: string
          created_at?: string
          id?: string
          prompt: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          category_id?: string
          cefr_level?: string
          created_at?: string
          id?: string
          prompt?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topics_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      user_inventory: {
        Row: {
          created_at: string
          equipped: boolean
          expires_at: string | null
          id: string
          item_id: string
          quantity: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          equipped?: boolean
          expires_at?: string | null
          id?: string
          item_id: string
          quantity?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          equipped?: boolean
          expires_at?: string | null
          id?: string
          item_id?: string
          quantity?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_inventory_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "shop_items"
            referencedColumns: ["id"]
          },
        ]
      }
      user_stats: {
        Row: {
          camps_completed: number
          created_at: string
          current_streak: number
          last_practice_date: string | null
          level: number
          lifetime_points: number
          longest_streak: number
          points_balance: number
          streak_freezes: number
          total_practice_days: number
          total_practice_seconds: number
          total_sessions: number
          updated_at: string
          user_id: string
        }
        Insert: {
          camps_completed?: number
          created_at?: string
          current_streak?: number
          last_practice_date?: string | null
          level?: number
          lifetime_points?: number
          longest_streak?: number
          points_balance?: number
          streak_freezes?: number
          total_practice_days?: number
          total_practice_seconds?: number
          total_sessions?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          camps_completed?: number
          created_at?: string
          current_streak?: number
          last_practice_date?: string | null
          level?: number
          lifetime_points?: number
          longest_streak?: number
          points_balance?: number
          streak_freezes?: number
          total_practice_days?: number
          total_practice_seconds?: number
          total_sessions?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      videos: {
        Row: {
          accent: string
          category: string
          cefr_level: string
          channel: string
          created_at: string
          duration_seconds: number
          id: string
          thumbnail_url: string
          title: string
          transcript: Json
          updated_at: string
          user_id: string | null
          youtube_id: string
        }
        Insert: {
          accent?: string
          category?: string
          cefr_level?: string
          channel?: string
          created_at?: string
          duration_seconds?: number
          id?: string
          thumbnail_url?: string
          title: string
          transcript?: Json
          updated_at?: string
          user_id?: string | null
          youtube_id: string
        }
        Update: {
          accent?: string
          category?: string
          cefr_level?: string
          channel?: string
          created_at?: string
          duration_seconds?: number
          id?: string
          thumbnail_url?: string
          title?: string
          transcript?: Json
          updated_at?: string
          user_id?: string | null
          youtube_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      award_points: {
        Args: {
          p_amount: number
          p_apply_double_points?: boolean
          p_idempotency_key?: string
          p_reason: string
          p_ref_id?: string
          p_user_id: string
        }
        Returns: {
          awarded_amount: number
          double_points_applied: boolean
          duplicate_skipped: boolean
          leveled_up: boolean
          new_balance: number
          new_level: number
          new_lifetime_points: number
          previous_level: number
        }[]
      }
      calculate_level_from_points: {
        Args: { p_lifetime_points: number }
        Returns: number
      }
      consume_inventory_credit: {
        Args: { p_amount?: number; p_item_slug: string; p_user_id: string }
        Returns: {
          consumed: boolean
          remaining_quantity: number
        }[]
      }
      purchase_shop_item: {
        Args: { p_item_slug: string; p_user_id: string }
        Returns: {
          expires_at: string
          item_id: string
          kind: string
          new_balance: number
          new_quantity: number
          price_paid: number
          slug: string
        }[]
      }
      refresh_streak: {
        Args: { p_local_date: string; p_user_id: string }
        Returns: {
          current_streak: number
          freezes_consumed: number
          last_practice_date: string
          longest_streak: number
          milestone_reached: number
          qualified_today: boolean
          streak_freezes: number
          streak_incremented: boolean
          today_minutes: number
          total_practice_days: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
