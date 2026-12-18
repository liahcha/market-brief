// Market Brief v4 — Main Application Controller & PWA Lifecycle
import { MarketApi } from "./api.js";
import { renderDailyBriefing, renderWatchlistChart, renderWatchlistSection } from "./components/briefing.js";
import { renderHeatmapSection, renderTradingViewHeatmap } from "./components/heatmap.js";
import { renderMonthlyComparison } from "./components/monthly.js";
import { InvestmentToolsController } from "./components/tools.js";
import { DEFAULT_WATCHLIST } from "./config.js";
import { esc, normalizeWatchlistItem, weekdayLabel } from "./utils.js";

const api = new MarketApi();

const state = {
  availableDates: [],
  allMacroByDate: {},
  monthlyReportsMap: {},
  currentDate: null,
  currentBriefing: null,
  activePage: "briefing", // "briefing" | "tools" | "portfolio"
  currentView: "daily",   // "daily" | "monthly"
  currentMonthKey: null,
  monthlyChartIndicator: "sp500",
  heatmapMode: "sectors", // "sectors" | "live"
  heatmapPeriod: "change_pct",
  macroCategory: "전체",
  calendarKind: "all",
  watchlist: DEFAULT_WATCHLIST.map(normalizeWatchlistItem),
  wlHoldingFilter: "all",
  wlTypeFilter: "all",
  wlSectorFilter: "all",
  wlSignalFilter: "all",
  wlSort: "default",
  wlSearch: "",
  selectedWatchlistTicker: "NVDA",
  isSampleMode: false,
  theme: localStorage.getItem("mb_theme") || "dark",
  marketColor: localStorage.getItem("mb_market_color") || "us"
};

const tools = new InvestmentToolsController(state);
let deferredInstallPrompt = null;

function getFallbackBriefing() {
  const el = document.getElementById("fallbackBriefingJson");
  if (!el) return null;
  try {
    return JSON.parse(el.textContent);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------
// PWA Registration & Mobile Install Helper
// ---------------------------------------------------------
function initPwaInstall() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (isStandalone) return;

  const installBtn = document.getElementById("pwa-install-btn");
  const iosModal = document.getElementById("ios-install-modal");
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn?.classList.remove("hidden");
  });

  if (isIos) {
    installBtn?.classList.remove("hidden");
  }

  installBtn?.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === "accepted") {
        installBtn.classList.add("hidden");
      }
      deferredInstallPrompt = null;
    } else if (isIos && iosModal) {
      iosModal.classList.remove("hidden");
    }
  });

  document.getElementById("close-ios-install-modal")?.addEventListener("click", () => {
    iosModal?.classList.add("hidden");
  });
  iosModal?.addEventListener("click", (e) => {
    if (e.target === iosModal) iosModal.classList.add("hidden");
  });
}

// ---------------------------------------------------------
// Preferences & Status UI
// ---------------------------------------------------------
function applyPreferences() {
  document.documentElement.setAttribute("data-theme", state.theme);
  document.documentElement.setAttribute("data-market-color", state.marketColor);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", state.theme === "dark" ? "#090d16" : "#ffffff");

  const icon = document.getElementById("theme-icon");
  if (icon) icon.className = state.theme === "dark" ? "fa-solid fa-sun text-xs" : "fa-solid fa-moon text-xs";

  const cBtn = document.getElementById("color-scheme-btn");
  if (cBtn) cBtn.textContent = state.marketColor === "kr" ? "KR 색상" : "US 색상";
}

function setStatusBadge(type, text) {
  const el = document.getElementById("db-status-badge");
  if (!el) return;
  const styles = {
    live: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
    sample: "bg-amber-500/15 text-amber-400 border-amber-500/35",
    loading: "bg-slate-800 text-slate-300 border-slate-700"
  };
  el.className = `hidden sm:inline-block text-[11px] font-bold px-2.5 py-1 rounded-full border ${styles[type] || styles.loading}`;
  el.textContent = text;
}

function showNotice(html) {
  const b = document.getElementById("notice-banner");
  const t = document.getElementById("notice-text");
  if (b && t) {
    t.innerHTML = html;
    b.classList.remove("hidden");
  }
}

function hideNotice() {
  document.getElementById("notice-banner")?.classList.add("hidden");
}

