// Market Brief v4 — Supabase Data Access Layer (Pagination-Safe, Cached & Catalog-Merged)
import { ARCHIVE_START_DATE, DEFAULT_WATCHLIST, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";
import { normalizeWatchlistItem } from "./utils.js";

const PAGE_SIZE = 500;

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
    const defaults = DEFAULT_WATCHLIST.map(normalizeWatchlistItem);
    if (!this.client) return defaults;

    const { data, error } = await this.client
      .from("watchlist")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true });

    if (error || !Array.isArray(data) || !data.length) {
      return defaults;
    }

    const normalized = data.map(normalizeWatchlistItem);
    const seen = new Set(normalized.map((w) => w.yf_ticker.toUpperCase()));
    // DB 동기화 전이라도 신규 테마 관심종목을 시뮬레이터 및 관심목록에서 바로 활용할 수 있도록 병합
    defaults.forEach((d) => {
      if (!seen.has(d.yf_ticker.toUpperCase())) {
        normalized.push(d);
      }
    });
    return normalized;
  }

  async fetchMonthlyReports() {
    const map = {};
    if (!this.client) return map;
    const startMonth = ARCHIVE_START_DATE.slice(0, 7);
    const { data, error } = await this.client
      .from("monthly_reports")
      .select("*")
      .gte("month_key", startMonth);
    if (!error && Array.isArray(data)) {
      data.forEach((m) => {
        if (m.month_key && m.month_key >= startMonth) map[m.month_key] = m;
      });
    }
    return map;
  }

  async fetchArchiveIndex() {
    if (!this.client) throw new Error("Supabase client not initialized");
    const allRows = [];
    let from = 0;

    while (true) {
      const { data, error } = await this.client
        .from("daily_briefings")
        .select("briefing_date, macro_data")
        .gte("briefing_date", ARCHIVE_START_DATE)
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
