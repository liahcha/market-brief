// Market Brief v3 — Daily Briefing View Renderer
import { DEFAULT_WATCHLIST, HOLDING_TICKER_SET, MACRO_CATEGORIES } from "../config.js";
import {
  deltaCls,
  esc,
  externalStockLinks,
  fmtNum,
  fmtPct,
  fmtPrice,
  inferMacroCategory,
  normalizeImportance,
  normalizeWatchlistItem,
  normMacroKey,
  resolveMarketRegime,
  safeUrl,
  sparklineSvg,
  weekdayLabel
} from "../utils.js";
import { renderHeatmapSection } from "./heatmap.js";

export function renderDailyBriefing(state, callbacks = {}) {
  const data = state.currentBriefing;
  if (!data) return;

  const isLatest = data.briefing_date === state.availableDates[0];
  const macroList = Array.isArray(data.macro_data) ? data.macro_data : [];
  const summary = data.ai_summary || {};
  const wlComments = Array.isArray(data.watchlist_comments) ? data.watchlist_comments : [];

  renderHeroHeader(state, data, isLatest, macroList, summary, callbacks);
  renderMarketRegimeCard(data);
  renderHeatmapSection(state, {
    onSelectTicker: (ticker) => {
      state.selectedWatchlistTicker = ticker;
      state.wlHoldingFilter = "all";
      state.wlTypeFilter = "all";
      state.wlSectorFilter = "all";
      state.wlSignalFilter = "all";
      state.wlSearch = "";
      renderWatchlistSection(state, wlComments, callbacks);
      document.getElementById("sec-watchlist")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  renderMacroSection(state, macroList);
  renderSummarySection(summary);
  renderKeyMoversSection(data.key_movers, (ticker) => {
    const match = findWatchlistByAnyTicker(state.watchlist, ticker);
    if (match) {
      state.selectedWatchlistTicker = match.yf_ticker;
      state.wlTypeFilter = "all";
      state.wlSectorFilter = "all";
      state.wlSignalFilter = "all";
      renderWatchlistSection(state, wlComments, callbacks);
      document.getElementById("sec-watchlist")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  renderWatchlistSection(state, wlComments, callbacks);
  renderCorrelationSection(summary.correlation);
  renderCalendarSection(state, data.calendar_events || []);
}

// ---------------------------------------------------------
// Hero Header & Date Navigation
// ---------------------------------------------------------
function renderHeroHeader(state, data, isLatest, macroList, summary, callbacks) {
  const dateEl = document.getElementById("displayHeaderDate");
  const badgeEl = document.getElementById("displayBadge");
  const tagsEl = document.getElementById("displayTimezoneTags");
  const headEl = document.getElementById("heroHeadlineText");

  if (dateEl) dateEl.textContent = weekdayLabel(data.briefing_date);
  if (badgeEl) {
    badgeEl.textContent = isLatest ? "최신" : "아카이브";
    badgeEl.className = isLatest
      ? "px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-500/20 text-blue-400 border border-blue-500/35"
      : "px-2.5 py-0.5 rounded-full text-xs font-semibold subtle-box text-dim";
  }

  if (tagsEl) {
    const usTag = summary.us_date_label || "미국 전일 마감 종가 기준";
    const krTag = summary.kr_date_label || "한국 전일 마감 종가 기준";
    tagsEl.innerHTML = `
      <span class="px-2.5 py-0.5 rounded-full font-medium bg-blue-500/15 text-blue-400 border border-blue-500/30">${esc(usTag)}</span>
      <span class="px-2.5 py-0.5 rounded-full font-medium subtle-box text-sub">${esc(krTag)}</span>
    `;
  }
  if (headEl) headEl.textContent = summary.headline || "";

  // Prev / Next Date buttons
  const idx = state.availableDates.indexOf(data.briefing_date);
  const prevBtn = document.getElementById("nav-prev-date");
  const nextBtn = document.getElementById("nav-next-date");
  const latestBtn = document.getElementById("nav-latest-date");

  const hasOlder = idx >= 0 && idx < state.availableDates.length - 1;
  const hasNewer = idx > 0;
  if (prevBtn) {
    prevBtn.disabled = !hasOlder;
    prevBtn.classList.toggle("opacity-40", !hasOlder);
    prevBtn.title = hasOlder ? `이전일 (${state.availableDates[idx + 1]})` : "가장 오래된 브리핑입니다";
  }
  if (nextBtn) {
    nextBtn.disabled = !hasNewer;
    nextBtn.classList.toggle("opacity-40", !hasNewer);
    nextBtn.title = hasNewer ? `다음일 (${state.availableDates[idx - 1]})` : "최신 브리핑입니다";
  }
  if (latestBtn) {
    latestBtn.classList.toggle("hidden", isLatest);
  }

  // FX highlight card
  const fxItem = macroList.find((m) => normMacroKey(m) === "usdkrw");
  const fxValEl = document.getElementById("displayFxVal");
  const fxDeltaEl = document.getElementById("displayFxDelta");
  if (fxValEl) {
    fxValEl.textContent = summary.fx_val || fxItem?.display_val || (fxItem ? `${fmtNum(fxItem.price)}원` : "-");
    fxValEl.className = `text-xl sm:text-2xl font-extrabold font-mono-num mt-0.5 ${deltaCls(fxItem?.change_pct)}`;
  }
  if (fxDeltaEl) {
    fxDeltaEl.textContent = summary.fx_delta || fxItem?.delta_text || "-";
  }

  const fxCalcBtn = document.getElementById("hero-fx-calc-btn");
  if (fxCalcBtn && callbacks.onOpenTools) {
    fxCalcBtn.onclick = () => callbacks.onOpenTools({ tab: "portfolio" });
  }
}

// ---------------------------------------------------------
// Market Regime / Temperature Gauge Card
// ---------------------------------------------------------
function renderMarketRegimeCard(briefing) {
  const container = document.getElementById("market-regime-card");
  if (!container) return;

  const regime = resolveMarketRegime(briefing);
  if (!regime) {
    container.classList.add("hidden");
    return;
  }
  container.classList.remove("hidden");

  const toneCls =
    regime.tone === "pos"
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35"
      : regime.tone === "neg"
      ? "bg-rose-500/15 text-rose-400 border-rose-500/35"
      : "bg-amber-500/15 text-amber-400 border-amber-500/35";

  const barColor =
    regime.score >= 60 ? "bg-emerald-500" : regime.score >= 45 ? "bg-amber-400" : "bg-rose-500";

  const compsHtml = (regime.components || [])
    .map((c) => {
      const cColor = c.score >= 60 ? "text-up" : c.score >= 45 ? "text-amber-400" : "text-down";
      return `
        <div class="subtle-box rounded-lg px-2.5 py-2 space-y-0.5" title="${esc(c.note || "")}">
          <div class="flex items-center justify-between gap-1 text-[10.5px] text-dim">
            <span class="truncate">${esc(c.label)}</span>
            <span class="font-mono-num font-bold ${cColor}">${c.score}</span>
          </div>
          <div class="text-[11.5px] font-mono-num font-semibold text-main truncate">${esc(c.value)}</div>
        </div>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="glass-card p-4 space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-3">
        <div class="flex items-center gap-3">
          <div class="flex items-center gap-2">
            <i class="fa-solid fa-gauge-high text-blue-400 text-sm"></i>
            <span class="text-xs sm:text-sm font-bold text-main">시장 투자 온도계</span>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${toneCls}">${esc(regime.label)}</span>
          <span class="font-mono-num text-lg font-extrabold text-main">${regime.score}<span class="text-xs text-dim font-normal"> / 100</span></span>
        </div>
        <span class="text-[11px] text-dim">
          ${regime.isApprox ? "당일 매크로 기반 간이 지수 · 투자 권유 아님" : "추세·변동성·섹터폭·금리차 6팩터 종합 · 참고 지표"}
        </span>
      </div>

      <div class="w-full h-2 rounded-full bg-slate-800/80 overflow-hidden">
        <div class="h-full rounded-full ${barColor} transition-all duration-300" style="width:${Math.max(4, Math.min(100, regime.score))}%"></div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">${compsHtml}</div>
    </div>
  `;
}

// ---------------------------------------------------------
// Section 2: Macro Indicators (Categorized + Sparklines)
// ---------------------------------------------------------
function renderMacroSection(state, macroList) {
  const filterBox = document.getElementById("macro-cat-filters");
  const grid = document.getElementById("macro-grid");
  if (!grid) return;

  if (filterBox) {
    filterBox.innerHTML = MACRO_CATEGORIES.map(
      (cat) => `
        <button type="button" class="filter-pill ${state.macroCategory === cat ? "active-type" : ""}" data-macro-cat="${esc(cat)}">
          ${esc(cat)}
        </button>
      `
    ).join("");
    filterBox.querySelectorAll("[data-macro-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.macroCategory = btn.getAttribute("data-macro-cat") || "전체";
        renderMacroSection(state, macroList);
      });
    });
  }

  const filtered =
    state.macroCategory === "전체"
      ? macroList
      : macroList.filter((m) => inferMacroCategory(m) === state.macroCategory);

  if (!filtered.length) {
    grid.innerHTML = `<div class="col-span-full text-center text-xs text-dim py-6">표시할 매크로 지표가 없습니다.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const key = normMacroKey(item);
      const isVix = Boolean(item.invert || key === "vix");
      const pct = Number(item.change_pct || 0);
      const cls = deltaCls(pct, isVix);
      const valText = item.display_val || fmtNum(item.price);
      const deltaText = item.delta_text || `${pct > 0 ? "▲ +" : pct < 0 ? "▼ " : ""}${pct.toFixed(2)}%`;
      const noteText = item.note || item.symbol || "";
      const spark = Array.isArray(item.spark) && item.spark.length >= 2
        ? sparklineSvg(item.spark, { width: 72, height: 24, positive: isVix ? pct <= 0 : pct >= 0 })
        : "";

      const extraPills = [];
      if (item.ret_1m !== null && item.ret_1m !== undefined) {
        extraPills.push(`<span class="font-mono-num">1M <b class="${deltaCls(item.ret_1m, isVix)}">${fmtPct(item.ret_1m, 1)}</b></span>`);
      }
      if (item.ret_ytd !== null && item.ret_ytd !== undefined) {
        extraPills.push(`<span class="font-mono-num">YTD <b class="${deltaCls(item.ret_ytd, isVix)}">${fmtPct(item.ret_ytd, 1)}</b></span>`);
      }

      return `
        <div class="glass-card p-3.5 flex flex-col justify-between gap-1.5 hover:border-blue-500/45 transition">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[11px] text-dim font-semibold truncate">${esc(item.name)}</div>
              <div class="text-base font-extrabold font-mono-num text-main mt-0.5">${esc(valText)}</div>
            </div>
            ${spark}
          </div>
          <div class="text-xs font-mono-num font-bold ${cls}">${esc(deltaText)}</div>
          ${extraPills.length ? `<div class="flex items-center gap-2.5 text-[10.5px] text-dim pt-1 border-t border-slate-700/40">${extraPills.join("")}</div>` : ""}
          <div class="text-[10.5px] text-dim truncate" title="${esc(noteText)}">${esc(noteText)}</div>
        </div>
      `;
    })
    .join("");
}

// ---------------------------------------------------------
// Section 3: Takeaways, Risks/Opportunities & Verified Media
// ---------------------------------------------------------
function renderSummarySection(summary) {
  const tkEl = document.getElementById("takeawaysContainer");
  const flowWrap = document.getElementById("sectorFlowWrapper");
  const flowText = document.getElementById("sectorFlowText");
  const checkWrap = document.getElementById("checkpointsWrapper");
  const risksEl = document.getElementById("risksContainer");
  const oppsEl = document.getElementById("opportunitiesContainer");
  const newsEl = document.getElementById("newsLinksContainer");
  const ytEl = document.getElementById("youtubeLinksContainer");

  let takeaways = Array.isArray(summary.takeaways) ? summary.takeaways : [];
  if (!takeaways.length && Array.isArray(summary.three_line_summary)) {
    takeaways = summary.three_line_summary.map((line, i) => ({ title: `핵심 시사점 ${i + 1}`, detail: line }));
  }

  if (tkEl) {
    tkEl.innerHTML = takeaways.length
      ? takeaways
          .map(
            (t, i) => `
          <div class="glass-card p-4 space-y-1.5">
            <div class="flex items-start gap-2">
              <span class="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">${i + 1}</span>
              <span class="font-bold text-main text-sm leading-snug">${esc(t.title)}</span>
            </div>
            <p class="text-xs text-sub leading-relaxed pl-7">${esc(t.detail)}</p>
          </div>
        `
          )
          .join("")
      : `<div class="col-span-full glass-card p-6 text-center text-xs text-dim">핵심 시사점 데이터가 없습니다.</div>`;
  }

  if (flowWrap && flowText) {
    if (summary.sector_flow && summary.sector_flow.trim()) {
      flowText.textContent = summary.sector_flow;
      flowWrap.classList.remove("hidden");
    } else {
      flowWrap.classList.add("hidden");
    }
  }

  // Risks & Opportunities Decision Checkpoints
  const risks = Array.isArray(summary.risks) ? summary.risks.filter(Boolean) : [];
  const opps = Array.isArray(summary.opportunities) ? summary.opportunities.filter(Boolean) : [];
  if (checkWrap) {
    if (risks.length || opps.length) {
      checkWrap.classList.remove("hidden");
      if (risksEl) {
        risksEl.innerHTML = risks.length
          ? risks.map((r) => `<li class="flex items-start gap-2 text-xs text-sub"><i class="fa-solid fa-triangle-exclamation text-rose-400 mt-0.5 text-[11px] shrink-0"></i><span>${esc(r)}</span></li>`).join("")
          : `<li class="text-xs text-dim">등록된 리스크 항목이 없습니다.</li>`;
      }
      if (oppsEl) {
        oppsEl.innerHTML = opps.length
          ? opps.map((o) => `<li class="flex items-start gap-2 text-xs text-sub"><i class="fa-solid fa-circle-check text-emerald-400 mt-0.5 text-[11px] shrink-0"></i><span>${esc(o)}</span></li>`).join("")
          : `<li class="text-xs text-dim">등록된 기회 항목이 없습니다.</li>`;
      }
    } else {
      checkWrap.classList.add("hidden");
    }
  }

  let news = Array.isArray(summary.news_links) ? summary.news_links : [];
  let yts = Array.isArray(summary.youtube_links) ? summary.youtube_links : [];
  if (!news.length && !yts.length && Array.isArray(summary.curated_links)) {
    summary.curated_links.forEach((l) => {
      const u = String(l.url || "").toLowerCase();
      if (u.includes("youtube.com") || u.includes("youtu.be") || String(l.source || "").includes("글로벌마켓")) yts.push(l);
      else news.push(l);
    });
  }

  if (newsEl) {
    newsEl.innerHTML = news.length
      ? news
          .map(
            (l) => `
          <a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer"
             class="flex items-center justify-between p-2.5 rounded-lg subtle-box hover:border-blue-500 transition gap-2 group">
            <div class="flex items-center gap-2 min-w-0">
              <i class="fa-regular fa-newspaper text-dim text-xs shrink-0"></i>
              <span class="text-xs text-sub group-hover:text-blue-400 truncate font-medium">${esc(l.title || l.url)}</span>
            </div>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-300 font-mono-num shrink-0">${esc(l.source || "News")}</span>
          </a>
        `
          )
          .join("")
      : `<div class="text-center text-xs text-dim py-4">등록된 언론 보도가 없습니다.</div>`;
  }

  if (ytEl) {
    ytEl.innerHTML = yts.length
      ? yts
          .map(
            (l) => `
          <a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer"
             class="flex items-center justify-between p-2.5 rounded-lg subtle-box hover:border-red-500/60 transition gap-2 group">
            <div class="flex items-center gap-2 min-w-0">
              <i class="fa-brands fa-youtube text-red-500 text-sm shrink-0"></i>
              <span class="text-xs text-sub group-hover:text-red-400 truncate font-medium">${esc(l.title || l.url)}</span>
            </div>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/30 font-semibold shrink-0">${esc(l.source || "YouTube")}</span>
          </a>
        `
          )
          .join("")
      : `<div class="text-center text-xs text-dim py-4">등록된 시황 유튜브 링크가 없습니다.</div>`;
  }
}

// ---------------------------------------------------------
// Section 4: Key Movers
// ---------------------------------------------------------
function renderKeyMoversSection(km, onSelectTicker) {
  const gainEl = document.getElementById("gainersContainer");
  const loseEl = document.getElementById("losersContainer");

  let gainers = [];
  let losers = [];
  if (Array.isArray(km)) {
    gainers = km.filter((m) => Number(m.change_pct || 0) >= 0).sort((a, b) => b.change_pct - a.change_pct);
    losers = km.filter((m) => Number(m.change_pct || 0) < 0).sort((a, b) => a.change_pct - b.change_pct);
  } else if (km && typeof km === "object") {
    gainers = Array.isArray(km.gainers) ? km.gainers : [];
    losers = Array.isArray(km.losers) ? km.losers : [];
  }

  const card = (m, isUp) => {
    const p = Number(m.change_pct || 0);
    const pText = m.delta_text || fmtPct(p);
    const cls = isUp ? "text-up" : "text-down";
    const tkUp = String(m.ticker || "").toUpperCase();
    const isHolding = HOLDING_TICKER_SET.has(tkUp) || HOLDING_TICKER_SET.has(`${tkUp}.KS`);
    const holdBadge = isHolding ? `<span class="holding-badge ml-1">보유</span>` : "";
    const priceTag = m.price ? `<span class="text-[11px] text-dim font-mono-num ml-1.5">${esc(fmtPrice(m.price, m.currency || (String(m.ticker || "").endsWith(".KS") ? "KRW" : "USD")))}</span>` : "";
    return `
      <div class="p-3 rounded-xl subtle-box hover:border-blue-500/60 cursor-pointer transition space-y-1.5" data-mover-ticker="${esc(m.ticker || "")}">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0 flex items-center flex-wrap gap-0.5">
            <span class="font-bold text-main text-xs sm:text-sm">${esc(m.name || m.ticker)}</span>
            ${holdBadge}
            ${m.market ? `<span class="text-[11px] text-dim ml-1">${esc(m.market)}</span>` : ""}
            ${priceTag}
          </div>
          <span class="font-mono-num font-extrabold text-xs sm:text-sm shrink-0 ${cls}">${esc(pText)}</span>
        </div>
        <div class="text-xs text-sub border-t border-slate-700/50 pt-1.5 flex items-start gap-1.5">
          <i class="fa-solid fa-angle-right ${cls} mt-1 text-[10px] shrink-0"></i>
          <span>${esc(m.reason || "-")}</span>
        </div>
      </div>
    `;
  };

  if (gainEl) {
    gainEl.innerHTML = gainers.length ? gainers.map((m) => card(m, true)).join("") : `<div class="text-center text-xs text-dim py-4">상승 특징주 없음</div>`;
    gainEl.querySelectorAll("[data-mover-ticker]").forEach((el) => {
      el.addEventListener("click", () => onSelectTicker?.(el.getAttribute("data-mover-ticker")));
    });
  }
  if (loseEl) {
    loseEl.innerHTML = losers.length ? losers.map((m) => card(m, false)).join("") : `<div class="text-center text-xs text-dim py-4">하락 특징주 없음</div>`;
    loseEl.querySelectorAll("[data-mover-ticker]").forEach((el) => {
      el.addEventListener("click", () => onSelectTicker?.(el.getAttribute("data-mover-ticker")));
    });
  }
}

// ---------------------------------------------------------
// Section 5: Watchlist Screener, Technical Stats & Smart Chart
// ---------------------------------------------------------
function findWatchlistByAnyTicker(watchlist, ticker) {
  if (!ticker) return null;
  const up = String(ticker).toUpperCase();
  const base = up.split(".")[0];
  return watchlist.find((w) => {
    const wt = String(w.yf_ticker || w.ticker || "").toUpperCase();
    return wt === up || wt.split(".")[0] === base;
  });
}

function findCommentForItem(item, comments) {
  if (!Array.isArray(comments)) return null;
  const tk = String(item.yf_ticker || item.ticker || "").toUpperCase();
  const base = tk.split(".")[0];
  return comments.find((c) => {
    const ct = String(c.ticker || "").toUpperCase();
    return ct === tk || ct.split(".")[0] === base || c.name === item.name;
  });
}

export function renderWatchlistSection(state, comments, callbacks = {}) {
  const baseList = state.watchlist.length ? state.watchlist : DEFAULT_WATCHLIST.map(normalizeWatchlistItem);

  // Merge static watchlist metadata with daily comment & technical metrics
  const enriched = baseList.map((item) => {
    const mc = findCommentForItem(item, comments) || {};
    return {
      ...item,
      price: mc.price ?? null,
      change_pct: mc.change_pct ?? null,
      ret_1w: mc.ret_1w ?? null,
      ret_1m: mc.ret_1m ?? null,
      ret_3m: mc.ret_3m ?? null,
      ret_6m: mc.ret_6m ?? null,
      ret_ytd: mc.ret_ytd ?? null,
      ret_1y: mc.ret_1y ?? null,
      rsi14: mc.rsi14 ?? null,
      ma20: mc.ma20 ?? null,
      ma50: mc.ma50 ?? null,
      ma200: mc.ma200 ?? null,
      vs_ma50: mc.vs_ma50 ?? null,
      vs_ma200: mc.vs_ma200 ?? null,
      high_52w: mc.high_52w ?? null,
      low_52w: mc.low_52w ?? null,
      dd_52w: mc.dd_52w ?? null,
      range_pos_52w: mc.range_pos_52w ?? null,
      vol_1y: mc.vol_1y ?? null,
      mdd_1y: mc.mdd_1y ?? null,
      signals: Array.isArray(mc.signals) ? mc.signals : [],
      spark: Array.isArray(mc.spark) ? mc.spark : [],
      earnings_date: mc.earnings_date ?? null,
      ex_dividend_date: mc.ex_dividend_date ?? null,
      comment: mc.comment || ""
    };
  });

  // Render filters
  const holdingCount = enriched.filter((w) => w.is_holding).length;
  const watchOnlyCount = enriched.length - holdingCount;
  const holdingFilters = [
    { key: "all",      label: `전체 (${enriched.length})` },
    { key: "holding",  label: `보유 종목 (${holdingCount})` },
    { key: "watching", label: `신규 관심 (${watchOnlyCount})` }
  ];
  const types = ["all", ...Array.from(new Set(enriched.map((w) => w.asset_label)))];
  const sectors = ["all", ...Array.from(new Set(enriched.map((w) => w.sector)))];
  const signalFilters = [
    { key: "all", label: "전체" },
    { key: "oversold", label: "과매도 (RSI≤35)" },
    { key: "uptrend", label: "상승추세 (200일선 위)" },
    { key: "drawdown", label: "고점대비 -20%↓" },
    { key: "nearhigh", label: "52주 고점 근접" }
  ];

  const hBox = document.getElementById("wl-holding-filters");
  if (hBox) {
    hBox.innerHTML = holdingFilters
      .map((hf) => `<button type="button" class="filter-pill ${state.wlHoldingFilter === hf.key ? "active-holding" : ""}" data-wl-holding="${hf.key}">${hf.label}</button>`)
      .join("");
    hBox.querySelectorAll("[data-wl-holding]").forEach((b) =>
      b.addEventListener("click", () => {
        state.wlHoldingFilter = b.getAttribute("data-wl-holding") || "all";
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }

  const tBox = document.getElementById("wl-type-filters");
  if (tBox) {
    tBox.innerHTML = types
      .map((t) => `<button type="button" class="filter-pill ${state.wlTypeFilter === t ? "active-type" : ""}" data-wl-type="${esc(t)}">${t === "all" ? "전체" : esc(t)}</button>`)
      .join("");
    tBox.querySelectorAll("[data-wl-type]").forEach((b) =>
      b.addEventListener("click", () => {
        state.wlTypeFilter = b.getAttribute("data-wl-type") || "all";
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }

  const sBox = document.getElementById("wl-sector-filters");
  if (sBox) {
    sBox.innerHTML = sectors
      .map((s) => `<button type="button" class="filter-pill ${state.wlSectorFilter === s ? "active-sector" : ""}" data-wl-sector="${esc(s)}">${s === "all" ? "전체 섹터" : esc(s)}</button>`)
      .join("");
    sBox.querySelectorAll("[data-wl-sector]").forEach((b) =>
      b.addEventListener("click", () => {
        state.wlSectorFilter = b.getAttribute("data-wl-sector") || "all";
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }

  const sigBox = document.getElementById("wl-signal-filters");
  if (sigBox) {
    sigBox.innerHTML = signalFilters
      .map((sf) => `<button type="button" class="filter-pill ${state.wlSignalFilter === sf.key ? "active-signal" : ""}" data-wl-signal="${sf.key}">${sf.label}</button>`)
      .join("");
    sigBox.querySelectorAll("[data-wl-signal]").forEach((b) =>
      b.addEventListener("click", () => {
        state.wlSignalFilter = b.getAttribute("data-wl-signal") || "all";
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }

  const sortSel = document.getElementById("wl-sort-select");
  if (sortSel) {
    sortSel.value = state.wlSort;
    sortSel.onchange = () => {
      state.wlSort = sortSel.value;
      renderWatchlistSection(state, comments, callbacks);
    };
  }

  const searchInput = document.getElementById("wl-search-input");
  if (searchInput && searchInput.value !== state.wlSearch) {
    searchInput.value = state.wlSearch;
  }

  // Apply filters
  const q = (state.wlSearch || "").trim().toLowerCase();
  let filtered = enriched.filter((w) => {
    if (state.wlHoldingFilter === "holding" && !w.is_holding) return false;
    if (state.wlHoldingFilter === "watching" && w.is_holding) return false;
    if (state.wlTypeFilter !== "all" && w.asset_label !== state.wlTypeFilter) return false;
    if (state.wlSectorFilter !== "all" && w.sector !== state.wlSectorFilter) return false;
    if (q && !w.name.toLowerCase().includes(q) && !w.yf_ticker.toLowerCase().includes(q) && !w.sector.toLowerCase().includes(q)) return false;
    if (state.wlSignalFilter === "oversold") return w.rsi14 !== null && w.rsi14 <= 35;
    if (state.wlSignalFilter === "uptrend") return w.vs_ma200 !== null && w.vs_ma200 > 0;
    if (state.wlSignalFilter === "drawdown") return w.dd_52w !== null && w.dd_52w <= -20;
    if (state.wlSignalFilter === "nearhigh") return w.dd_52w !== null && w.dd_52w >= -5;
    return true;
  });

  // Sort
  if (state.wlSort === "chg_desc") filtered.sort((a, b) => (b.change_pct ?? -999) - (a.change_pct ?? -999));
  else if (state.wlSort === "chg_asc") filtered.sort((a, b) => (a.change_pct ?? 999) - (b.change_pct ?? 999));
  else if (state.wlSort === "rsi_asc") filtered.sort((a, b) => (a.rsi14 ?? 999) - (b.rsi14 ?? 999));
  else if (state.wlSort === "dd_asc") filtered.sort((a, b) => (a.dd_52w ?? 999) - (b.dd_52w ?? 999));
  else if (state.wlSort === "m1_desc") filtered.sort((a, b) => (b.ret_1m ?? -999) - (a.ret_1m ?? -999));

  const cntEl = document.getElementById("watchlistCountLabel");
  if (cntEl) cntEl.textContent = `표시: ${filtered.length} / ${enriched.length} 관심종목`;

  const tabsEl = document.getElementById("watchlist-tabs");
  const gridEl = document.getElementById("watchlist-comments-grid");
  const hlEl = document.getElementById("selected-watchlist-comment");

  if (!filtered.length) {
    if (tabsEl) tabsEl.innerHTML = `<div class="text-xs text-dim py-2">선택한 조건에 해당하는 관심종목이 없습니다.</div>`;
    if (gridEl) gridEl.innerHTML = "";
    return;
  }

  let sel = filtered.find((w) => w.yf_ticker === state.selectedWatchlistTicker) || filtered[0];
  state.selectedWatchlistTicker = sel.yf_ticker;

  // Ticker chips
  if (tabsEl) {
    tabsEl.innerHTML = filtered
      .map((item) => {
        const pctTag =
          item.change_pct !== null
            ? `<span class="text-[10.5px] font-mono-num ${item.yf_ticker === sel.yf_ticker ? "text-blue-100" : deltaCls(item.change_pct)}">${fmtPct(item.change_pct, 1)}</span>`
            : `<span class="text-[10.5px] opacity-75 font-mono-num">${esc(item.yf_ticker.replace(".KS", ""))}</span>`;
        const hMark = item.is_holding
          ? `<span class="w-1.5 h-1.5 rounded-full ${item.yf_ticker === sel.yf_ticker ? "bg-amber-300" : "bg-amber-400"} shrink-0" title="보유 종목"></span>`
          : "";
        return `
          <button type="button" class="wl-chip ${item.yf_ticker === sel.yf_ticker ? "active" : ""}" data-ticker="${esc(item.yf_ticker)}">
            ${hMark}
            <span>${esc(item.name)}</span>
            ${pctTag}
          </button>
        `;
      })
      .join("");
    tabsEl.querySelectorAll(".wl-chip").forEach((b) =>
      b.addEventListener("click", () => {
        state.selectedWatchlistTicker = b.getAttribute("data-ticker");
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }

  // Render chart (TradingView for US, smart SVG + external links for KRX)
  renderWatchlistChart(sel, state.theme);

  // Selected Ticker Technical & Decision Highlight Panel
  if (hlEl) {
    const links = externalStockLinks(sel)
      .map(
        (lk) =>
          `<a href="${esc(safeUrl(lk.url))}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 rounded-md subtle-box hover:border-blue-500 text-[11px] font-semibold text-sub hover:text-blue-400 inline-flex items-center gap-1 transition"><i class="${lk.icon} text-[10px]"></i><span>${esc(lk.label)}</span></a>`
      )
      .join("");

    const signalsHtml = sel.signals.length
      ? sel.signals
          .map((sg) => {
            const cls =
              sg.tone === "pos"
                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                : sg.tone === "neg"
                ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                : "bg-amber-500/15 text-amber-400 border-amber-500/30";
            return `<span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${cls}">${esc(sg.label)}</span>`;
          })
          .join("")
      : "";

    const hasTech = sel.rsi14 !== null || sel.ret_1m !== null || sel.high_52w !== null;
    const techStrip = hasTech
      ? `
        <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-2.5 border-t border-blue-500/20 text-[11px]">
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">1주 / 1개월</div>
            <div class="font-mono-num font-bold">
              <span class="${deltaCls(sel.ret_1w)}">${fmtPct(sel.ret_1w, 1)}</span>
              <span class="text-dim mx-1">/</span>
              <span class="${deltaCls(sel.ret_1m)}">${fmtPct(sel.ret_1m, 1)}</span>
            </div>
          </div>
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">YTD / 1년</div>
            <div class="font-mono-num font-bold">
              <span class="${deltaCls(sel.ret_ytd)}">${fmtPct(sel.ret_ytd, 1)}</span>
              <span class="text-dim mx-1">/</span>
              <span class="${deltaCls(sel.ret_1y)}">${fmtPct(sel.ret_1y, 1)}</span>
            </div>
          </div>
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">RSI (14)</div>
            <div class="font-mono-num font-bold ${sel.rsi14 !== null ? (sel.rsi14 <= 30 ? "text-up" : sel.rsi14 >= 70 ? "text-down" : "text-main") : "text-dim"}">
              ${sel.rsi14 !== null ? `${sel.rsi14.toFixed(1)} ${sel.rsi14 <= 30 ? "(과매도)" : sel.rsi14 >= 70 ? "(과매수)" : ""}` : "-"}
            </div>
          </div>
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">이평 괴리 (50 / 200)</div>
            <div class="font-mono-num font-bold">
              <span class="${deltaCls(sel.vs_ma50)}">${fmtPct(sel.vs_ma50, 1)}</span>
              <span class="text-dim mx-1">/</span>
              <span class="${deltaCls(sel.vs_ma200)}">${fmtPct(sel.vs_ma200, 1)}</span>
            </div>
          </div>
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">연변동성 / 1Y MDD</div>
            <div class="font-mono-num font-bold text-main">
              ${sel.vol_1y !== null ? `${sel.vol_1y.toFixed(0)}%` : "-"}
              <span class="text-dim mx-1">/</span>
              <span class="text-down">${sel.mdd_1y !== null ? `${sel.mdd_1y.toFixed(1)}%` : "-"}</span>
            </div>
          </div>
          <div class="subtle-box rounded-lg px-2.5 py-1.5">
            <div class="text-dim">52주 위치 (${sel.dd_52w !== null ? fmtPct(sel.dd_52w, 1) : "-"})</div>
            <div class="mt-1">
              <div class="w-full h-1.5 rounded-full bg-slate-700/80 overflow-hidden">
                <div class="h-full bg-blue-400 rounded-full" style="width:${Math.max(3, Math.min(100, sel.range_pos_52w ?? 50))}%"></div>
              </div>
              <div class="flex justify-between text-[9.5px] font-mono-num text-dim mt-0.5">
                <span>${fmtPrice(sel.low_52w, sel.currency)}</span>
                <span>${fmtPrice(sel.high_52w, sel.currency)}</span>
              </div>
            </div>
          </div>
        </div>
      `
      : "";

    const eventChips = [];
    if (sel.earnings_date) eventChips.push(`<span class="text-[11px] text-amber-400 font-mono-num"><i class="fa-regular fa-calendar mr-1"></i>실적발표 ${esc(sel.earnings_date)}</span>`);
    if (sel.ex_dividend_date) eventChips.push(`<span class="text-[11px] text-emerald-400 font-mono-num"><i class="fa-solid fa-coins mr-1"></i>배당락 ${esc(sel.ex_dividend_date)}</span>`);

    hlEl.innerHTML = `
      <div class="space-y-2.5">
        <div class="flex items-start justify-between flex-wrap gap-2">
          <div class="space-y-1">
            <div class="flex items-center flex-wrap gap-1.5">
              <span class="font-extrabold text-main text-sm sm:text-base">${esc(sel.name)}</span>
              ${sel.is_holding ? `<span class="holding-badge">보유</span>` : `<span class="watch-badge">관심</span>`}
              <span class="font-mono-num text-xs text-dim">${esc(sel.yf_ticker)}</span>
              <span class="px-2 py-0.5 rounded subtle-box text-[10.5px] text-sub font-semibold">${esc(sel.asset_label)} · ${esc(sel.sector)}</span>
              ${sel.price !== null ? `<span class="font-mono-num font-extrabold text-sm text-main">${esc(fmtPrice(sel.price, sel.currency))}</span>` : ""}
              ${sel.change_pct !== null ? `<span class="font-mono-num font-bold text-xs ${deltaCls(sel.change_pct)}">(${fmtPct(sel.change_pct)})</span>` : ""}
            </div>
            ${signalsHtml ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${signalsHtml}</div>` : ""}
          </div>
          <div class="flex items-center flex-wrap gap-1.5">
            ${links}
            <button type="button" id="wl-open-calc-btn" class="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer">
              <i class="fa-solid fa-sliders text-[10px]"></i>
              <span>시뮬레이터에 담기</span>
            </button>
          </div>
        </div>

        <div class="text-xs sm:text-sm text-sub leading-relaxed">
          ${esc(sel.comment || "상단 차트와 외부 시세 링크를 통해 흐름을 확인할 수 있습니다.")}
        </div>
        ${eventChips.length ? `<div class="flex flex-wrap gap-3">${eventChips.join("")}</div>` : ""}
        ${techStrip}
      </div>
    `;

    document.getElementById("wl-open-calc-btn")?.addEventListener("click", () => {
      callbacks.onOpenTools?.({ tab: "portfolio", ticker: sel });
    });
  }

  // Watchlist Cards Grid
  if (gridEl) {
    gridEl.innerHTML = filtered
      .map((item) => {
        const activeRing = item.yf_ticker === sel.yf_ticker ? "border-blue-500 ring-1 ring-blue-500/40" : "";
        const rightBadge =
          item.change_pct !== null
            ? `<span class="font-mono-num font-bold text-xs ${deltaCls(item.change_pct)}">${fmtPct(item.change_pct)}</span>`
            : `<span class="font-mono-num text-[11px] text-dim">${esc(item.yf_ticker.replace(".KS", ""))}</span>`;
        const spark = item.spark.length >= 2
          ? sparklineSvg(item.spark, { width: 56, height: 18, positive: (item.ret_3m ?? item.change_pct ?? 0) >= 0 })
          : "";
        const miniTech = [];
        if (item.rsi14 !== null) miniTech.push(`RSI ${item.rsi14.toFixed(0)}`);
        if (item.dd_52w !== null) miniTech.push(`고점대비 ${item.dd_52w.toFixed(0)}%`);
        if (item.price !== null) miniTech.unshift(fmtPrice(item.price, item.currency));
        const holdTag = item.is_holding ? `<span class="holding-badge">보유</span>` : `<span class="watch-badge">관심</span>`;

        return `
          <div class="wl-card p-3 rounded-xl subtle-box hover:border-blue-500 cursor-pointer transition space-y-1.5 ${activeRing}" data-ticker="${esc(item.yf_ticker)}">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="font-bold text-xs text-main truncate">${esc(item.name)}</span>
                ${holdTag}
              </div>
              ${rightBadge}
            </div>
            <div class="flex items-center justify-between gap-2">
              <div class="text-[10.5px] text-dim truncate">${esc(item.asset_label)} · ${esc(item.sector)}</div>
              ${spark}
            </div>
            ${miniTech.length ? `<div class="text-[10.5px] font-mono-num text-sub">${esc(miniTech.join(" · "))}</div>` : ""}
            <div class="text-xs text-dim line-clamp-2 leading-snug">${esc(item.comment || "클릭하여 차트 및 기술 지표 보기")}</div>
          </div>
        `;
      })
      .join("");

    gridEl.querySelectorAll(".wl-card").forEach((c) =>
      c.addEventListener("click", () => {
        state.selectedWatchlistTicker = c.getAttribute("data-ticker");
        renderWatchlistSection(state, comments, callbacks);
      })
    );
  }
}

export function renderWatchlistChart(item, theme = "dark") {
  const container = document.getElementById("watchlist-chart-container");
  if (!container || !item) return;
  container.innerHTML = "";

  // KRX tickers are restricted in TradingView's free embed widget -> render native SVG trend chart + quick links!
  if (item.market === "KR" || String(item.tv_symbol || "").startsWith("KRX:")) {
    renderKrxSmartChart(container, item);
    return;
  }

  const wrap = document.createElement("div");
  wrap.className = "tradingview-widget-container";
  wrap.style.cssText = "width:100%;height:100%;";
  const w = document.createElement("div");
  w.className = "tradingview-widget-container__widget";
  wrap.appendChild(w);
  const s = document.createElement("script");
  s.type = "text/javascript";
  s.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
  s.async = true;
  s.textContent = JSON.stringify({
    symbols: [[item.name, `${item.tv_symbol}|1M`]],
    chartOnly: false,
    width: "100%",
    height: "100%",
    locale: "kr",
    colorTheme: theme === "dark" ? "dark" : "light",
    autosize: true,
    showVolume: true,
    showMA: false,
    hideDateRanges: false,
    hideMarketStatus: false,
    hideSymbolLogo: false,
    scalePosition: "right",
    scaleMode: "Normal",
    fontFamily: "Pretendard, -apple-system, BlinkMacSystemFont, sans-serif",
    fontSize: "11",
    noTimeScale: false,
    valuesTracking: "1",
    changeMode: "price-and-percent",
    chartType: "area",
    lineWidth: 2,
    lineType: 0,
    dateRanges: ["1d|1", "1w|15", "1m|30", "3m|60", "12m|1D", "all|1W"]
  });
  wrap.appendChild(s);
  container.appendChild(wrap);
}

function renderKrxSmartChart(container, item) {
  const vals = (Array.isArray(item.spark) ? item.spark : []).map(Number).filter((n) => Number.isFinite(n));
  const links = externalStockLinks(item)
    .map(
      (lk) => `
      <a href="${esc(safeUrl(lk.url))}" target="_blank" rel="noopener noreferrer"
         class="px-3.5 py-2 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/35 text-xs font-bold text-blue-400 inline-flex items-center gap-1.5 transition">
        <i class="${lk.icon} text-[11px]"></i>
        <span>${esc(lk.label)} 실시간 차트</span>
      </a>`
    )
    .join("");

  let chartSvg = `<div class="text-xs text-dim py-10 text-center">최근 3개월 종가 추이 데이터가 준비되면 차트가 자동으로 표시됩니다.</div>`;
  if (vals.length >= 2) {
    const W = 760;
    const H = 200;
    const padX = 16;
    const padY = 18;
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const step = (W - padX * 2) / (vals.length - 1);
    const pts = vals.map((v, i) => [padX + i * step, H - padY - ((v - min) / span) * (H - padY * 2)]);
    const poly = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const area = `${padX},${H - padY} ${poly} ${(padX + (vals.length - 1) * step).toFixed(1)},${H - padY}`;
    const isUp = vals[vals.length - 1] >= vals[0];
    const color = isUp ? "var(--up-color)" : "var(--down-color)";
    const last = pts[pts.length - 1];
    chartSvg = `
      <div class="w-full space-y-1">
        <div class="flex justify-between text-[11px] font-mono-num text-dim px-1">
          <span>3개월 최저 ${esc(fmtPrice(min, "KRW"))}</span>
          <span>최근 ${vals.length}거래일 종가 추이</span>
          <span>3개월 최고 ${esc(fmtPrice(max, "KRW"))}</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-[210px]" preserveAspectRatio="none">
          <defs>
            <linearGradient id="krxGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${color}" stop-opacity="0.28" />
              <stop offset="100%" stop-color="${color}" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          <polygon fill="url(#krxGrad)" points="${area}" />
          <polyline fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" points="${poly}" />
          <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4" fill="${color}" />
        </svg>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="h-full w-full p-5 flex flex-col justify-between subtle-box">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-extrabold text-base text-main">${esc(item.name)}</span>
            <span class="font-mono-num text-xs text-dim">${esc(item.tv_symbol || item.yf_ticker)}</span>
          </div>
          <div class="text-[11px] text-dim mt-0.5">KRX 종목은 TradingView 무료 임베드 제한으로 3개월 종가 추이 + 공식 차트 바로가기를 제공합니다.</div>
        </div>
        <div class="text-right font-mono-num">
          <div class="text-lg font-extrabold text-main">${esc(fmtPrice(item.price, "KRW"))}</div>
          <div class="text-xs font-bold ${deltaCls(item.change_pct)}">${fmtPct(item.change_pct)}</div>
        </div>
      </div>

      ${chartSvg}

      <div class="flex items-center flex-wrap gap-2 pt-2 border-t border-slate-700/40">${links}</div>
    </div>
  `;
}

// ---------------------------------------------------------
// Correlation Matrix Card (Diversification Checker)
// ---------------------------------------------------------
function renderCorrelationSection(corr) {
  const wrap = document.getElementById("correlation-section");
  const box = document.getElementById("correlation-matrix-box");
  if (!wrap || !box) return;

  if (!corr || !Array.isArray(corr.tickers) || corr.tickers.length < 2) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");

  const tickers = corr.tickers;
  const matrix = corr.matrix || [];

  const cellStyle = (v) => {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return "background:transparent;color:var(--text-muted)";
    const n = Number(v);
    if (n >= 0.99) return "background:rgba(100,116,139,0.22);color:var(--text-muted)";
    if (n >= 0.7) return "background:rgba(239,68,68,0.34);color:#fecaca;font-weight:700";
    if (n >= 0.4) return "background:rgba(249,115,22,0.22);color:var(--text-primary)";
    if (n <= -0.3) return "background:rgba(16,185,129,0.32);color:#a7f3d0;font-weight:700";
    if (n <= 0.1) return "background:rgba(59,130,246,0.16);color:var(--text-primary)";
    return "background:transparent;color:var(--text-secondary)";
  };

  const headCells = tickers.map((t) => `<th class="py-1.5 px-1.5 text-center font-mono-num text-[10.5px] text-dim whitespace-nowrap">${esc(t)}</th>`).join("");
  const bodyRows = tickers
    .map((rowT, i) => {
      const cells = tickers
        .map((colT, j) => {
          const val = matrix[i]?.[j];
          const text = val === null || val === undefined ? "-" : Number(val).toFixed(2);
          return `<td class="py-1.5 px-1.5 text-center font-mono-num text-[10.5px] rounded" style="${cellStyle(val)}" title="${esc(rowT)} ↔ ${esc(colT)}: ${text}">${text}</td>`;
        })
        .join("");
      return `<tr><td class="py-1.5 px-2 font-mono-num text-[10.5px] font-bold text-main whitespace-nowrap">${esc(rowT)}</td>${cells}</tr>`;
    })
    .join("");

  box.innerHTML = `
    <div class="overflow-x-auto">
      <table class="w-full border-separate border-spacing-1 text-xs">
        <thead><tr><th class="text-left text-[10.5px] text-dim px-2">${corr.window_days || 90}일 상관</th>${headCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
    <div class="text-[11px] text-dim mt-2">
      <span class="text-rose-400 font-semibold">0.70 이상</span>은 같이 움직이는 편(분산 효과 낮음),
      <span class="text-emerald-400 font-semibold">음수(-)</span>는 반대 방향으로 움직여 포트폴리오 헤지(완충) 역할을 합니다.
    </div>
  `;
}

// ---------------------------------------------------------
// Section 6: Economic, Earnings & Dividend Calendar
// ---------------------------------------------------------
function renderCalendarSection(state, events) {
  const listEl = document.getElementById("calendar-list");
  const filterBox = document.getElementById("calendar-kind-filters");
  if (!listEl) return;

  const kinds = [
    { key: "all", label: "전체" },
    { key: "macro", label: "거시경제" },
    { key: "earnings", label: "실적발표" },
    { key: "dividend", label: "배당락" }
  ];

  if (filterBox) {
    filterBox.innerHTML = kinds
      .map((k) => `<button type="button" class="filter-pill ${state.calendarKind === k.key ? "active-type" : ""}" data-cal-kind="${k.key}">${k.label}</button>`)
      .join("");
    filterBox.querySelectorAll("[data-cal-kind]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.calendarKind = btn.getAttribute("data-cal-kind") || "all";
        renderCalendarSection(state, events);
      })
    );
  }

  const normalized = (events || []).map((ev) => ({
    ...ev,
    importance: normalizeImportance(ev.importance),
    kind: ev.kind || (String(ev.title || "").includes("실적") ? "earnings" : String(ev.title || "").includes("배당") ? "dividend" : "macro")
  }));

  const filtered = state.calendarKind === "all" ? normalized : normalized.filter((e) => e.kind === state.calendarKind);

  if (!filtered.length) {
    listEl.innerHTML = `<div class="text-center text-xs text-dim py-4">표시할 경제·실적 일정이 없습니다.</div>`;
    return;
  }

  const kindBadge = {
    macro: `<span class="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 text-[10px] font-bold">거시</span>`,
    earnings: `<span class="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 text-[10px] font-bold">실적</span>`,
    dividend: `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">배당</span>`
  };

  listEl.innerHTML = filtered
    .map((ev) => {
      const imp = ev.importance;
      const impCls =
        imp === "HIGH"
          ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
          : imp === "MEDIUM"
          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
          : "bg-slate-700/40 text-slate-400 border-slate-700";
      return `
        <div class="flex items-center justify-between gap-3 p-3 rounded-xl subtle-box">
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px] font-mono-num font-bold shrink-0">${esc(ev.date)}</span>
            ${kindBadge[ev.kind] || ""}
            <span class="text-xs sm:text-sm font-semibold text-main">${esc(ev.title)}</span>
          </div>
          <span class="text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full border ${impCls} shrink-0">${esc(imp)}</span>
        </div>
      `;
    })
    .join("");
}