function openMobileSidebar() {
  document.getElementById("archive-sidebar")?.classList.remove("-translate-x-full");
  document.getElementById("sidebar-backdrop")?.classList.remove("hidden");
}

function closeMobileSidebar() {
  document.getElementById("archive-sidebar")?.classList.add("-translate-x-full");
  document.getElementById("sidebar-backdrop")?.classList.add("hidden");
}

// ---------------------------------------------------------
// Page & View Routing + URL Hash Sync
// ---------------------------------------------------------
function switchPage(page, { skipHash = false } = {}) {
  state.activePage = page;
  document.querySelectorAll(".nav-tab").forEach((t) => {
    const active = t.getAttribute("data-page") === page;
    t.className = active
      ? "nav-tab px-3 py-1 rounded-md text-xs font-semibold bg-blue-600 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
      : "nav-tab px-3 py-1 rounded-md text-xs font-semibold text-dim hover:text-main flex items-center gap-1.5 cursor-pointer whitespace-nowrap";
  });

  document.querySelectorAll(".mobile-nav-btn[data-page]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-page") === page);
  });

  document.getElementById("page-briefing")?.classList.toggle("hidden", page !== "briefing");
  document.getElementById("page-tools")?.classList.toggle("hidden", page !== "tools");
  document.getElementById("page-portfolio")?.classList.toggle("hidden", page !== "portfolio");

  if (page === "tools") {
    tools.render();
    if (!skipHash) history.replaceState(null, "", `#sim=${encodeURIComponent(tools.data.activeTab)}`);
  } else if (page === "briefing" && !skipHash && state.currentDate) {
    const h =
      state.currentView === "monthly" && state.currentMonthKey
        ? `#month=${encodeURIComponent(state.currentMonthKey)}`
        : `#date=${encodeURIComponent(state.currentDate)}`;
    history.replaceState(null, "", h);
  }
}

