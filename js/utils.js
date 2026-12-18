// Market Brief v4 — Pure Utility, Normalization & SVG Helpers
import { HOLDING_TICKER_SET, SECTOR_OVERRIDES } from "./config.js";

export function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeUrl(url) {
  if (typeof url !== "string") return "#";
  const t = url.trim();
  return t.startsWith("https://") || t.startsWith("http://") ? t : "#";
}

export function weekdayLabel(dateStr) {
  if (!dateStr) return "-";
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? dateStr : `${dateStr} (${days[d.getDay()]})`;
}

export function fmtNum(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

export function fmtKrw(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return `${Math.round(Number(n)).toLocaleString("ko-KR")}원`;
}

export function fmtPrice(price, currency = "USD") {
  if (price === null || price === undefined || Number.isNaN(Number(price))) return "-";
  if (currency === "KRW") return `${Math.round(Number(price)).toLocaleString("ko-KR")}원`;
  return `$${fmtNum(price, 2)}`;
}

export function fmtPct(pct, digits = 2) {
  if (pct === null || pct === undefined || Number.isNaN(Number(pct))) return "-";
  const n = Number(pct);
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

export function deltaCls(pct, invert = false) {
  const n = Number(pct);
  if (pct === null || pct === undefined || Number.isNaN(n) || n === 0) return "text-flat";
  const isPositive = invert ? n < 0 : n > 0;
  return isPositive ? "text-up" : "text-down";
}

export function tileColorClass(pct) {
  const p = Number(pct);
  if (pct === null || pct === undefined || Number.isNaN(p) || Math.abs(p) < 0.05) return "tile-flat";
  if (p >= 2.5) return "tile-up-3";
  if (p >= 0.8) return "tile-up-2";
  if (p > 0) return "tile-up-1";
  if (p <= -2.5) return "tile-dn-3";
  if (p <= -0.8) return "tile-dn-2";
  return "tile-dn-1";
}

export function normMacroKey(item) {
  if (!item) return "";
  if (item.key) return item.key;
  const sym = String(item.symbol || "").toUpperCase();
  const name = String(item.name || "").toUpperCase();
  if (sym === "^GSPC" || name.includes("S&P")) return "sp500";
  if (sym === "^IXIC" || name.includes("NASDAQ") || name.includes("나스닥")) return "nasdaq";
  if (sym === "^DJI" || name.includes("DOW") || name.includes("다우")) return "dow";
  if (sym === "^SOX" || name.includes("SOX") || name.includes("반도체")) return "sox";
  if (sym === "^KS11" || name.includes("KOSPI") || name.includes("코스피")) return "kospi";
  if (sym === "^KQ11" || name.includes("KOSDAQ") || name.includes("코스닥")) return "kosdaq";
  if (sym === "KRW=X" || name.includes("USD/KRW") || name.includes("환율")) return "usdkrw";
  if (sym === "DX-Y.NYB" || name.includes("DXY") || name.includes("달러")) return "dxy";
  if (sym === "^TNX" || name.includes("10Y") || name.includes("10년")) return "us10y";
  if (sym === "^IRX" || name.includes("3M") || name.includes("3개월")) return "us3m";
  if (sym === "CL=F" || name.includes("WTI") || name.includes("유가")) return "wti";
  if (sym === "GC=F" || name.includes("GOLD") || name.includes("금 선물")) return "gold";
  if (sym === "BTC-USD" || name.includes("BTC") || name.includes("비트코인")) return "btc";
  if (sym === "^VIX" || name.includes("VIX") || name.includes("변동성")) return "vix";
  return name;
}

export function inferMacroCategory(item) {
  if (item.category) return item.category;
  const k = normMacroKey(item);
  if (["sp500", "nasdaq", "dow", "sox"].includes(k)) return "미국 증시";
  if (["kospi", "kosdaq"].includes(k)) return "한국 증시";
  if (["usdkrw", "dxy", "us10y", "us3m"].includes(k)) return "환율·금리";
  return "원자재·리스크";
}

export function normalizeWatchlistItem(row) {
  const tv = String(row.tv_symbol || "");
  const ticker = String(row.yf_ticker || row.ticker || "").trim();
  const market = row.market || (tv.startsWith("KRX:") || ticker.endsWith(".KS") || ticker.endsWith(".KQ") ? "KR" : "US");
  const currency = row.currency || (market === "KR" ? "KRW" : "USD");
  const rawType = String(row.asset_type || "STOCK").trim().toUpperCase();
  const isEtf = rawType === "ETF";
  const assetType = isEtf ? "ETF" : "STOCK";
  const assetLabel =
    row.asset_label ||
    (isEtf ? (market === "KR" ? "국내 ETF" : "미국 ETF") : market === "KR" ? "국내주식" : "미국주식");
  const rawSector = (row.sector || "기타").trim() || "기타";
  const sector = rawSector === "기타" && SECTOR_OVERRIDES[ticker.toUpperCase()] ? SECTOR_OVERRIDES[ticker.toUpperCase()] : rawSector;
  const isHolding = row.is_holding !== undefined && row.is_holding !== null
    ? Boolean(row.is_holding)
    : HOLDING_TICKER_SET.has(ticker.toUpperCase());

  return {
    tv_symbol: tv,
    yf_ticker: ticker,
    ticker,
    name: row.name || ticker,
    market,
    currency,
    asset_type: assetType,
    asset_label: assetLabel,
    sector,
    is_holding: isHolding
  };
}

export function normalizeImportance(val) {
  const raw = String(val || "").trim();
  const up = raw.toUpperCase();
  if (up === "HIGH" || raw === "매우 높음" || raw === "높음") return "HIGH";
  if (up === "MEDIUM" || raw === "보통") return "MEDIUM";
  if (up === "LOW" || raw === "낮음") return "LOW";
  return "MEDIUM";
}

/**
 * Resolve heatmap data with full backward compatibility:
 * - v3 payload: sp500_sectors (11 SPDR ETFs) + watchlist_groups (US+KR)
 * - legacy v1/v2 HTML snapshot: finviz_html
 * - broken legacy rows (sectors[*].tiles == []): auto-reconstruct from watchlist_comments + watchlist metadata!
 */
export function resolveHeatmapData(briefing, watchlist = []) {
  const hm = (briefing && typeof briefing.heatmap_data === "object" && briefing.heatmap_data) || {};
  const sp500Sectors = Array.isArray(hm.sp500_sectors) ? hm.sp500_sectors : [];
  const legacyHtml = typeof hm.finviz_html === "string" && hm.finviz_html.trim() ? hm.finviz_html : "";

  let watchlistGroups = Array.isArray(hm.watchlist_groups) ? hm.watchlist_groups : [];

  // Check if legacy `sectors` actually contains non-empty tiles
  if (!watchlistGroups.length && Array.isArray(hm.sectors)) {
    const nonEmpty = hm.sectors
      .filter((s) => Array.isArray(s.tiles) && s.tiles.length > 0)
      .map((s) => {
        const vals = s.tiles.map((t) => Number(t.change_pct || 0)).filter((n) => !Number.isNaN(n));
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        return { sector: s.title || "기타", avg_change: Number(avg.toFixed(2)), tiles: s.tiles };
      });
    if (nonEmpty.length) watchlistGroups = nonEmpty;
  }

  // Auto-reconstruct watchlist sector tiles from watchlist_comments for older rows whose tiles were []
  let reconstructed = false;
  if (!watchlistGroups.length && Array.isArray(briefing?.watchlist_comments) && briefing.watchlist_comments.length > 0) {
    const wlMap = new Map();
    watchlist.forEach((w) => {
      const tk = String(w.yf_ticker || w.ticker || "").toUpperCase();
      wlMap.set(tk, w);
      wlMap.set(tk.split(".")[0], w);
      if (w.name) wlMap.set(w.name, w);
    });

    const grouped = new Map();
    briefing.watchlist_comments.forEach((c) => {
      if (c.change_pct === null || c.change_pct === undefined || Number.isNaN(Number(c.change_pct))) return;
      const cTk = String(c.ticker || "").toUpperCase();
      const meta = wlMap.get(cTk) || wlMap.get(cTk.split(".")[0]) || wlMap.get(c.name) || {};
      const ticker = meta.yf_ticker || c.ticker || c.name;
      const market = meta.market || (String(ticker).endsWith(".KS") || String(ticker).endsWith(".KQ") || /^\d{6}$/.test(String(ticker)) ? "KR" : "US");
      const rawSec = c.sector || meta.sector || "기타";
      const sector = rawSec === "기타" && SECTOR_OVERRIDES[String(ticker).toUpperCase()] ? SECTOR_OVERRIDES[String(ticker).toUpperCase()] : rawSec;
      const isHolding = c.is_holding !== undefined ? Boolean(c.is_holding) : meta.is_holding ?? HOLDING_TICKER_SET.has(String(ticker).toUpperCase());
      if (!grouped.has(sector)) grouped.set(sector, []);
      grouped.get(sector).push({
        ticker,
        name: c.name || meta.name || ticker,
        market,
        currency: market === "KR" ? "KRW" : "USD",
        price: c.price ?? null,
        change_pct: Number(c.change_pct),
        is_holding: isHolding
      });
    });

    watchlistGroups = Array.from(grouped.entries())
      .map(([sector, tiles]) => {
        tiles.sort((a, b) => (b.change_pct || 0) - (a.change_pct || 0));
        const avg = tiles.reduce((acc, t) => acc + (t.change_pct || 0), 0) / tiles.length;
        return { sector, avg_change: Number(avg.toFixed(2)), tiles };
      })
      .sort((a, b) => b.tiles.length - a.tiles.length);
    reconstructed = watchlistGroups.length > 0;
  }

  return {
    sp500Sectors,
    watchlistGroups,
    legacyHtml,
    reconstructed,
    summaryBar: hm.summary_bar || ""
  };
}

/**
 * Build a fallback market temperature score for historical briefings that lack backend `ai_summary.regime`.
 */
export function resolveMarketRegime(briefing) {
  const existing = briefing?.ai_summary?.regime;
  if (existing && typeof existing.score === "number") {
    return { ...existing, isApprox: false };
  }

  const macro = Array.isArray(briefing?.macro_data) ? briefing.macro_data : [];
  if (!macro.length) return null;

  const byKey = {};
  macro.forEach((m) => { byKey[normMacroKey(m)] = m; });
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const comps = [];

  if (byKey.sp500 && byKey.sp500.change_pct !== undefined) {
    const c = Number(byKey.sp500.change_pct);
    comps.push({ key: "sp500", label: "S&P 500 당일", score: clamp(50 + c * 14), value: fmtPct(c), note: "당일 미국 대형주 모멘텀" });
  }
  if (byKey.kospi && byKey.kospi.change_pct !== undefined) {
    const c = Number(byKey.kospi.change_pct);
    comps.push({ key: "kospi", label: "코스피 당일", score: clamp(50 + c * 14), value: fmtPct(c), note: "당일 국내 증시 모멘텀" });
  }
  if (byKey.vix && byKey.vix.price) {
    const v = Number(byKey.vix.price);
    comps.push({ key: "vix", label: "변동성 (VIX)", score: clamp(100 - (v - 10) * 3.5), value: `VIX ${v.toFixed(1)}`, note: "20 이하 안정 · 30 이상 경계" });
  }
  if (byKey.us10y && byKey.us10y.price) {
    const y = Number(byKey.us10y.price);
    comps.push({ key: "us10y", label: "미 국채 10년물", score: clamp(80 - (y - 3.5) * 20), value: `${y.toFixed(2)}%`, note: "고금리일수록 밸류에이션 부담 확대" });
  }

  if (!comps.length) return null;
  const score = Math.round(comps.reduce((a, c) => a + c.score, 0) / comps.length);
  const [label, tone] =
    score >= 70 ? ["강세 (Risk-On)", "pos"] :
    score >= 55 ? ["우호적", "pos"] :
    score >= 45 ? ["중립", "neutral"] :
    score >= 30 ? ["경계", "neg"] :
    ["위험회피 (Risk-Off)", "neg"];

  return { score, label, tone, components: comps, isApprox: true };
}

export function sparklineSvg(values, { width = 92, height = 28, positive = true, strokeWidth = 1.75 } = {}) {
  const nums = (Array.isArray(values) ? values : []).map(Number).filter((n) => Number.isFinite(n));
  if (nums.length < 2) return "";
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const pad = 2;
  const step = (width - pad * 2) / (nums.length - 1);
  const pts = nums.map((v, i) => {
    const x = pad + i * step;
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const stroke = positive ? "var(--up-color)" : "var(--down-color)";
  const lastPt = pts[pts.length - 1].split(",");
  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="overflow-visible shrink-0" aria-hidden="true">
      <polyline fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}" />
      <circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="2.2" fill="${stroke}" />
    </svg>
  `;
}

export function externalStockLinks(item) {
  const ticker = String(item.yf_ticker || item.ticker || "");
  const isKr = item.market === "KR" || ticker.endsWith(".KS") || ticker.endsWith(".KQ");
  const code = ticker.replace(/\.(KS|KQ)$/i, "");
  if (isKr) {
    return [
      { label: "네이버 증권", url: `https://finance.naver.com/item/main.naver?code=${encodeURIComponent(code)}`, icon: "fa-solid fa-n" },
      { label: "TradingView", url: `https://kr.tradingview.com/symbols/KRX-${encodeURIComponent(code)}/`, icon: "fa-solid fa-chart-area" },
      { label: "Yahoo Finance", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}`, icon: "fa-solid fa-arrow-up-right-from-square" }
    ];
  }
  const tvSym = item.tv_symbol || ticker;
  return [
    { label: "TradingView", url: `https://kr.tradingview.com/symbols/${encodeURIComponent(tvSym.replace(":", "-"))}/`, icon: "fa-solid fa-chart-area" },
    { label: "Yahoo Finance", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}`, icon: "fa-solid fa-arrow-up-right-from-square" },
    { label: "Finviz", url: `https://finviz.com/quote.ashx?t=${encodeURIComponent(code)}`, icon: "fa-solid fa-table-cells" }
  ];
}
