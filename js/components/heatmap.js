// Market Brief v4 — Section 1: Daily Sector Map (Unified) & Realtime S&P 500 Heatmap
import { HOLDING_TICKER_SET, SECTOR_TREEMAP_LAYOUT } from "../config.js";
import { esc, fmtPct, fmtPrice, resolveHeatmapData, tileColorClass } from "../utils.js";

const PERIOD_OPTIONS = [
  { key: "change_pct", label: "당일" },
  { key: "ret_1w",     label: "1주" },
  { key: "ret_1m",     label: "1개월" },
  { key: "ret_3m",     label: "3개월" },
  { key: "ret_ytd",    label: "YTD" }
];

export function renderHeatmapSection(state, callbacks = {}) {
  const briefing = state.currentBriefing;
  const resolved = resolveHeatmapData(briefing, state.watchlist);

  const contentPanel = document.getElementById("heatmap-content-panel");
  const livePanel = document.getElementById("heatmap-live-panel");
  const periodBar = document.getElementById("heatmap-period-bar");

  // Two clean modes only: "sectors" (당일 섹터맵) | "live" (실시간 S&P 500)
  const mode = state.heatmapMode === "live" ? "live" : "sectors";
  document.querySelectorAll("#heatmap-mode-tabs .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-mode") === mode);
  });

  if (mode === "live") {
    contentPanel?.classList.add("hidden");
    periodBar?.classList.add("hidden");
    livePanel?.classList.remove("hidden");
    renderTradingViewHeatmap(state.theme);
    return;
  }

  livePanel?.classList.add("hidden");
  contentPanel?.classList.remove("hidden");

  const hasSp500 = resolved.sp500Sectors.length > 0;
  const hasWlGroups = resolved.watchlistGroups.length > 0;
  const hasLegacyHtml = Boolean(resolved.legacyHtml);

  if (periodBar) {
    if (hasSp500) {
      periodBar.classList.remove("hidden");
      periodBar.innerHTML = PERIOD_OPTIONS.map(
        (p) => `<button type="button" class="seg-btn ${state.heatmapPeriod === p.key ? "active" : ""}" data-hm-period="${p.key}">${p.label}</button>`
      ).join("");
      periodBar.querySelectorAll("[data-hm-period]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.heatmapPeriod = btn.getAttribute("data-hm-period") || "change_pct";
          renderHeatmapSection(state, callbacks);
        });
      });
    } else {
      periodBar.classList.add("hidden");
    }
  }

  if (!contentPanel) return;

  const sectionsHtml = [];
  if (hasSp500) {
    sectionsHtml.push(renderSp500SectorTreemap(resolved.sp500Sectors, state.heatmapPeriod, resolved.summaryBar));
    if (hasWlGroups) {
      sectionsHtml.push(`
        <div class="pt-3.5 border-t border-slate-700/50 space-y-2.5">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <span class="text-xs font-bold text-sub flex items-center gap-1.5">
              <i class="fa-solid fa-layer-group text-blue-400"></i>
              <span>보유 · 관심종목 섹터별 등락 (클릭 시 상세 분석 이동)</span>
            </span>
            <span class="text-[11px] text-dim">US + KR 통합</span>
          </div>
          ${renderWatchlistSectorTiles(resolved.watchlistGroups, "")}
        </div>
      `);
    }
  } else if (hasLegacyHtml) {
    sectionsHtml.push(`<div class="grid grid-cols-1 md:grid-cols-12 gap-3">${resolved.legacyHtml}</div>`);
  } else if (hasWlGroups) {
    sectionsHtml.push(renderWatchlistSectorTiles(resolved.watchlistGroups, resolved.summaryBar));
  } else {
    sectionsHtml.push(renderEmptyHeatmapState());
  }

  contentPanel.innerHTML = `<div class="space-y-4">${sectionsHtml.join("")}</div>`;
  bindTileClicks(contentPanel, callbacks.onSelectTicker);

  contentPanel.querySelector("[data-switch-live]")?.addEventListener("click", () => {
    state.heatmapMode = "live";
    renderHeatmapSection(state, callbacks);
  });
}