function openToolsPage({ tab, ticker } = {}) {
  if (ticker) tools.prefillFromTicker(ticker);
  if (tab) tools.data.activeTab = tab;
  switchPage("tools");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showDailyView() {
  state.currentView = "daily";
  document.getElementById("dailyBriefingView")?.classList.remove("hidden");
  document.getElementById("monthlyComparisonView")?.classList.add("hidden");
  highlightSidebar();
}

function openMonthlyReport(monthKey) {
  switchPage("briefing", { skipHash: true });
  state.currentView = "monthly";
  state.currentMonthKey = monthKey;
  document.getElementById("dailyBriefingView")?.classList.add("hidden");
  document.getElementById("monthlyComparisonView")?.classList.remove("hidden");
  document.getElementById(`monthGroupBox_${monthKey}`)?.classList.remove("collapsed");
  highlightSidebar();
  renderMonthlyComparison(state, monthKey);
  closeMobileSidebar();
  history.replaceState(null, "", `#month=${encodeURIComponent(monthKey)}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------------------------------------------------------
// Data Loading
// ---------------------------------------------------------
async function bootstrapData({ forceRefresh = false } = {}) {
  setStatusBadge("loading", "불러오는 중...");
  if (forceRefresh) api.clearCache();

  if (!api.init()) {
    activateFallback("네트워크 연결 상태를 확인해 주세요. 오프라인 미리보기를 표시합니다.");
    return;
  }

  try {
    const [watchlist, monthlyReports, archive] = await Promise.all([
      api.fetchWatchlist(),
      api.fetchMonthlyReports(),
      api.fetchArchiveIndex()
    ]);

    state.watchlist = watchlist;
    if (!state.watchlist.some((w) => w.yf_ticker === state.selectedWatchlistTicker)) {
      state.selectedWatchlistTicker = state.watchlist[0]?.yf_ticker || "NVDA";
    }
    state.monthlyReportsMap = monthlyReports;
    state.availableDates = archive.availableDates;
    state.allMacroByDate = archive.allMacroByDate;

    if (!state.availableDates.length) {
      activateFallback("등록된 시황 데이터가 없어 미리보기를 표시합니다.");
      return;
    }

    state.isSampleMode = false;
    setStatusBadge("live", `실시간 · ${state.availableDates.length}일`);
    hideNotice();

    renderArchiveSidebar(state.availableDates);

    const hash = location.hash.replace(/^#/, "");
    const params = new URLSearchParams(hash);
    const hashDate = params.get("date");
    const hashMonth = params.get("month");
    const hashSim = params.get("sim") || params.get("tools");

    const initialDate = hashDate && state.availableDates.includes(hashDate) ? hashDate : state.availableDates[0];
    await loadBriefingByDate(initialDate, { scrollTop: false });

    if (hashMonth && state.availableDates.some((d) => d.startsWith(hashMonth))) {
      openMonthlyReport(hashMonth);
    } else if (hashSim) {
      openToolsPage({ tab: hashSim === "rebalance" ? "portfolio" : hashSim });
    }
  } catch (err) {
    console.error("Data load error:", err);
    activateFallback(`시황 데이터를 불러오는 중 오류가 발생했습니다. (${esc(err.message || err)})`);
  }
}

function activateFallback(msgHtml) {
  const fb = getFallbackBriefing();
  state.isSampleMode = true;
  if (fb) {
    state.availableDates = [fb.briefing_date];
    state.allMacroByDate = { [fb.briefing_date]: fb.macro_data || [] };
    state.currentDate = fb.briefing_date;
    state.currentBriefing = fb;
  }
  setStatusBadge("sample", "미리보기");
  showNotice(msgHtml);
  renderArchiveSidebar(state.availableDates);
  if (fb) {
    renderDailyBriefing(state, { onOpenTools: openToolsPage });
  }
}

async function loadBriefingByDate(dateStr, { scrollTop = true } = {}) {
  switchPage("briefing", { skipHash: true });
  showDailyView();

  if (state.isSampleMode) {
    renderDailyBriefing(state, { onOpenTools: openToolsPage });
    return;
  }

  try {
    const data = await api.fetchBriefingByDate(dateStr);
    state.currentDate = dateStr;
    state.currentBriefing = data;
    state.heatmapMode = "sectors";
    highlightSidebar();
    renderDailyBriefing(state, { onOpenTools: openToolsPage });
    closeMobileSidebar();
    history.replaceState(null, "", `#date=${encodeURIComponent(dateStr)}`);
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error("Date load failed:", err);
    showNotice(`날짜(${esc(dateStr)}) 데이터를 불러오지 못했습니다.`);
  }
}

// ---------------------------------------------------------
// Year -> Month -> Day Archive Sidebar
// ---------------------------------------------------------
function renderArchiveSidebar(dates, filterText = "") {
  const tree = document.getElementById("archive-tree");
  const countEl = document.getElementById("archive-count");
  if (!tree) return;

  const q = filterText.trim();
  const filtered = q ? dates.filter((d) => d.includes(q)) : dates;
  if (countEl) countEl.textContent = `${filtered.length}일`;

  if (!filtered.length) {
    tree.innerHTML = `<div class="text-center text-xs text-dim py-6">일치하는 브리핑이 없습니다.</div>`;
    return;
  }

  const byYear = new Map();
  filtered.forEach((d) => {
    const y = d.slice(0, 4);
    const ym = d.slice(0, 7);
    if (!byYear.has(y)) byYear.set(y, new Map());
    const mMap = byYear.get(y);
    if (!mMap.has(ym)) mMap.set(ym, []);
    mMap.get(ym).push(d);
  });

  const years = Array.from(byYear.keys()).sort((a, b) => b.localeCompare(a));
  const latestDate = dates[0];
  let monthIdxGlobal = 0;

  tree.innerHTML = years
    .map((year, yIdx) => {
      const mMap = byYear.get(year);
      const months = Array.from(mMap.keys()).sort((a, b) => b.localeCompare(a));
      const yearDayCount = months.reduce((s, m) => s + mMap.get(m).length, 0);
      const yearCollapsed = !q && yIdx > 0 ? "collapsed" : "";

      const monthsHtml = months
        .map((ym) => {
          const [, m] = ym.split("-");
          const list = mMap.get(ym);
          const minD = list[list.length - 1].slice(5).replace("-", "/");
          const maxD = list[0].slice(5).replace("-", "/");
          const collapsed = !q && monthIdxGlobal > 0 ? "collapsed" : "";
          monthIdxGlobal += 1;

          const itemsHtml = list
            .map((d) => {
              const isToday = d === latestDate;
              return `
                <button type="button" class="date-btn" data-date="${esc(d)}">
                  <span class="flex items-center gap-1.5 truncate">
                    <i class="fa-regular fa-calendar-check text-[10px]"></i>
                    <span class="truncate font-mono-num">${esc(weekdayLabel(d))}</span>
                  </span>
                  ${
                    isToday
                      ? `<span class="px-1.5 py-0.2 rounded bg-blue-500 text-[9.5px] text-white font-bold">최신</span>`
                      : ``
                  }
                </button>
              `;
            })
            .join("");

          return `
            <div class="month-box ${collapsed}" id="monthGroupBox_${esc(ym)}" data-month="${esc(ym)}">
              <div class="flex items-center justify-between gap-1">
                <button type="button" class="month-select-btn flex-1 flex items-center gap-2 text-left py-1 px-1.5 rounded-lg hover:bg-blue-500/15 transition cursor-pointer" data-month="${esc(ym)}" title="${esc(year)}년 ${Number(m)}월 월간 비교 보기">
                  <i class="fa-solid fa-folder-open text-blue-400 text-xs shrink-0"></i>
                  <div class="leading-tight min-w-0">
                    <div class="text-xs font-bold text-main flex items-center gap-1.5">
                      <span>${esc(year)}년 ${Number(m)}월</span>
                      <span class="text-[9.5px] px-1.5 rounded bg-blue-500/20 text-blue-400 font-mono-num">${list.length}</span>
                    </div>
                    <div class="text-[10px] text-dim truncate">${esc(minD)} ~ ${esc(maxD)} · 월간비교 ↗</div>
                  </div>
                </button>
                <button type="button" class="month-chev-btn p-1.5 rounded-lg text-dim hover:text-main hover:bg-slate-700/40 transition cursor-pointer" data-toggle-month="${esc(ym)}" title="펼치기/접기">
                  <i class="fa-solid fa-chevron-down text-[10px] month-chevron transition-transform"></i>
                </button>
              </div>
              <div class="month-dates space-y-1 pl-2 border-l border-slate-700/60 ml-2 mt-1.5">${itemsHtml}</div>
            </div>
          `;
        })
        .join("");

      const showYearHeader = years.length > 1;
      return `
        <div class="year-group ${yearCollapsed} space-y-1.5" id="yearGroup_${esc(year)}">
          ${
            showYearHeader
              ? `<button type="button" class="year-group-header" data-toggle-year="${esc(year)}">
                   <span>${esc(year)}년 (${yearDayCount}일)</span>
                   <i class="fa-solid fa-chevron-down text-[10px] year-chevron transition-transform"></i>
                 </button>`
              : ""
          }
          <div class="year-months space-y-2">${monthsHtml}</div>
        </div>
      `;
    })
    .join("");

  tree.querySelectorAll("[data-toggle-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const y = btn.getAttribute("data-toggle-year");
      document.getElementById(`yearGroup_${y}`)?.classList.toggle("collapsed");
    });
  });

  tree.querySelectorAll(".month-select-btn").forEach((btn) => {
    btn.addEventListener("click", () => openMonthlyReport(btn.getAttribute("data-month")));
  });

  tree.querySelectorAll(".month-chev-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const ym = btn.getAttribute("data-toggle-month");
      document.getElementById(`monthGroupBox_${ym}`)?.classList.toggle("collapsed");
    });
  });

  tree.querySelectorAll(".date-btn").forEach((btn) => {
    btn.addEventListener("click", () => loadBriefingByDate(btn.getAttribute("data-date")));
  });

  highlightSidebar();
}

