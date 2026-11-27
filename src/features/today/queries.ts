import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Quote } from "@/types/domain";
import { FALLBACK_QUOTES } from "./lib/quotes";

const QUOTES_TTL_MS = 60 * 60 * 1000; // 1 hour
let cachedQuotes: { items: Quote[]; expiresAt: number } | null = null;

/**
 * Loads motivational quotes from Supabase (read-only authenticated catalog),
 * cached in server memory for 1 hour to save a DB round-trip on warm `/today` visits.
 */
export const getQuotes = cache(async (): Promise<Quote[]> => {
  if (!isSupabaseConfigured()) {
    return [...FALLBACK_QUOTES];
  }

  if (cachedQuotes && Date.now() < cachedQuotes.expiresAt) {
    return cachedQuotes.items;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .select("id, text, author")
    .order("created_at", { ascending: true });

  if (error || !data || data.length === 0) {
    return [...FALLBACK_QUOTES];
  }

  cachedQuotes = { items: data, expiresAt: Date.now() + QUOTES_TTL_MS };
  return data;
});