function renderSp500SectorTreemap(sectors, periodKey, summaryBar) {
  const periodMeta = PERIOD_OPTIONS.find((p) => p.key === periodKey) || PERIOD_OPTIONS[0];
  const validVals = sectors.map((s) => s[periodKey]).filter((v) => v !== null && v !== undefined && !Number.isNaN(Number(v)));
  const upCnt = validVals.filter((v) => Number(v) > 0).length;
  const dnCnt = validVals.filter((v) => Number(v) < 0).length;

  const tilesHtml = sectors
    .map((sec) => {
      const val = sec[periodKey];
      const layout = SECTOR_TREEMAP_LAYOUT[sec.symbol] || { col: 2, row: 1 };
      const cls = tileColorClass(val);
      const isLarge = layout.col >= 4 || layout.row >= 2;
      const maBadge =
        sec.vs_ma50 !== null && sec.vs_ma50 !== undefined
          ? `<span class="text-[10px] opacity-80 font-mono-num">50일선 ${sec.vs_ma50 >= 0 ? "+" : ""}${Number(sec.vs_ma50).toFixed(1)}%</span>`
          : "";
      return `
        <a href="https://finance.yahoo.com/quote/${encodeURIComponent(sec.symbol)}" target="_blank" rel="noopener noreferrer"
           class="sector-tile ${cls} ${sec.symbol === "XLK" ? "sector-xlk" : ""}"
           style="grid-column: span ${layout.col}; grid-row: span ${layout.row};"
           title="${esc(sec.name)} (${esc(sec.symbol)}) · ${periodMeta.label} ${fmtPct(val)}">
          <span class="${isLarge ? "text-sm sm:text-base" : "text-xs"} font-extrabold tracking-tight leading-tight">${esc(sec.name)}</span>
          <span class="text-[10px] opacity-85 font-mono-num">${esc(sec.symbol)}</span>
          <span class="${isLarge ? "text-base sm:text-lg" : "text-xs sm:text-sm"} font-extrabold font-mono-num mt-0.5">${fmtPct(val)}</span>
          ${isLarge ? maBadge : ""}
        </a>
      `;
    })
    .join("");

  return `
    <div class="space-y-2.5">
      <div class="flex items-center justify-between flex-wrap gap-2 text-xs">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-bold text-main">S&amp;P 500 11대 섹터 (${esc(periodMeta.label)})</span>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-mono-num bg-emerald-500/15 text-up font-bold">상승 ${upCnt}</span>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-mono-num bg-rose-500/15 text-down font-bold">하락 ${dnCnt}</span>
        </div>
        <span class="text-[11px] text-dim">${esc(summaryBar || "S&P 500 섹터 ETF 마감 기준")}</span>
      </div>
      <div class="sp500-treemap">${tilesHtml}</div>
    </div>
  `;
}