function highlightSidebar() {
  document.querySelectorAll(".month-box").forEach((box) => {
    const ym = box.getAttribute("data-month");
    box.classList.toggle("active-month", state.currentView === "monthly" && ym === state.currentMonthKey);
  });
  document.querySelectorAll(".date-btn").forEach((btn) => {
    const d = btn.getAttribute("data-date");
    btn.classList.toggle("active", state.currentView === "daily" && d === state.currentDate);
  });
}

// ---------------------------------------------------------
// Event Binding
// ---------------------------------------------------------
function stepDate(direction) {
  if (!state.currentDate || !state.availableDates.length) return;
  const idx = state.availableDates.indexOf(state.currentDate);
  if (idx < 0) return;
  const nextIdx = direction < 0 ? idx + 1 : idx - 1;
  if (nextIdx >= 0 && nextIdx < state.availableDates.length) {
    loadBriefingByDate(state.availableDates[nextIdx]);
  }
}

function bindEvents() {
  document.querySelectorAll(".nav-tab, .mobile-nav-btn[data-page]").forEach((tab) => {
    tab.addEventListener("click", () => {
      closeMobileSidebar();
      switchPage(tab.getAttribute("data-page"));
    });
  });

  document.getElementById("mobile-archive-btn")?.addEventListener("click", () => {
    const sb = document.getElementById("archive-sidebar");
    if (sb?.classList.contains("-translate-x-full")) openMobileSidebar();
    else closeMobileSidebar();
  });

  document.getElementById("back-to-briefing-btn")?.addEventListener("click", () => switchPage("briefing"));
  document.getElementById("open-simulator-from-portfolio")?.addEventListener("click", () => openToolsPage({ tab: "portfolio" }));
  document.getElementById("back-to-daily-btn")?.addEventListener("click", () => {
    showDailyView();
    if (state.currentDate) history.replaceState(null, "", `#date=${encodeURIComponent(state.currentDate)}`);
  });

  document.getElementById("nav-prev-date")?.addEventListener("click", () => stepDate(-1));
  document.getElementById("nav-next-date")?.addEventListener("click", () => stepDate(1));
  document.getElementById("nav-latest-date")?.addEventListener("click", () => {
    if (state.availableDates[0]) loadBriefingByDate(state.availableDates[0]);
  });

  // Heatmap mode switcher (2 buttons: sectors | live)
  document.querySelectorAll("#heatmap-mode-tabs .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.heatmapMode = btn.getAttribute("data-mode") || "sectors";
      renderHeatmapSection(state, {
        onSelectTicker: (ticker) => {
          state.selectedWatchlistTicker = ticker;
          state.wlHoldingFilter = "all";
          state.wlTypeFilter = "all";
          state.wlSectorFilter = "all";
          state.wlSignalFilter = "all";
          renderWatchlistSection(state, state.currentBriefing?.watchlist_comments || [], { onOpenTools: openToolsPage });
          document.getElementById("sec-watchlist")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  });

  // Watchlist search
  document.getElementById("wl-search-input")?.addEventListener("input", (e) => {
    state.wlSearch = e.target.value;
    renderWatchlistSection(state, state.currentBriefing?.watchlist_comments || [], { onOpenTools: openToolsPage });
  });

  // Theme toggle
  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("mb_theme", state.theme);
    applyPreferences();
    if (state.heatmapMode === "live") renderTradingViewHeatmap(state.theme);
    const comments = state.currentBriefing?.watchlist_comments || [];
    const sel = state.watchlist.find((w) => w.yf_ticker === state.selectedWatchlistTicker) || state.watchlist[0];
    if (sel) {
      const mc = comments.find((c) => String(c.ticker || "").toUpperCase() === sel.yf_ticker.toUpperCase());
      renderWatchlistChart({ ...sel, ...(mc || {}) }, state.theme);
    }
  });

  // US / KR color scheme toggle
  document.getElementById("color-scheme-btn")?.addEventListener("click", () => {
    state.marketColor = state.marketColor === "kr" ? "us" : "kr";
    localStorage.setItem("mb_market_color", state.marketColor);
    applyPreferences();
  });

  // Refresh data
  document.getElementById("refresh-btn")?.addEventListener("click", () => bootstrapData({ forceRefresh: true }));

  // Archive search
  document.getElementById("archive-search-input")?.addEventListener("input", (e) => {
    renderArchiveSidebar(state.availableDates, e.target.value);
  });

  // Mobile top drawer button
  document.getElementById("mobile-menu-btn")?.addEventListener("click", () => {
    const sb = document.getElementById("archive-sidebar");
    if (sb?.classList.contains("-translate-x-full")) openMobileSidebar();
    else closeMobileSidebar();
  });
  document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);
}

document.addEventListener("DOMContentLoaded", () => {
  applyPreferences();
  initPwaInstall();
  bindEvents();
  bootstrapData();
});
