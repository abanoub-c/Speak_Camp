import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Quote } from "@/types/domain";
import { FALLBACK_QUOTES } from "./lib/quotes";

/**
 * Loads motivational quotes from Supabase (read-only authenticated catalog),
 * falling back to built-in quotes if Supabase is unavailable or empty.
 */
export const getQuotes = cache(async (): Promise<Quote[]> => {
  if (!isSupabaseConfigured()) {
    return [...FALLBACK_QUOTES];
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .select("id, text, author")
    .order("created_at", { ascending: true });

  if (error || !data || data.length === 0) {
    return [...FALLBACK_QUOTES];
  }

  return data;
});
