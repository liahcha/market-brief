// Market Brief v3 — Supabase Data Access Layer (Pagination-Safe & Cached)
import { DEFAULT_WATCHLIST, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { normalizeWatchlistItem } from "./utils.js";

const PAGE_SIZE = 500; // PostgREST default max is 1000; paginate safely for 3+ years of daily rows

export class MarketApi {
  constructor() {
    this.client = null;
    this.briefingCache = new Map();
  }

  init() {
    if (!window.supabase) return false;
    this.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    return true;
  }

  clearCache() {
    this.briefingCache.clear();
  }

  async fetchWatchlist() {
    if (!this.client) return DEFAULT_WATCHLIST.map(normalizeWatchlistItem);
    const { data, error } = await this.client
      .from("watchlist")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true });

    if (error || !Array.isArray(data) || !data.length) {
      return DEFAULT_WATCHLIST.map(normalizeWatchlistItem);
    }
    return data.map(normalizeWatchlistItem);
  }

  async fetchMonthlyReports() {
    const map = {};
    if (!this.client) return map;
    const { data, error } = await this.client.from("monthly_reports").select("*");
    if (!error && Array.isArray(data)) {
      data.forEach((m) => {
        if (m.month_key) map[m.month_key] = m;
      });
    }
    return map;
  }

  /**
   * Paginate through all `daily_briefings` dates + macro_data so 2–3+ years (~750–1200 rows)
   * never get silently truncated at PostgREST's 1,000-row limit.
   */
  async fetchArchiveIndex() {
    if (!this.client) throw new Error("Supabase client not initialized");
    const allRows = [];
    let from = 0;

    while (true) {
      const { data, error } = await this.client
        .from("daily_briefings")
        .select("briefing_date, macro_data")
        .order("briefing_date", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || !data.length) break;
      allRows.push(...data);
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    const availableDates = allRows.map((r) => r.briefing_date);
    const allMacroByDate = {};
    allRows.forEach((r) => {
      allMacroByDate[r.briefing_date] = Array.isArray(r.macro_data) ? r.macro_data : [];
    });

    return { availableDates, allMacroByDate };
  }

  async fetchBriefingByDate(dateStr) {
    if (this.briefingCache.has(dateStr)) {
      return this.briefingCache.get(dateStr);
    }
    if (!this.client) throw new Error("Supabase client not initialized");

    const { data, error } = await this.client
      .from("daily_briefings")
      .select("*")
      .eq("briefing_date", dateStr)
      .single();

    if (error) throw error;
    this.briefingCache.set(dateStr, data);
    return data;
  }
}