function renderWatchlistSectorTiles(groups, summaryBar) {
  const cards = groups
    .map((g) => {
      const avg = Number(g.avg_change || 0);
      const avgCls = avg > 0 ? "text-up" : avg < 0 ? "text-down" : "text-dim";
      const colSpan = g.tiles.length >= 4 ? "md:col-span-6" : g.tiles.length >= 2 ? "md:col-span-4" : "md:col-span-3";
      const innerCols = g.tiles.length >= 4 ? "grid-cols-2 sm:grid-cols-3" : g.tiles.length >= 2 ? "grid-cols-2" : "grid-cols-1";

      const tilesHtml = g.tiles
        .map((t) => {
          const pct = Number(t.change_pct || 0);
          const cls = tileColorClass(pct);
          const shortTicker = String(t.ticker || "").replace(/\.(KS|KQ)$/i, "");
          const priceStr = t.price !== null && t.price !== undefined ? fmtPrice(t.price, t.currency || (t.market === "KR" ? "KRW" : "USD")) : "";
          const isHolding = t.is_holding !== undefined ? Boolean(t.is_holding) : HOLDING_TICKER_SET.has(String(t.ticker || "").toUpperCase());
          const holdingDot = isHolding
            ? `<span class="absolute top-1.5 right-1.5 px-1 py-0.2 rounded bg-black/35 text-[8.5px] font-bold tracking-tight text-amber-200">보유</span>`
            : "";
          return `
            <button type="button" class="sector-tile relative ${cls} w-full" data-tile-ticker="${esc(t.ticker)}"
                    title="${esc(t.name)} (${esc(t.ticker)}) ${fmtPct(pct)} ${priceStr}">
              ${holdingDot}
              <span class="text-xs font-extrabold leading-tight truncate max-w-full">${esc(t.name || shortTicker)}</span>
              <span class="text-[10px] opacity-80 font-mono-num">${esc(shortTicker)}</span>
              <span class="text-xs font-extrabold font-mono-num mt-0.5">${fmtPct(pct)}</span>
              ${priceStr ? `<span class="text-[10px] opacity-85 font-mono-num">${esc(priceStr)}</span>` : ""}
            </button>
          `;
        })
        .join("");

      return `
        <div class="${colSpan} subtle-box rounded-xl p-3 space-y-2">
          <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/50 text-xs">
            <span class="font-bold text-main truncate">${esc(g.sector)}</span>
            <span class="font-mono-num font-bold text-[11px] shrink-0 ${avgCls}">평균 ${fmtPct(avg)}</span>
          </div>
          <div class="grid ${innerCols} gap-2">${tilesHtml}</div>
        </div>
      `;
    })
    .join("");

  const footerNote = summaryBar
    ? `<div class="md:col-span-12 subtle-box rounded-lg px-3 py-2 text-[11px] text-dim flex items-center justify-between flex-wrap gap-2">
         <span>${esc(summaryBar)}</span>
         <button type="button" data-switch-live class="text-blue-400 hover:underline font-semibold cursor-pointer">실시간 S&amp;P 500 전체 보기 →</button>
       </div>`
    : "";

  return `<div class="grid grid-cols-1 md:grid-cols-12 gap-3">${cards}${footerNote}</div>`;
}

function renderEmptyHeatmapState() {
  return `
    <div class="text-center py-10 space-y-2.5">
      <div class="text-xs text-dim">해당 일자의 섹터맵 데이터가 없습니다.</div>
      <button type="button" data-switch-live class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer">
        실시간 S&amp;P 500 히트맵 보기
      </button>
    </div>
  `;
}

function bindTileClicks(container, onSelectTicker) {
  if (!onSelectTicker) return;
  container.querySelectorAll("[data-tile-ticker]").forEach((el) => {
    el.addEventListener("click", () => {
      const tk = el.getAttribute("data-tile-ticker");
      if (tk) onSelectTicker(tk);
    });
  });
}

export function renderTradingViewHeatmap(theme = "dark") {
  const container = document.getElementById("heatmap-live-panel");
  if (!container) return;

  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "tradingview-widget-container";
  wrap.style.cssText = "width:100%;height:100%;";

  const w = document.createElement("div");
  w.className = "tradingview-widget-container__widget";
  wrap.appendChild(w);

  const s = document.createElement("script");
  s.type = "text/javascript";
  s.src = "https://s3.tradingview.com/external-embedding/embed-widget-stock-heatmap.js";
  s.async = true;
  s.textContent = JSON.stringify({
    exchanges: [],
    dataSource: "SPX500",
    grouping: "sector",
    blockSize: "market_cap_basic",
    blockColor: "change",
    locale: "kr",
    symbolUrl: "",
    colorTheme: theme === "dark" ? "dark" : "light",
    hasTopBar: false,
    isDataSetEnabled: false,
    isZoomEnabled: true,
    hasSymbolTooltip: true,
    isMonoSize: false,
    width: "100%",
    height: "100%"
  });

  wrap.appendChild(s);
  container.appendChild(wrap);
}
