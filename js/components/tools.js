// Market Brief v4 — 투자 시뮬레이터 (포트폴리오 재구성·자동 가격/섹터·위험도 분석 + 4종 계산기)
// 100% 브라우저 로컬 계산 (개인 금액/수량 서버 미전송)
import {
  DIVIDEND_PRESETS,
  FALLBACK_REF_PRICES,
  SECTOR_META,
  SIMULATOR_THEME_BUNDLES
} from "../config.js";
import { esc, fmtKrw, fmtNum, fmtPct, fmtPrice, normMacroKey } from "../utils.js";

const STORAGE_KEY = "mb_simulator_v4";

const DEFAULT_PORTFOLIO_ITEMS = [
  { ticker: "NVDA",      amountMan: 1200, shares: 0, isNew: false, targetPct: 18 },
  { ticker: "MSFT",      amountMan: 900,  shares: 0, isNew: false, targetPct: 15 },
  { ticker: "GOOGL",     amountMan: 700,  shares: 0, isNew: false, targetPct: 12 },
  { ticker: "000660.KS", amountMan: 600,  shares: 0, isNew: false, targetPct: 10 },
  { ticker: "SCHD",      amountMan: 800,  shares: 0, isNew: false, targetPct: 15 },
  { ticker: "379800.KS", amountMan: 700,  shares: 0, isNew: false, targetPct: 15 },
  { ticker: "411060.KS", amountMan: 400,  shares: 0, isNew: false, targetPct: 10 },
  { ticker: "SPCX",      amountMan: 300,  shares: 0, isNew: false, targetPct: 5 }
];

const DEFAULT_SIM_DATA = {
  activeTab: "portfolio",
  portfolio: {
    inputMode: "amount", // "amount" (만원) | "shares" (수량)
    noSellMode: true,
    extraCashMan: 500,
    items: structuredClone(DEFAULT_PORTFOLIO_ITEMS)
  },
  dca: {
    initialMan: 1000,
    monthlyMan: 150,
    annualReturn: 9.0,
    years: 15,
    inflation: 2.5,
    taxFree: false
  },
  position: {
    tickerLabel: "NVDA (엔비디아)",
    currency: "USD",
    capitalKrw: 50000000,
    riskPct: 1.5,
    entry: 125,
    stop: 112,
    target: 160
  },
  average: {
    tickerLabel: "NVDA (엔비디아)",
    currency: "USD",
    curQty: 20,
    curAvg: 150,
    addPrice: 125,
    addQty: 10,
    targetRetPct: 20,
    buyFx: 1350
  },
  dividend: {
    targetMonthlyMan: 100,
    yieldPct: 3.6,
    growthPct: 8.0,
    taxPct: 15.4,
    monthlyAddMan: 150,
    initialMan: 1000
  }
};

function loadSimState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SIM_DATA);
    const parsed = JSON.parse(raw);
    return {
      activeTab: parsed.activeTab || "portfolio",
      portfolio: {
        ...DEFAULT_SIM_DATA.portfolio,
        ...(parsed.portfolio || {}),
        items: Array.isArray(parsed.portfolio?.items) && parsed.portfolio.items.length
          ? parsed.portfolio.items
          : structuredClone(DEFAULT_PORTFOLIO_ITEMS)
      },
      dca: { ...DEFAULT_SIM_DATA.dca, ...(parsed.dca || {}) },
      position: { ...DEFAULT_SIM_DATA.position, ...(parsed.position || {}) },
      average: { ...DEFAULT_SIM_DATA.average, ...(parsed.average || {}) },
      dividend: { ...DEFAULT_SIM_DATA.dividend, ...(parsed.dividend || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_SIM_DATA);
  }
}

function saveSimState(st) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {
    // ignore quota errors
  }
}

export function getLiveUsdKrw(appState) {
  const macro = appState?.currentBriefing?.macro_data || [];
  const fx = macro.find((m) => normMacroKey(m) === "usdkrw");
  const num = Number(fx?.price);
  return Number.isFinite(num) && num > 500 ? num : 1380;
}

function fmtMan(man) {
  if (!Number.isFinite(man)) return "-";
  if (Math.abs(man) >= 10000) return `${(man / 10000).toFixed(2)}억원`;
  return `${Math.round(man).toLocaleString("ko-KR")}만원`;
}

// ---------------------------------------------------------
// Portfolio Risk & Diversification Engine
// ---------------------------------------------------------
function lookupCorrelation(corrObj, aItem, bItem) {
  if (aItem.ticker === bItem.ticker) return 1.0;

  // 1) Try actual 90-day backend correlation matrix
  if (corrObj && Array.isArray(corrObj.tickers) && Array.isArray(corrObj.matrix)) {
    const kA = aItem.ticker.replace(/\.(KS|KQ)$/i, "").toUpperCase();
    const kB = bItem.ticker.replace(/\.(KS|KQ)$/i, "").toUpperCase();
    const i = corrObj.tickers.findIndex((t) => String(t).toUpperCase() === kA);
    const j = corrObj.tickers.findIndex((t) => String(t).toUpperCase() === kB);
    if (i >= 0 && j >= 0) {
      const val = Number(corrObj.matrix[i]?.[j]);
      if (Number.isFinite(val)) return val;
    }
  }

  // 2) Sector-aware fallback correlation
  const metaA = SECTOR_META[aItem.sector] || SECTOR_META["기타"];
  const metaB = SECTOR_META[bItem.sector] || SECTOR_META["기타"];
  if (aItem.sector === "안전자산" || bItem.sector === "안전자산") {
    return aItem.sector === bItem.sector ? 0.85 : -0.05;
  }
  if (aItem.sector === bItem.sector) return 0.72;
  if (metaA.defensive && metaB.defensive) return 0.45;
  if (metaA.defensive !== metaB.defensive) return 0.25;
  return 0.42;
}

function evaluatePortfolio(enrichedRows, corrObj) {
  const active = enrichedRows.filter((r) => r.valueKrw > 0);
  const totalKrw = active.reduce((s, r) => s + r.valueKrw, 0);
  if (totalKrw <= 0) {
    return {
      totalKrw: 0,
      usdWeightPct: 0,
      portVol: 0,
      undiversifiedVol: 0,
      divBenefit: 0,
      estMdd: 0,
      hhiScore: 0,
      riskScore: 0,
      riskGrade: { level: 1, label: "데이터 없음", color: "text-dim", bg: "bg-slate-500/15 border-slate-500/30" },
      sectors: [],
      topSector: null,
      insights: []
    };
  }

  const weighted = active.map((r) => ({ ...r, w: r.valueKrw / totalKrw }));

  // Sector aggregation
  const secMap = new Map();
  weighted.forEach((r) => {
    const prev = secMap.get(r.sector) || { sector: r.sector, krw: 0, pct: 0, count: 0, color: (SECTOR_META[r.sector] || SECTOR_META["기타"]).color };
    prev.krw += r.valueKrw;
    prev.pct += r.w * 100;
    prev.count += 1;
    secMap.set(r.sector, prev);
  });
  const sectors = Array.from(secMap.values()).sort((a, b) => b.pct - a.pct);
  const topSector = sectors[0] || null;

  // Portfolio annualized volatility: sqrt(w^T * Sigma * w)
  let variance = 0;
  let undiversifiedVol = 0;
  for (let i = 0; i < weighted.length; i++) {
    const a = weighted[i];
    undiversifiedVol += a.w * a.vol;
    for (let j = 0; j < weighted.length; j++) {
      const b = weighted[j];
      const rho = lookupCorrelation(corrObj, a, b);
      variance += a.w * b.w * a.vol * b.vol * rho;
    }
  }
  const portVol = Math.sqrt(Math.max(0, variance));
  const divBenefit = Math.max(0, undiversifiedVol - portVol);

  // Weighted stress MDD adjusted by diversification ratio
  const rawMdd = weighted.reduce((s, r) => s + r.w * Math.abs(r.mdd), 0);
  const divRatio = undiversifiedVol > 0 ? portVol / undiversifiedVol : 1;
  const estMdd = -(rawMdd * (0.65 + 0.35 * divRatio));

  // Sector diversification score via Herfindahl-Hirschman Index (HHI)
  const hhi = sectors.reduce((s, sec) => s + Math.pow(sec.pct / 100, 2), 0);
  // hhi=1 (1 sector) -> 0점, hhi<=0.15 (7+ evenly spread sectors) -> 100점
  const hhiScore = Math.max(0, Math.min(100, Math.round(((1 - hhi) / 0.85) * 100)));

  // USD exposure
  const usdKrw = weighted.filter((r) => r.currency === "USD").reduce((s, r) => s + r.valueKrw, 0);
  const usdWeightPct = (usdKrw / totalKrw) * 100;

  // Composite risk score (0~100): 70% volatility + 20% concentration + 10% tail MDD
  const volComponent = Math.min(100, Math.max(0, ((portVol - 8) / 38) * 100));
  const concComponent = Math.min(100, Math.max(0, ((topSector?.pct || 0) - 20) * 1.8));
  const mddComponent = Math.min(100, Math.max(0, (Math.abs(estMdd) / 55) * 100));
  const riskScore = Math.round(Math.min(100, Math.max(5, volComponent * 0.7 + concComponent * 0.2 + mddComponent * 0.1)));

  const riskGrade =
    riskScore <= 25
      ? { level: 1, label: "1등급 · 안정형", color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/35" }
      : riskScore <= 42
      ? { level: 2, label: "2등급 · 안정추구형", color: "text-teal-400", bg: "bg-teal-500/15 border-teal-500/35" }
      : riskScore <= 58
      ? { level: 3, label: "3등급 · 위험중립형", color: "text-blue-400", bg: "bg-blue-500/15 border-blue-500/35" }
      : riskScore <= 75
      ? { level: 4, label: "4등급 · 적극투자형", color: "text-amber-400", bg: "bg-amber-500/15 border-amber-500/35" }
      : { level: 5, label: "5등급 · 공격투자형", color: "text-rose-400", bg: "bg-rose-500/15 border-rose-500/35" };

  const insights = [];
  if (topSector && topSector.pct >= 35) {
    insights.push({ tone: "warn", text: `${topSector.sector} 비중이 ${topSector.pct.toFixed(1)}%로 집중되어 있습니다. 비관련 섹터(바이오·배당·금 등) 분산 편입을 검토해 보세요.` });
  }
  const defensivePct = sectors
    .filter((s) => (SECTOR_META[s.sector] || {}).defensive)
    .reduce((sum, s) => sum + s.pct, 0);
  if (defensivePct < 15) {
    insights.push({ tone: "warn", text: `방어·안전자산(배당/헬스케어/금) 비중이 ${defensivePct.toFixed(1)}%입니다. 변동장 완충을 위해 15~25% 확보를 고려할 수 있습니다.` });
  } else {
    insights.push({ tone: "good", text: `방어·인컴 자산 비중이 ${defensivePct.toFixed(1)}%로 포트폴리오 하방 완충 역할을 하고 있습니다.` });
  }
  if (divBenefit >= 4) {
    insights.push({ tone: "good", text: `섹터 분산 효과로 포트폴리오 연 변동성이 단순 평균 대비 ${divBenefit.toFixed(1)}%p 낮아졌습니다.` });
  }
  if (usdWeightPct >= 75) {
    insights.push({ tone: "info", text: `달러(USD) 노출 비중이 ${usdWeightPct.toFixed(1)}%입니다. 하단 환율 민감도에서 원화 변동 영향을 확인하세요.` });
  }

  return {
    totalKrw,
    usdWeightPct,
    portVol,
    undiversifiedVol,
    divBenefit,
    estMdd,
    hhiScore,
    riskScore,
    riskGrade,
    sectors,
    topSector,
    insights
  };
}

function renderDonutSvg(sectors, centerTitle, centerSub) {
  if (!sectors.length) {
    return `<div class="text-center text-xs text-dim py-10">종목을 추가하면 섹터 비율 차트가 자동 생성됩니다.</div>`;
  }
  const size = 188;
  const cx = size / 2;
  const cy = size / 2;
  const r = 68;
  const strokeW = 24;
  const C = 2 * Math.PI * r;
  let offset = 0;

  const slices = sectors
    .map((sec) => {
      const len = (sec.pct / 100) * C;
      const dash = `${Math.max(1, len - 1.5).toFixed(2)} ${C.toFixed(2)}`;
      const curOffset = -offset;
      offset += len;
      return `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent"
                stroke="${sec.color}" stroke-width="${strokeW}"
                stroke-dasharray="${dash}" stroke-dashoffset="${curOffset.toFixed(2)}"
                transform="rotate(-90 ${cx} ${cy})">
          <title>${esc(sec.sector)}: ${sec.pct.toFixed(1)}%</title>
        </circle>
      `;
    })
    .join("");

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="mx-auto shrink-0">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="var(--bg-subtle)" stroke-width="${strokeW}" />
      ${slices}
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="var(--text-primary)" font-size="14" font-weight="800" font-family="JetBrains Mono, monospace">${esc(centerTitle)}</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-weight="600">${esc(centerSub)}</text>
    </svg>
  `;
}

// ---------------------------------------------------------
// Controller
// ---------------------------------------------------------
export class InvestmentToolsController {
  constructor(appState) {
    this.appState = appState;
    this.data = loadSimState();
  }

  /**
   * Find live price, sector, volatility, MDD for any ticker from current briefing + watchlist.
   */
  resolveTickerInfo(ticker) {
    const wl = this.appState?.watchlist || [];
    const comments = this.appState?.currentBriefing?.watchlist_comments || [];
    const tkUp = String(ticker || "").toUpperCase();
    const base = tkUp.split(".")[0];

    const wlItem = wl.find((w) => {
      const wt = String(w.yf_ticker || "").toUpperCase();
      return wt === tkUp || wt.split(".")[0] === base;
    });
    const mc = comments.find((c) => {
      const ct = String(c.ticker || "").toUpperCase();
      return ct === tkUp || ct.split(".")[0] === base || (wlItem && c.name === wlItem.name);
    });

    const resolvedTicker = wlItem?.yf_ticker || ticker;
    const market = wlItem?.market || (String(resolvedTicker).endsWith(".KS") || String(resolvedTicker).endsWith(".KQ") ? "KR" : "US");
    const currency = wlItem?.currency || (market === "KR" ? "KRW" : "USD");
    const sector = wlItem?.sector || mc?.sector || "기타";
    const secMeta = SECTOR_META[sector] || SECTOR_META["기타"];
    const livePrice = Number(mc?.price);
    const refPrice = FALLBACK_REF_PRICES[resolvedTicker] || FALLBACK_REF_PRICES[tkUp] || (currency === "KRW" ? 50000 : 100);
    const price = Number.isFinite(livePrice) && livePrice > 0 ? livePrice : refPrice;
    const isLivePrice = Number.isFinite(livePrice) && livePrice > 0;
    const vol = Number.isFinite(Number(mc?.vol_1y)) && Number(mc?.vol_1y) > 0 ? Number(mc.vol_1y) : secMeta.vol;
    const mdd = Number.isFinite(Number(mc?.mdd_1y)) && Number(mc?.mdd_1y) < 0 ? Number(mc.mdd_1y) : secMeta.mdd;

    return {
      ticker: resolvedTicker,
      name: wlItem?.name || mc?.name || resolvedTicker,
      sector,
      market,
      currency,
      isHolding: Boolean(wlItem?.is_holding),
      price,
      isLivePrice,
      changePct: mc?.change_pct ?? null,
      vol,
      mdd
    };
  }

  prefillFromTicker(item) {
    if (!item) return;
    const ticker = item.yf_ticker || item.ticker;
    const info = this.resolveTickerInfo(ticker);
    const price = info.price;
    const cur = info.currency;
    const label = `${info.ticker} (${info.name})`;

    // Also add to Portfolio Simulator if not already present (as '신규 편입' when non-holding)
    const exists = this.data.portfolio.items.some((x) => x.ticker.toUpperCase() === info.ticker.toUpperCase());
    if (!exists) {
      this.data.portfolio.items.push({
        ticker: info.ticker,
        amountMan: 300,
        shares: 0,
        isNew: !info.isHolding,
        targetPct: 5
      });
    }

    this.data.position.tickerLabel = label;
    this.data.position.currency = cur;
    this.data.position.entry = Number(price.toFixed(cur === "KRW" ? 0 : 2));
    this.data.position.stop = Number((price * 0.92).toFixed(cur === "KRW" ? 0 : 2));
    this.data.position.target = Number((price * 1.2).toFixed(cur === "KRW" ? 0 : 2));

    this.data.average.tickerLabel = label;
    this.data.average.currency = cur;
    this.data.average.addPrice = Number(price.toFixed(cur === "KRW" ? 0 : 2));
    this.data.average.curAvg = Number((price * 1.15).toFixed(cur === "KRW" ? 0 : 2));
    saveSimState(this.data);
  }

  openTab(tabName) {
    if (tabName) {
      this.data.activeTab = tabName;
      saveSimState(this.data);
    }
    this.render();
  }

  render() {
    const root = document.getElementById("tools-root");
    if (!root) return;

    const fx = getLiveUsdKrw(this.appState);
    const tabs = [
      { id: "portfolio", icon: "fa-solid fa-chart-pie",      label: "포트폴리오 구성 · 위험도" },
      { id: "dca",       icon: "fa-solid fa-seedling",       label: "적립식(DCA) · 복리" },
      { id: "position",  icon: "fa-solid fa-crosshairs",     label: "포지션 사이징 · 손익비" },
      { id: "average",   icon: "fa-solid fa-layer-group",    label: "물타기 · 평단가" },
      { id: "dividend",  icon: "fa-solid fa-coins",          label: "목표 배당 · 인컴" }
    ];

    const tabsHtml = tabs
      .map(
        (t) => `
        <button type="button" data-tool-tab="${t.id}"
          class="px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
            this.data.activeTab === t.id
              ? "bg-blue-600 text-white shadow-sm shadow-blue-500/30"
              : "subtle-box text-sub hover:text-main"
          }">
          <i class="${t.icon} text-[11px]"></i>
          <span>${t.label}</span>
        </button>
      `
      )
      .join("");

    root.innerHTML = `
      <div class="space-y-5">
        <header class="glass-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <i class="fa-solid fa-shield-halved mr-1"></i>내 기기에서만 안전하게 계산
              </span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-mono-num subtle-box text-sub">
                기준환율 USD/KRW: <b>${fmtNum(fx, 2)}원</b>
              </span>
            </div>
            <h1 class="text-xl sm:text-2xl font-extrabold text-main tracking-tight">투자 시뮬레이터</h1>
            <p class="text-xs sm:text-sm text-sub">
              최신 시세와 환율을 자동 연동해 신규 종목·섹터 편입 효과, 섹터 비율, 위험도(변동성·MDD), 리밸런싱을 한눈에 시뮬레이션합니다.
            </p>
          </div>
          <button type="button" id="tools-reset-btn" class="shrink-0 self-start lg:self-center px-3 py-1.5 rounded-lg subtle-box hover:border-rose-500/60 text-xs font-semibold text-dim hover:text-rose-400 transition cursor-pointer">
            <i class="fa-solid fa-rotate-left mr-1"></i>기본값 초기화
          </button>
        </header>

        <div class="flex gap-2 overflow-x-auto pb-1" id="tools-tab-bar">${tabsHtml}</div>

        <div id="tools-panel"></div>
      </div>
    `;

    root.querySelectorAll("[data-tool-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.data.activeTab = btn.getAttribute("data-tool-tab");
        saveSimState(this.data);
        this.render();
      });
    });

    document.getElementById("tools-reset-btn")?.addEventListener("click", () => {
      const keepTab = this.data.activeTab;
      this.data = structuredClone(DEFAULT_SIM_DATA);
      this.data.activeTab = keepTab;
      saveSimState(this.data);
      this.render();
    });

    const panel = document.getElementById("tools-panel");
    if (!panel) return;
    if (this.data.activeTab === "portfolio") this.renderPortfolioSimulator(panel, fx);
    else if (this.data.activeTab === "dca") this.renderDcaTool(panel);
    else if (this.data.activeTab === "position") this.renderPositionTool(panel, fx);
    else if (this.data.activeTab === "average") this.renderAverageTool(panel, fx);
    else if (this.data.activeTab === "dividend") this.renderDividendTool(panel);
  }

  // =========================================================
  // TAB 1: FLAGSHIP PORTFOLIO BUILDER & RISK SIMULATOR
  // =========================================================
  renderPortfolioSimulator(panel, fx) {
    const pf = this.data.portfolio;
    const wl = this.appState?.watchlist || [];
    const corrObj = this.appState?.currentBriefing?.ai_summary?.correlation || null;

    const holdingOpts = wl.filter((w) => w.is_holding);
    const newThemeOpts = wl.filter((w) => !w.is_holding);

    const optHtml = (list) =>
      list
        .map((w) => {
          const info = this.resolveTickerInfo(w.yf_ticker);
          return `<option value="${esc(w.yf_ticker)}">[${esc(info.sector)}] ${esc(w.name)} (${esc(w.yf_ticker)}) · ${esc(fmtPrice(info.price, info.currency))}</option>`;
        })
        .join("");

    const bundleBtns = SIMULATOR_THEME_BUNDLES.map(
      (b) => `
      <button type="button" data-theme-bundle="${b.id}"
        class="px-2.5 py-1.5 rounded-lg subtle-box hover:border-blue-500 text-[11px] font-bold text-sub hover:text-blue-400 transition cursor-pointer">
        ${esc(b.label)}
      </button>
    `
    ).join("");

    panel.innerHTML = `
      <div class="space-y-5">
        <!-- Quick Add & Theme Experiment Bar -->
        <div class="glass-card p-4 space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="text-xs font-bold text-main flex items-center gap-1.5">
              <i class="fa-solid fa-wand-magic-sparkles text-blue-400"></i>
              <span>신규 종목 · 미래 섹터 원클릭 편입 테스트 (가격·섹터·변동성 자동 연동)</span>
            </div>
            <div class="inline-flex p-0.5 rounded-lg subtle-box text-[11px]">
              <button type="button" data-pf-mode="amount" class="seg-btn ${pf.inputMode === "amount" ? "active" : ""}">금액(만원) 입력</button>
              <button type="button" data-pf-mode="shares" class="seg-btn ${pf.inputMode === "shares" ? "active" : ""}">수량(주) 입력</button>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row gap-2">
            <select id="pf-add-select" class="mb-input flex-1 text-xs font-sans">
              <option value="">종목 선택하여 포트폴리오에 추가...</option>
              <optgroup label="신규 관심 테마 (사이버보안 · 바이오 · 양자 · 전력/SMR)">${optHtml(newThemeOpts)}</optgroup>
              <optgroup label="기존 보유 종목">${optHtml(holdingOpts)}</optgroup>
            </select>
            <div class="flex gap-2 shrink-0">
              <button type="button" id="pf-add-new-btn" class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap">
                + 신규 편입 테스트
              </button>
              <button type="button" id="pf-add-base-btn" class="px-3 py-2 rounded-lg subtle-box hover:border-amber-400 text-xs font-bold text-sub hover:text-amber-300 cursor-pointer whitespace-nowrap">
                + 기존 보유로 추가
              </button>
            </div>
          </div>

          <div class="flex items-center flex-wrap gap-1.5 pt-1">
            <span class="text-[11px] text-dim font-semibold mr-1">테마 패키지:</span>
            ${bundleBtns}
          </div>
        </div>

        <!-- Live Risk & Sector Analytics Summary -->
        <div id="pf-analytics-box" class="space-y-4"></div>

        <!-- Editable Portfolio Table -->
        <div class="glass-card p-4 sm:p-5 space-y-3.5">
          <div class="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-700/50">
            <div>
              <h2 class="text-sm font-bold text-main">구성 종목 &amp; 비중 조정</h2>
              <p class="text-[11px] text-dim mt-0.5">
                <span class="text-amber-400 font-semibold">기존 보유</span>와 <span class="text-blue-400 font-semibold">신규 편입</span>을 클릭해 전환하면 편입 전/후 위험도와 섹터 변화를 즉시 비교할 수 있습니다.
              </p>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button type="button" id="pf-auto-equal" class="px-2.5 py-1 rounded-md subtle-box hover:border-blue-500 text-[11px] font-semibold text-sub cursor-pointer">목표 균등배분</button>
              <button type="button" id="pf-auto-riskparity" class="px-2.5 py-1 rounded-md subtle-box hover:border-emerald-500 text-[11px] font-semibold text-emerald-400 cursor-pointer" title="변동성이 낮은 자산에 높은 비중을 배분하는 리스크 패리티 방식">저변동 리스크패리티</button>
              <button type="button" id="pf-commit-new" class="hidden px-2.5 py-1 rounded-md bg-emerald-600/20 border border-emerald-500/40 text-[11px] font-bold text-emerald-400 cursor-pointer">신규편입 확정</button>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead>
                <tr class="text-dim border-b border-slate-700/50">
                  <th class="py-2 pr-2 whitespace-nowrap">구분</th>
                  <th class="py-2 pr-2 whitespace-nowrap">종목 · 자동 섹터</th>
                  <th class="py-2 pr-2 text-right whitespace-nowrap">연동 현재가</th>
                  <th class="py-2 pr-2 text-right whitespace-nowrap" id="pf-col-input-label">${pf.inputMode === "amount" ? "투자금액 (만원)" : "보유수량 (주)"}</th>
                  <th class="py-2 pr-2 text-right whitespace-nowrap">현재 비중</th>
                  <th class="py-2 pr-2 text-right whitespace-nowrap">목표 비중(%)</th>
                  <th class="py-2 pr-2 text-right whitespace-nowrap">연변동성</th>
                  <th class="py-2 text-center">삭제</th>
                </tr>
              </thead>
              <tbody id="pf-items-body" class="divide-y divide-slate-800/50"></tbody>
            </table>
          </div>
        </div>

        <!-- Rebalancing & FX Sensitivity -->
        <div id="pf-rebalance-box" class="space-y-4"></div>
      </div>
    `;

    const computeEnriched = () => {
      return pf.items.map((row, idx) => {
        const info = this.resolveTickerInfo(row.ticker);
        const rate = info.currency === "USD" ? fx : 1;
        const unitKrw = info.price * rate;
        let valueKrw = 0;
        let estShares = 0;
        let estAmountMan = 0;

        if (pf.inputMode === "shares") {
          estShares = Math.max(0, Number(row.shares) || 0);
          valueKrw = estShares * unitKrw;
          estAmountMan = valueKrw / 10000;
        } else {
          estAmountMan = Math.max(0, Number(row.amountMan) || 0);
          valueKrw = estAmountMan * 10000;
          estShares = unitKrw > 0 ? valueKrw / unitKrw : 0;
        }

        return {
          ...row,
          idx,
          ...info,
          unitKrw,
          valueKrw,
          estShares,
          estAmountMan
        };
      });
    };

    const renderTableRows = (enriched, totalKrw) => {
      const tbody = document.getElementById("pf-items-body");
      if (!tbody) return;
      const hasNew = enriched.some((r) => r.isNew);
      document.getElementById("pf-commit-new")?.classList.toggle("hidden", !hasNew);

      tbody.innerHTML = enriched
        .map((r) => {
          const secColor = (SECTOR_META[r.sector] || SECTOR_META["기타"]).color;
          const weightPct = totalKrw > 0 ? (r.valueKrw / totalKrw) * 100 : 0;
          const subCalc =
            pf.inputMode === "amount"
              ? `약 ${r.estShares >= 10 ? Math.round(r.estShares).toLocaleString() : r.estShares.toFixed(1)}주`
              : `${fmtMan(r.estAmountMan)}`;
          const inputVal = pf.inputMode === "amount" ? r.amountMan : r.shares;

          return `
            <tr class="${r.isNew ? "bg-blue-500/8" : ""}">
              <td class="py-2 pr-2 whitespace-nowrap">
                <button type="button" data-pf-toggle-new="${r.idx}"
                  class="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer transition ${
                    r.isNew
                      ? "bg-blue-500/20 text-blue-400 border-blue-500/40"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/35"
                  }" title="클릭하여 기존 보유 ↔ 신규 편입 전환">
                  ${r.isNew ? "신규편입" : "기존보유"}
                </button>
              </td>
              <td class="py-2 pr-2 min-w-[155px]">
                <div class="font-bold text-main flex items-center gap-1.5">
                  <span>${esc(r.name)}</span>
                  <span class="font-mono-num text-[10px] text-dim">${esc(r.ticker.replace(".KS", ""))}</span>
                </div>
                <div class="flex items-center gap-1.5 text-[10.5px] text-dim mt-0.5">
                  <span class="w-2 h-2 rounded-full inline-block shrink-0" style="background:${secColor}"></span>
                  <span>${esc(r.sector)}</span>
                </div>
              </td>
              <td class="py-2 pr-2 text-right font-mono-num whitespace-nowrap">
                <div class="text-sub font-semibold">${esc(fmtPrice(r.price, r.currency))}</div>
                <div class="text-[10px] text-dim">${r.isLivePrice ? "자동연동" : "참고가"}</div>
              </td>
              <td class="py-2 pr-2 text-right w-32">
                <input type="number" step="any" min="0" data-pf-val="${r.idx}" value="${inputVal}" class="mb-input text-xs text-right py-1" />
                <div class="text-[10px] font-mono-num text-dim mt-0.5">${esc(subCalc)}</div>
              </td>
              <td class="py-2 pr-2 text-right font-mono-num font-bold text-main whitespace-nowrap">
                ${weightPct.toFixed(1)}%
              </td>
              <td class="py-2 pr-2 text-right w-24">
                <input type="number" step="1" min="0" max="100" data-pf-target="${r.idx}" value="${r.targetPct}" class="mb-input text-xs text-right py-1" />
              </td>
              <td class="py-2 pr-2 text-right font-mono-num whitespace-nowrap">
                <span class="${r.vol >= 45 ? "text-rose-400 font-bold" : r.vol <= 20 ? "text-emerald-400" : "text-sub"}">${r.vol.toFixed(0)}%</span>
              </td>
              <td class="py-2 text-center w-9">
                <button type="button" data-pf-del="${r.idx}" class="text-dim hover:text-rose-400 p-1 cursor-pointer" title="종목 제거">
                  <i class="fa-solid fa-xmark text-xs"></i>
                </button>
              </td>
            </tr>
          `;
        })
        .join("");

      tbody.querySelectorAll("[data-pf-val]").forEach((inp) => {
        inp.addEventListener("input", () => {
          const i = Number(inp.dataset.pfVal);
          const v = Math.max(0, Number(inp.value) || 0);
          if (pf.inputMode === "amount") pf.items[i].amountMan = v;
          else pf.items[i].shares = v;
          saveSimState(this.data);
          updateAnalyticsOnly();
        });
      });

      tbody.querySelectorAll("[data-pf-target]").forEach((inp) => {
        inp.addEventListener("input", () => {
          const i = Number(inp.dataset.pfTarget);
          pf.items[i].targetPct = Math.max(0, Number(inp.value) || 0);
          saveSimState(this.data);
          updateAnalyticsOnly();
        });
      });

      tbody.querySelectorAll("[data-pf-toggle-new]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.pfToggleNew);
          pf.items[i].isNew = !pf.items[i].isNew;
          saveSimState(this.data);
          refreshAll();
        });
      });

      tbody.querySelectorAll("[data-pf-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.pfDel);
          pf.items.splice(i, 1);
          saveSimState(this.data);
          refreshAll();
        });
      });
    };

    const renderAnalyticsAndRebalance = (enriched) => {
      const after = evaluatePortfolio(enriched, corrObj);
      const baseRows = enriched.filter((r) => !r.isNew);
      const hasWhatIf = enriched.some((r) => r.isNew && r.valueKrw > 0) && baseRows.some((r) => r.valueKrw > 0);
      const before = hasWhatIf ? evaluatePortfolio(baseRows, corrObj) : null;

      const diffPill = (delta, { unit = "", lowerBetter = false, digits = 1 } = {}) => {
        if (!hasWhatIf || delta === null || Math.abs(delta) < 0.05) return "";
        const good = lowerBetter ? delta < 0 : delta > 0;
        const cls = good ? "text-emerald-400 bg-emerald-500/15" : "text-rose-400 bg-rose-500/15";
        return `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold ${cls}">${delta > 0 ? "+" : ""}${delta.toFixed(digits)}${unit}</span>`;
      };

      const baseSectorMap = new Map((before?.sectors || []).map((s) => [s.sector, s.pct]));
      const sectorBarsHtml = after.sectors
        .map((sec) => {
          const prevPct = baseSectorMap.get(sec.sector) || 0;
          const delta = hasWhatIf ? sec.pct - prevPct : 0;
          const deltaTxt =
            hasWhatIf && Math.abs(delta) >= 0.2
              ? `<span class="text-[10px] font-mono-num ${delta > 0 ? "text-blue-400" : "text-dim"}">(${delta > 0 ? "+" : ""}${delta.toFixed(1)}%p)</span>`
              : "";
          return `
            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${sec.color}"></span>
                  <span class="font-semibold text-main truncate">${esc(sec.sector)}</span>
                  <span class="text-[10.5px] text-dim">${sec.count}종목</span>
                </div>
                <div class="font-mono-num shrink-0 flex items-center gap-1.5">
                  <span class="text-[11px] text-dim">${esc(fmtMan(sec.krw / 10000))}</span>
                  <span class="font-extrabold text-main w-11 text-right">${sec.pct.toFixed(1)}%</span>
                  ${deltaTxt}
                </div>
              </div>
              <div class="w-full h-1.5 rounded-full bg-slate-800/70 overflow-hidden">
                <div class="h-full rounded-full transition-all duration-300" style="width:${Math.max(2, Math.min(100, sec.pct))}%;background:${sec.color}"></div>
              </div>
            </div>
          `;
        })
        .join("");

      const insightsHtml = after.insights
        .map((ins) => {
          const icon =
            ins.tone === "warn"
              ? `<i class="fa-solid fa-triangle-exclamation text-amber-400 mt-0.5 text-[11px] shrink-0"></i>`
              : ins.tone === "good"
              ? `<i class="fa-solid fa-circle-check text-emerald-400 mt-0.5 text-[11px] shrink-0"></i>`
              : `<i class="fa-solid fa-circle-info text-blue-400 mt-0.5 text-[11px] shrink-0"></i>`;
          return `<div class="flex items-start gap-2 text-xs text-sub">${icon}<span>${esc(ins.text)}</span></div>`;
        })
        .join("");

      const analyticsBox = document.getElementById("pf-analytics-box");
      if (analyticsBox) {
        analyticsBox.innerHTML = `
          ${
            hasWhatIf
              ? `<div class="rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 py-2.5 text-xs text-main flex items-center justify-between flex-wrap gap-2">
                   <span><i class="fa-solid fa-flask text-blue-400 mr-1.5"></i><b>신규 편입 시뮬레이션 활성</b> — 기존 ${esc(fmtMan(before.totalKrw / 10000))} → 변경 후 <b>${esc(fmtMan(after.totalKrw / 10000))}</b> (+${esc(fmtMan((after.totalKrw - before.totalKrw) / 10000))})</span>
                   <span class="text-[11px] text-blue-300 font-semibold">변화량 배지가 자동 표시됩니다</span>
                 </div>`
              : ""
          }

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- Left: Risk Score & KPIs -->
            <div class="lg:col-span-7 glass-card p-5 space-y-4">
              <div class="flex items-center justify-between flex-wrap gap-2">
                <div class="flex items-center gap-2">
                  <i class="fa-solid fa-shield-halved text-blue-400"></i>
                  <h3 class="text-sm font-bold text-main">포트폴리오 위험도 진단</h3>
                </div>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${after.riskGrade.bg} ${after.riskGrade.color}">
                  ${esc(after.riskGrade.label)}
                </span>
              </div>

              <!-- Risk Meter -->
              <div class="space-y-1.5">
                <div class="flex items-baseline justify-between">
                  <div class="flex items-center gap-2">
                    <span class="font-mono-num text-2xl font-extrabold text-main">${after.riskScore}<span class="text-xs text-dim font-normal"> / 100</span></span>
                    ${before ? diffPill(after.riskScore - before.riskScore, { unit: "점", lowerBetter: true, digits: 0 }) : ""}
                  </div>
                  <span class="text-[11px] text-dim">낮을수록 안정 · 높을수록 공격적</span>
                </div>
                <div class="relative w-full h-2.5 rounded-full overflow-hidden bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500">
                  <div class="absolute top-0 bottom-0 w-1.5 bg-white shadow ring-2 ring-slate-950 rounded-full transition-all duration-300" style="left:calc(${Math.max(2, Math.min(98, after.riskScore))}% - 3px)"></div>
                </div>
                <div class="flex justify-between text-[10px] text-dim font-semibold">
                  <span>안정형</span><span>안정추구</span><span>위험중립</span><span>적극투자</span><span>공격투자</span>
                </div>
              </div>

              <!-- 4 Key Risk/Portfolio Metrics -->
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div class="subtle-box rounded-xl p-3">
                  <div class="text-[10.5px] text-dim">예상 연 변동성</div>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="text-base font-extrabold font-mono-num text-main">${after.portVol.toFixed(1)}%</span>
                    ${before ? diffPill(after.portVol - before.portVol, { unit: "%p", lowerBetter: true }) : ""}
                  </div>
                  <div class="text-[10px] text-emerald-400 font-mono-num">분산효과 -${after.divBenefit.toFixed(1)}%p</div>
                </div>

                <div class="subtle-box rounded-xl p-3">
                  <div class="text-[10.5px] text-dim">추정 최대낙폭(MDD)</div>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="text-base font-extrabold font-mono-num text-down">${after.estMdd.toFixed(1)}%</span>
                    ${before ? diffPill(after.estMdd - before.estMdd, { unit: "%p", lowerBetter: false }) : ""}
                  </div>
                  <div class="text-[10px] text-dim">위기 시 스트레스 추정</div>
                </div>

                <div class="subtle-box rounded-xl p-3">
                  <div class="text-[10.5px] text-dim">섹터 분산도 점수</div>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="text-base font-extrabold font-mono-num text-blue-400">${after.hhiScore}점</span>
                    ${before ? diffPill(after.hhiScore - before.hhiScore, { unit: "점", lowerBetter: false, digits: 0 }) : ""}
                  </div>
                  <div class="text-[10px] text-dim">${after.sectors.length}개 섹터 분산</div>
                </div>

                <div class="subtle-box rounded-xl p-3">
                  <div class="text-[10.5px] text-dim">달러(USD) 비중</div>
                  <div class="text-base font-extrabold font-mono-num text-main mt-0.5">${after.usdWeightPct.toFixed(1)}%</div>
                  <div class="text-[10px] text-dim">원화 ${(100 - after.usdWeightPct).toFixed(1)}%</div>
                </div>
              </div>

              ${insightsHtml ? `<div class="pt-2 border-t border-slate-700/40 space-y-1.5">${insightsHtml}</div>` : ""}
            </div>

            <!-- Right: Auto Sector Allocation Donut & Breakdown -->
            <div class="lg:col-span-5 glass-card p-5 space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-bold text-main">섹터 비율 (자동 계산)</h3>
                <span class="text-xs font-mono-num text-dim">총 ${esc(fmtMan(after.totalKrw / 10000))}</span>
              </div>
              ${renderDonutSvg(after.sectors, fmtMan(after.totalKrw / 10000), `${after.sectors.length}개 섹터`)}
              <div class="space-y-2 max-h-[210px] overflow-y-auto pr-1">${sectorBarsHtml}</div>
            </div>
          </div>
        `;
      }

      // Render Rebalancing + FX Sensitivity Box
      const rebBox = document.getElementById("pf-rebalance-box");
      if (rebBox) {
        const targetSum = enriched.reduce((s, r) => s + (Number(r.targetPct) || 0), 0);
        const extraKrw = pf.noSellMode ? (Number(pf.extraCashMan) || 0) * 10000 : 0;
        const totalAfterKrw = after.totalKrw + extraKrw;

        const gaps = enriched.map((r) => {
          const curPct = after.totalKrw > 0 ? (r.valueKrw / after.totalKrw) * 100 : 0;
          const normTarget = targetSum > 0 ? (Number(r.targetPct) || 0) / targetSum : 0;
          const idealKrw = totalAfterKrw * normTarget;
          return { ...r, curPct, idealKrw, rawDiffKrw: idealKrw - r.valueKrw };
        });

        let actions = gaps;
        if (pf.noSellMode) {
          const posGaps = gaps.map((g) => Math.max(0, g.rawDiffKrw));
          const sumPos = posGaps.reduce((a, b) => a + b, 0);
          actions = gaps.map((g, i) => ({
            ...g,
            tradeKrw: sumPos > 0 ? (posGaps[i] / sumPos) * extraKrw : 0
          }));
        } else {
          actions = gaps.map((g) => ({ ...g, tradeKrw: g.rawDiffKrw }));
        }

        const totalUsdNative = enriched
          .filter((r) => r.currency === "USD")
          .reduce((s, r) => s + r.valueKrw / fx, 0);

        const fxCards = [-100, -50, 0, 50, 100]
          .map((d) => {
            const simFx = fx + d;
            const diffKrw = totalUsdNative * d;
            const pct = after.totalKrw > 0 ? (diffKrw / after.totalKrw) * 100 : 0;
            return `
              <div class="subtle-box rounded-xl p-2.5 text-center ${d === 0 ? "border-blue-500/60 bg-blue-500/10" : ""}">
                <div class="text-[10.5px] font-mono-num text-dim">${d === 0 ? "현재 환율" : `${d > 0 ? "+" : ""}${d}원`}</div>
                <div class="text-xs sm:text-sm font-extrabold font-mono-num text-main mt-0.5">${fmtNum(simFx, 1)}원</div>
                <div class="text-[11px] font-bold font-mono-num mt-0.5 ${diffKrw > 0 ? "text-up" : diffKrw < 0 ? "text-down" : "text-dim"}">
                  ${d === 0 ? "기준" : `${diffKrw >= 0 ? "+" : ""}${fmtMan(diffKrw / 10000)}`}
                </div>
                <div class="text-[10px] font-mono-num text-dim">${d === 0 ? esc(fmtMan(after.totalKrw / 10000)) : fmtPct(pct, 2)}</div>
              </div>
            `;
          })
          .join("");

        rebBox.innerHTML = `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div class="lg:col-span-7 glass-card p-5 space-y-3">
              <div class="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 class="text-sm font-bold text-main">리밸런싱 매매 가이드</h3>
                  <span class="text-[11px] ${Math.abs(targetSum - 100) <= 0.1 ? "text-emerald-400" : "text-amber-400"} font-semibold">
                    목표 비중 합계: ${targetSum.toFixed(1)}% ${Math.abs(targetSum - 100) > 0.1 ? "(자동 정규화 적용)" : ""}
                  </span>
                </div>
                <label class="flex items-center gap-1.5 text-xs text-sub cursor-pointer">
                  <input id="pf-nosell-chk" type="checkbox" ${pf.noSellMode ? "checked" : ""} />
                  <span>무매도 추가현금 배분</span>
                </label>
              </div>

              <div id="pf-extra-cash-wrap" class="flex items-center gap-2.5 flex-wrap ${pf.noSellMode ? "" : "hidden"}">
                <label class="text-xs font-semibold text-sub">신규 투입 현금 (만원):</label>
                <input id="pf-extra-cash-inp" type="number" step="50" min="0" value="${pf.extraCashMan}" class="mb-input max-w-[140px] py-1 text-xs" />
                <span class="text-[11px] text-dim">기존 종목을 팔지 않고 부족한 비중 종목만 매수</span>
              </div>

              <div class="overflow-x-auto subtle-box rounded-xl max-h-[240px]">
                <table class="w-full text-xs text-left">
                  <thead class="sticky top-0 subtle-box">
                    <tr class="border-b border-slate-700/50 text-dim">
                      <th class="py-2 px-3">종목</th>
                      <th class="py-2 px-3 text-right">현재 → 목표</th>
                      <th class="py-2 px-3 text-right">권장 매매</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-800/50 font-mono-num">
                    ${actions
                      .filter((a) => Math.abs(a.tradeKrw) >= 10000)
                      .sort((a, b) => b.tradeKrw - a.tradeKrw)
                      .map((a) => {
                        const isBuy = a.tradeKrw > 0;
                        const sh = a.unitKrw > 0 ? Math.abs(a.tradeKrw) / a.unitKrw : 0;
                        return `
                          <tr>
                            <td class="py-2 px-3 font-sans font-semibold text-main">${esc(a.name)}</td>
                            <td class="py-2 px-3 text-right text-dim">${a.curPct.toFixed(1)}% → <b class="text-main">${Number(a.targetPct).toFixed(0)}%</b></td>
                            <td class="py-2 px-3 text-right font-bold ${isBuy ? "text-up" : "text-down"}">
                              ${isBuy ? "매수" : "매도"} ${esc(fmtMan(Math.abs(a.tradeKrw) / 10000))}
                              <span class="text-[10px] text-dim font-normal">(약 ${sh >= 10 ? Math.round(sh) : sh.toFixed(1)}주)</span>
                            </td>
                          </tr>
                        `;
                      })
                      .join("") || `<tr><td colspan="3" class="py-5 text-center text-dim">목표 비중과 현재 비중이 일치합니다.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="lg:col-span-5 glass-card p-5 space-y-3">
              <div class="flex items-center justify-between flex-wrap gap-1">
                <h3 class="text-sm font-bold text-main">환율 민감도 시뮬레이션</h3>
                <span class="text-[11px] font-mono-num text-dim">USD ${esc(fmtPrice(totalUsdNative, "USD"))}</span>
              </div>
              <p class="text-[11px] text-dim">원/달러 환율이 변동할 때 전체 포트폴리오의 원화 평가액 변화를 보여줍니다.</p>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${fxCards}</div>
            </div>
          </div>
        `;

        document.getElementById("pf-nosell-chk")?.addEventListener("change", (e) => {
          pf.noSellMode = Boolean(e.target.checked);
          saveSimState(this.data);
          renderAnalyticsAndRebalance(computeEnriched());
        });
        document.getElementById("pf-extra-cash-inp")?.addEventListener("input", (e) => {
          pf.extraCashMan = Math.max(0, Number(e.target.value) || 0);
          saveSimState(this.data);
          renderAnalyticsAndRebalance(computeEnriched());
        });
      }
    };

    const updateAnalyticsOnly = () => {
      const enriched = computeEnriched();
      const total = enriched.reduce((s, r) => s + r.valueKrw, 0);
      // Update weight column text smoothly without losing focus
      const rows = document.querySelectorAll("#pf-items-body tr");
      enriched.forEach((r, idx) => {
        const tdWeight = rows[idx]?.children[4];
        if (tdWeight) tdWeight.textContent = `${total > 0 ? ((r.valueKrw / total) * 100).toFixed(1) : "0.0"}%`;
      });
      renderAnalyticsAndRebalance(enriched);
    };

    const refreshAll = () => {
      const enriched = computeEnriched();
      const total = enriched.reduce((s, r) => s + r.valueKrw, 0);
      renderTableRows(enriched, total);
      renderAnalyticsAndRebalance(enriched);
    };

    // Input mode switcher (금액 vs 수량)
    panel.querySelectorAll("[data-pf-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.getAttribute("data-pf-mode");
        if (nextMode === pf.inputMode) return;
        const enriched = computeEnriched();
        // Convert existing values cleanly when switching mode
        pf.items = pf.items.map((row, idx) => ({
          ...row,
          shares: nextMode === "shares" ? Number(enriched[idx].estShares.toFixed(1)) : row.shares,
          amountMan: nextMode === "amount" ? Math.round(enriched[idx].estAmountMan) : row.amountMan
        }));
        pf.inputMode = nextMode;
        saveSimState(this.data);
        this.renderPortfolioSimulator(panel, fx);
      });
    });

    // Add single stock button
    const addSelectedStock = (asNew) => {
      const sel = document.getElementById("pf-add-select");
      const tk = sel?.value;
      if (!tk) return;
      const existing = pf.items.find((x) => x.ticker.toUpperCase() === tk.toUpperCase());
      if (existing) {
        existing.isNew = asNew;
        if (pf.inputMode === "amount") existing.amountMan = (Number(existing.amountMan) || 0) + 200;
        else existing.shares = (Number(existing.shares) || 0) + 5;
      } else {
        const info = this.resolveTickerInfo(tk);
        const unitKrw = info.price * (info.currency === "USD" ? fx : 1);
        pf.items.push({
          ticker: info.ticker,
          amountMan: 300,
          shares: unitKrw > 0 ? Number(((300 * 10000) / unitKrw).toFixed(1)) : 1,
          isNew: asNew,
          targetPct: 5
        });
      }
      if (sel) sel.value = "";
      saveSimState(this.data);
      refreshAll();
    };

    document.getElementById("pf-add-new-btn")?.addEventListener("click", () => addSelectedStock(true));
    document.getElementById("pf-add-base-btn")?.addEventListener("click", () => addSelectedStock(false));

    // One-click theme bundles
    panel.querySelectorAll("[data-theme-bundle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bundle = SIMULATOR_THEME_BUNDLES.find((b) => b.id === btn.dataset.themeBundle);
        if (!bundle) return;
        bundle.tickers.forEach((tk) => {
          const exists = pf.items.some((x) => x.ticker.toUpperCase() === tk.toUpperCase());
          if (!exists) {
            const info = this.resolveTickerInfo(tk);
            const unitKrw = info.price * (info.currency === "USD" ? fx : 1);
            pf.items.push({
              ticker: info.ticker,
              amountMan: bundle.amountMan,
              shares: unitKrw > 0 ? Number(((bundle.amountMan * 10000) / unitKrw).toFixed(1)) : 1,
              isNew: true,
              targetPct: 5
            });
          }
        });
        saveSimState(this.data);
        refreshAll();
      });
    });

    // Equal weight & Risk parity target weight helpers
    document.getElementById("pf-auto-equal")?.addEventListener("click", () => {
      if (!pf.items.length) return;
      const each = Math.floor(100 / pf.items.length);
      let rem = 100 - each * pf.items.length;
      pf.items.forEach((it) => {
        it.targetPct = each + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      });
      saveSimState(this.data);
      refreshAll();
    });

    document.getElementById("pf-auto-riskparity")?.addEventListener("click", () => {
      if (!pf.items.length) return;
      const invVols = pf.items.map((it) => 1 / Math.max(8, this.resolveTickerInfo(it.ticker).vol));
      const sumInv = invVols.reduce((a, b) => a + b, 0);
      pf.items.forEach((it, idx) => {
        it.targetPct = Math.max(1, Math.round((invVols[idx] / sumInv) * 100));
      });
      saveSimState(this.data);
      refreshAll();
    });

    document.getElementById("pf-commit-new")?.addEventListener("click", () => {
      pf.items.forEach((it) => { it.isNew = false; });
      saveSimState(this.data);
      refreshAll();
    });

    refreshAll();
  }

  // =========================================================
  // Helper Picker for Single-Stock Calculators
  // =========================================================
  renderWatchlistPicker(selectId) {
    const wl = this.appState?.watchlist || [];
    const opts = wl
      .map((w) => {
        const info = this.resolveTickerInfo(w.yf_ticker);
        const tag = w.is_holding ? "[보유] " : "[관심] ";
        return `<option value="${esc(w.yf_ticker)}" data-price="${info.price}" data-currency="${esc(info.currency)}" data-label="${esc(w.yf_ticker)} (${esc(w.name)})">${tag}${esc(w.name)} (${esc(w.yf_ticker)}) · ${esc(fmtPrice(info.price, info.currency))}</option>`;
      })
      .join("");
    return `
      <select id="${selectId}" class="mb-input text-xs font-sans">
        <option value="">종목 선택 시 현재가 자동 입력...</option>
        ${opts}
      </select>
    `;
  }

  // =========================================================
  // TAB 2: DCA & Compound Growth Simulator
  // =========================================================
  renderDcaTool(panel) {
    const d = this.data.dca;

    panel.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-4 glass-card p-5 space-y-3.5">
          <h2 class="text-sm font-bold text-main pb-2 border-b border-slate-700/50">장기 적립식 조건</h2>
          <div>
            <label class="mb-label">초기 투자금 (만원)</label>
            <input id="dca-init" type="number" step="100" min="0" value="${d.initialMan}" class="mb-input" />
          </div>
          <div>
            <label class="mb-label">매월 적립금 (만원)</label>
            <input id="dca-monthly" type="number" step="10" min="0" value="${d.monthlyMan}" class="mb-input" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">연 기대수익률 (%)</label>
              <input id="dca-rate" type="number" step="0.5" min="0" max="40" value="${d.annualReturn}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">투자 기간 (년)</label>
              <input id="dca-years" type="number" step="1" min="1" max="40" value="${d.years}" class="mb-input" />
            </div>
          </div>
          <div>
            <label class="mb-label">연 물가상승률 (실질가치, %)</label>
            <input id="dca-infl" type="number" step="0.1" min="0" max="15" value="${d.inflation}" class="mb-input" />
          </div>
          <label class="flex items-center gap-2 text-xs text-sub cursor-pointer pt-1">
            <input id="dca-taxfree" type="checkbox" ${d.taxFree ? "checked" : ""} />
            <span>ISA / 연금저축 비과세·과세이연 적용</span>
          </label>
        </div>

        <div class="lg:col-span-8 glass-card p-5 space-y-4" id="dca-result-box"></div>
      </div>
    `;

    const simulate = (initMan, monthlyMan, ratePct, years, inflPct, taxFree) => {
      const r = ratePct / 100 / 12;
      let balance = initMan;
      let principal = initMan;
      const yearly = [{ year: 0, principal: initMan, balance: initMan }];
      for (let y = 1; y <= years; y++) {
        for (let m = 0; m < 12; m++) {
          balance = balance * (1 + r) + monthlyMan;
          principal += monthlyMan;
        }
        yearly.push({ year: y, principal, balance });
      }
      const grossGain = Math.max(0, balance - principal);
      const tax = taxFree ? 0 : grossGain * 0.154;
      const netBalance = balance - tax;
      const realBalance = netBalance / Math.pow(1 + inflPct / 100, years);
      return { principal, grossBalance: balance, netBalance, netGain: netBalance - principal, realBalance, yearly };
    };

    const calc = () => {
      const initMan = Math.max(0, Number(document.getElementById("dca-init").value) || 0);
      const monthlyMan = Math.max(0, Number(document.getElementById("dca-monthly").value) || 0);
      const ratePct = Math.max(0, Number(document.getElementById("dca-rate").value) || 0);
      const years = Math.max(1, Math.min(40, Math.round(Number(document.getElementById("dca-years").value) || 10)));
      const inflPct = Math.max(0, Number(document.getElementById("dca-infl").value) || 0);
      const taxFree = Boolean(document.getElementById("dca-taxfree").checked);

      Object.assign(d, { initialMan: initMan, monthlyMan, annualReturn: ratePct, years, inflation: inflPct, taxFree });
      saveSimState(this.data);

      const base = simulate(initMan, monthlyMan, ratePct, years, inflPct, taxFree);
      const cons = simulate(initMan, monthlyMan, Math.max(1, ratePct - 2), years, inflPct, taxFree);
      const aggr = simulate(initMan, monthlyMan, ratePct + 2, years, inflPct, taxFree);
      const mult = base.principal > 0 ? base.netBalance / base.principal : 1;

      const maxVal = Math.max(...base.yearly.map((y) => y.balance), 1);
      const W = 680, H = 190, padL = 16, padR = 16, padT = 18, padB = 26;
      const plotW = W - padL - padR, plotH = H - padT - padB;
      const bars = base.yearly.slice(1);
      const barW = Math.max(8, Math.min(30, plotW / bars.length - 4));
      const gap = bars.length > 1 ? (plotW - barW * bars.length) / (bars.length - 1) : 0;

      const barsSvg = bars
        .map((row, idx) => {
          const x = padL + idx * (barW + gap);
          const totalH = (row.balance / maxVal) * plotH;
          const prinH = (row.principal / maxVal) * plotH;
          const gainH = Math.max(0, totalH - prinH);
          const showYear = bars.length <= 15 || row.year === 1 || row.year === years || row.year % 5 === 0;
          return `
            <g>
              <rect x="${x.toFixed(1)}" y="${(padT + plotH - totalH).toFixed(1)}" width="${barW.toFixed(1)}" height="${gainH.toFixed(1)}" rx="2" fill="#34d399" opacity="0.85">
                <title>${row.year}년차: 총 ${fmtMan(row.balance)}</title>
              </rect>
              <rect x="${x.toFixed(1)}" y="${(padT + plotH - prinH).toFixed(1)}" width="${barW.toFixed(1)}" height="${prinH.toFixed(1)}" rx="2" fill="#3b82f6" opacity="0.85" />
              ${showYear ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-family="JetBrains Mono, monospace">${row.year}년</text>` : ""}
            </g>
          `;
        })
        .join("");

      const box = document.getElementById("dca-result-box");
      box.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">${years}년 후 세후 자산</div>
            <div class="text-lg font-extrabold font-mono-num text-up mt-0.5">${esc(fmtMan(base.netBalance))}</div>
            <div class="text-[10.5px] text-dim font-mono-num">원금 대비 ${mult.toFixed(2)}배</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">총 납입 원금</div>
            <div class="text-lg font-extrabold font-mono-num text-blue-400 mt-0.5">${esc(fmtMan(base.principal))}</div>
            <div class="text-[10.5px] text-dim">초기 + 월 적립</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">세후 복리 순수익</div>
            <div class="text-lg font-extrabold font-mono-num text-main mt-0.5">+${esc(fmtMan(base.netGain))}</div>
            <div class="text-[10.5px] text-dim">${taxFree ? "비과세 적용" : "세금 15.4% 차감"}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">현재가치 환산</div>
            <div class="text-lg font-extrabold font-mono-num text-amber-400 mt-0.5">${esc(fmtMan(base.realBalance))}</div>
            <div class="text-[10.5px] text-dim">물가 연 ${inflPct}% 반영</div>
          </div>
        </div>

        <div class="subtle-box rounded-xl p-3 space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-dim">
            <span class="font-bold text-sub">연도별 자산 성장</span>
            <div class="flex items-center gap-3">
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-blue-500 inline-block"></span>원금</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block"></span>복리수익</span>
            </div>
          </div>
          <div class="overflow-x-auto">
            <svg viewBox="0 0 ${W} ${H}" class="w-full h-[190px] min-w-[420px]">${barsSvg}</svg>
          </div>
        </div>

        <div class="overflow-x-auto subtle-box rounded-xl">
          <table class="w-full text-xs text-left">
            <thead>
              <tr class="border-b border-slate-700/50 text-dim">
                <th class="py-2 px-3">시나리오</th>
                <th class="py-2 px-3 text-right">연 수익률</th>
                <th class="py-2 px-3 text-right">세후 최종 자산</th>
                <th class="py-2 px-3 text-right">현재가치 환산</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/50 font-mono-num">
              ${[
                { name: "보수적 (-2%p)", r: Math.max(1, ratePct - 2), res: cons },
                { name: "기준 시나리오", r: ratePct, res: base, highlight: true },
                { name: "공격적 (+2%p)", r: ratePct + 2, res: aggr }
              ]
                .map(
                  (s) => `
                <tr class="${s.highlight ? "bg-blue-500/10" : ""}">
                  <td class="py-2 px-3 font-sans font-bold text-main">${s.name}</td>
                  <td class="py-2 px-3 text-right text-sub">${s.r.toFixed(1)}%</td>
                  <td class="py-2 px-3 text-right font-bold text-up">${esc(fmtMan(s.res.netBalance))}</td>
                  <td class="py-2 px-3 text-right text-amber-400">${esc(fmtMan(s.res.realBalance))}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    };

    ["dca-init", "dca-monthly", "dca-rate", "dca-years", "dca-infl", "dca-taxfree"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", calc);
      document.getElementById(id)?.addEventListener("change", calc);
    });
    calc();
  }

  // =========================================================
  // TAB 3: Position Sizing & Risk-Reward Calculator
  // =========================================================
  renderPositionTool(panel, fx) {
    const p = this.data.position;

    panel.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-5 glass-card p-5 space-y-3.5">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/50">
            <h2 class="text-sm font-bold text-main">매매 계획 입력</h2>
            <span class="text-[11px] font-mono-num text-blue-400 font-bold" id="pos-ticker-badge">${esc(p.tickerLabel)}</span>
          </div>

          <div>
            <label class="mb-label">종목 빠른 선택 (현재가 자동 반영)</label>
            ${this.renderWatchlistPicker("pos-wl-picker")}
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">거래 통화</label>
              <select id="pos-currency" class="mb-input">
                <option value="USD" ${p.currency === "USD" ? "selected" : ""}>USD ($)</option>
                <option value="KRW" ${p.currency === "KRW" ? "selected" : ""}>KRW (원)</option>
              </select>
            </div>
            <div>
              <label class="mb-label">1회 허용 리스크 (%)</label>
              <input id="pos-risk" type="number" step="0.1" min="0.1" max="20" value="${p.riskPct}" class="mb-input" />
            </div>
          </div>

          <div>
            <label class="mb-label">총 투자 시드 (원화, KRW)</label>
            <input id="pos-capital" type="number" step="1000000" min="100000" value="${p.capitalKrw}" class="mb-input" />
          </div>

          <div class="grid grid-cols-3 gap-2.5">
            <div>
              <label class="mb-label">진입가</label>
              <input id="pos-entry" type="number" step="any" value="${p.entry}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">손절가</label>
              <input id="pos-stop" type="number" step="any" value="${p.stop}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">목표가</label>
              <input id="pos-target" type="number" step="any" value="${p.target}" class="mb-input" />
            </div>
          </div>
        </div>

        <div class="lg:col-span-7 glass-card p-5 space-y-4" id="pos-result-box"></div>
      </div>
    `;

    const calc = () => {
      const cap = Number(document.getElementById("pos-capital").value) || 0;
      const riskPct = Number(document.getElementById("pos-risk").value) || 0;
      const cur = document.getElementById("pos-currency").value;
      const entry = Number(document.getElementById("pos-entry").value) || 0;
      const stop = Number(document.getElementById("pos-stop").value) || 0;
      const target = Number(document.getElementById("pos-target").value) || 0;

      Object.assign(p, { capitalKrw: cap, riskPct, currency: cur, entry, stop, target });
      saveSimState(this.data);

      const box = document.getElementById("pos-result-box");
      const riskPerShare = entry - stop;
      const rewardPerShare = target - entry;
      if (entry <= 0 || stop <= 0 || riskPerShare <= 0) {
        box.innerHTML = `<div class="text-xs text-amber-400 py-10 text-center">진입가는 손절가보다 높아야 합니다.</div>`;
        return;
      }

      const maxLossKrw = cap * (riskPct / 100);
      const rate = cur === "USD" ? fx : 1;
      const qty = Math.floor(maxLossKrw / (riskPerShare * rate));
      const investNative = qty * entry;
      const investKrw = investNative * rate;
      const weightPct = cap > 0 ? (investKrw / cap) * 100 : 0;
      const actualLossKrw = qty * riskPerShare * rate;
      const expectedGainKrw = qty * Math.max(0, rewardPerShare) * rate;
      const rr = rewardPerShare > 0 ? rewardPerShare / riskPerShare : 0;
      const breakevenWin = rr > 0 ? (1 / (1 + rr)) * 100 : 100;
      const stopPct = ((stop - entry) / entry) * 100;
      const targetPct = ((target - entry) / entry) * 100;
      const totalRange = Math.max(target, entry) - stop || 1;
      const entryPos = Math.max(5, Math.min(95, ((entry - stop) / totalRange) * 100));

      box.innerHTML = `
        <div class="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-700/50">
          <h3 class="text-sm font-bold text-main">적정 포지션 산출 결과</h3>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${rr >= 2 ? "bg-emerald-500/15 text-emerald-400" : rr >= 1.5 ? "bg-amber-500/15 text-amber-400" : "bg-rose-500/15 text-rose-400"}">
            손익비 1 : ${rr.toFixed(2)}
          </span>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">권장 매수 수량</div>
            <div class="text-xl font-extrabold font-mono-num text-blue-400 mt-0.5">${qty.toLocaleString()}주</div>
            <div class="text-[10.5px] text-dim font-mono-num">시드 비중 ${weightPct.toFixed(1)}%</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">필요 투입 금액</div>
            <div class="text-lg font-extrabold font-mono-num text-main mt-0.5">${esc(fmtKrw(investKrw))}</div>
            ${cur === "USD" ? `<div class="text-[10.5px] text-dim font-mono-num">${esc(fmtPrice(investNative, "USD"))}</div>` : ""}
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">손익분기 최소 승률</div>
            <div class="text-xl font-extrabold font-mono-num text-main mt-0.5">${breakevenWin.toFixed(1)}%</div>
            <div class="text-[10.5px] text-dim">이 승률 초과 시 기대값 (+)</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">손절 시 예상 손실</div>
            <div class="text-base font-extrabold font-mono-num text-down mt-0.5">-${esc(fmtKrw(actualLossKrw))}</div>
            <div class="text-[10.5px] text-dim font-mono-num">${fmtPct(stopPct, 1)}</div>
          </div>
          <div class="subtle-box rounded-xl p-3 sm:col-span-2">
            <div class="text-[11px] text-dim">목표가 도달 시 기대 수익</div>
            <div class="text-base font-extrabold font-mono-num text-up mt-0.5">+${esc(fmtKrw(expectedGainKrw))} (${fmtPct(targetPct, 1)})</div>
          </div>
        </div>

        <div class="subtle-box rounded-xl p-3.5 space-y-2">
          <div class="flex justify-between text-[11px] font-mono-num">
            <span class="text-down font-bold">손절 ${esc(fmtPrice(stop, cur))}</span>
            <span class="text-blue-400 font-bold">진입 ${esc(fmtPrice(entry, cur))}</span>
            <span class="text-up font-bold">목표 ${esc(fmtPrice(target, cur))}</span>
          </div>
          <div class="relative w-full h-3 rounded-full overflow-hidden flex">
            <div class="h-full bg-rose-500/60" style="width:${entryPos}%"></div>
            <div class="h-full bg-emerald-500/60" style="width:${100 - entryPos}%"></div>
          </div>
        </div>
      `;
    };

    document.getElementById("pos-wl-picker")?.addEventListener("change", (e) => {
      const opt = e.target.selectedOptions[0];
      if (!opt || !opt.value) return;
      const price = Number(opt.dataset.price);
      const cur = opt.dataset.currency || "USD";
      p.tickerLabel = opt.dataset.label || opt.value;
      document.getElementById("pos-ticker-badge").textContent = p.tickerLabel;
      document.getElementById("pos-currency").value = cur;
      if (Number.isFinite(price) && price > 0) {
        document.getElementById("pos-entry").value = price.toFixed(cur === "KRW" ? 0 : 2);
        document.getElementById("pos-stop").value = (price * 0.92).toFixed(cur === "KRW" ? 0 : 2);
        document.getElementById("pos-target").value = (price * 1.2).toFixed(cur === "KRW" ? 0 : 2);
      }
      calc();
    });

    ["pos-capital", "pos-risk", "pos-currency", "pos-entry", "pos-stop", "pos-target"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", calc);
      document.getElementById(id)?.addEventListener("change", calc);
    });
    calc();
  }

  // =========================================================
  // TAB 4: Average-Down Calculator
  // =========================================================
  renderAverageTool(panel, fx) {
    const a = this.data.average;

    panel.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-5 glass-card p-5 space-y-3.5">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/50">
            <h2 class="text-sm font-bold text-main">보유 · 추가매수 정보</h2>
            <span class="text-[11px] font-mono-num text-blue-400 font-bold" id="avg-ticker-badge">${esc(a.tickerLabel)}</span>
          </div>

          <div>
            <label class="mb-label">종목 빠른 선택 (현재가 자동 반영)</label>
            ${this.renderWatchlistPicker("avg-wl-picker")}
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">통화</label>
              <select id="avg-currency" class="mb-input">
                <option value="USD" ${a.currency === "USD" ? "selected" : ""}>USD ($)</option>
                <option value="KRW" ${a.currency === "KRW" ? "selected" : ""}>KRW (원)</option>
              </select>
            </div>
            <div>
              <label class="mb-label">목표 수익률 (%)</label>
              <input id="avg-target-ret" type="number" step="1" value="${a.targetRetPct}" class="mb-input" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">현재 보유 수량 (주)</label>
              <input id="avg-cur-qty" type="number" step="any" min="0" value="${a.curQty}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">현재 평단가</label>
              <input id="avg-cur-price" type="number" step="any" min="0" value="${a.curAvg}" class="mb-input" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">추가 매수가 (현재가)</label>
              <input id="avg-add-price" type="number" step="any" min="0" value="${a.addPrice}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">추가 매수 수량 (주)</label>
              <input id="avg-add-qty" type="number" step="any" min="0" value="${a.addQty}" class="mb-input" />
            </div>
          </div>

          <div id="avg-fx-wrap" class="${a.currency === "USD" ? "" : "hidden"}">
            <label class="mb-label">기존 매입 환율 (현재 ${fmtNum(fx, 1)}원)</label>
            <input id="avg-buy-fx" type="number" step="1" value="${a.buyFx}" class="mb-input" />
          </div>
        </div>

        <div class="lg:col-span-7 glass-card p-5 space-y-4" id="avg-result-box"></div>
      </div>
    `;

    const calc = () => {
      const cur = document.getElementById("avg-currency").value;
      const curQty = Number(document.getElementById("avg-cur-qty").value) || 0;
      const curAvg = Number(document.getElementById("avg-cur-price").value) || 0;
      const addPrice = Number(document.getElementById("avg-add-price").value) || 0;
      const addQty = Number(document.getElementById("avg-add-qty").value) || 0;
      const targetRetPct = Number(document.getElementById("avg-target-ret").value) || 0;
      const buyFx = Number(document.getElementById("avg-buy-fx").value) || fx;

      document.getElementById("avg-fx-wrap")?.classList.toggle("hidden", cur !== "USD");
      Object.assign(a, { currency: cur, curQty, curAvg, addPrice, addQty, targetRetPct, buyFx });
      saveSimState(this.data);

      const box = document.getElementById("avg-result-box");
      const totalQty = curQty + addQty;
      if (totalQty <= 0 || addPrice <= 0) {
        box.innerHTML = `<div class="text-xs text-dim py-10 text-center">보유 수량과 매수가를 입력해 주세요.</div>`;
        return;
      }

      const curCost = curQty * curAvg;
      const addCost = addQty * addPrice;
      const totalCost = curCost + addCost;
      const newAvg = totalCost / totalQty;
      const breakevenNeedPct = ((newAvg - addPrice) / addPrice) * 100;
      const targetPrice = newAvg * (1 + targetRetPct / 100);
      const rate = cur === "USD" ? fx : 1;
      const curValKrw = totalQty * addPrice * rate;
      const totalCostKrw = cur === "USD" ? curCost * buyFx + addCost * fx : totalCost;
      const unrealizedKrw = curValKrw - totalCostKrw;
      const unrealizedPct = totalCostKrw > 0 ? (unrealizedKrw / totalCostKrw) * 100 : 0;

      const tiers = [0, -5, -10].map((drop) => {
        const pr = addPrice * (1 + drop / 100);
        const q = addQty > 0 ? addQty : Math.max(1, Math.round(curQty * 0.5));
        const nAvg = (curCost + pr * q) / (curQty + q);
        return { label: drop === 0 ? "현재가 매수" : `${drop}% 추가 하락 시`, price: pr, newAvg: nAvg, need: ((nAvg - pr) / pr) * 100 };
      });

      box.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">신규 평균단가</div>
            <div class="text-xl font-extrabold font-mono-num text-blue-400 mt-0.5">${esc(fmtPrice(newAvg, cur))}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">본전 필요 상승률</div>
            <div class="text-xl font-extrabold font-mono-num ${breakevenNeedPct <= 0 ? "text-up" : "text-amber-400"} mt-0.5">${fmtPct(breakevenNeedPct, 1)}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">목표(+${targetRetPct}%) 도달가</div>
            <div class="text-xl font-extrabold font-mono-num text-up mt-0.5">${esc(fmtPrice(targetPrice, cur))}</div>
          </div>
          <div class="subtle-box rounded-xl p-3 sm:col-span-3">
            <div class="text-[11px] text-dim">현재 원화 환산 평가손익 (추가매수 ${esc(fmtKrw(addCost * rate))})</div>
            <div class="text-base font-extrabold font-mono-num ${unrealizedKrw >= 0 ? "text-up" : "text-down"} mt-0.5">
              ${unrealizedKrw >= 0 ? "+" : ""}${esc(fmtKrw(unrealizedKrw))} (${fmtPct(unrealizedPct, 2)})
            </div>
          </div>
        </div>

        <div class="overflow-x-auto subtle-box rounded-xl">
          <table class="w-full text-xs text-left">
            <thead>
              <tr class="border-b border-slate-700/50 text-dim">
                <th class="py-2 px-3">분할 매수 시나리오</th>
                <th class="py-2 px-3 text-right">매수가</th>
                <th class="py-2 px-3 text-right">신규 평단가</th>
                <th class="py-2 px-3 text-right">본전 필요 상승률</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/50 font-mono-num">
              ${tiers
                .map(
                  (t) => `
                <tr>
                  <td class="py-2 px-3 font-sans font-semibold text-main">${esc(t.label)}</td>
                  <td class="py-2 px-3 text-right text-sub">${esc(fmtPrice(t.price, cur))}</td>
                  <td class="py-2 px-3 text-right font-bold text-blue-400">${esc(fmtPrice(t.newAvg, cur))}</td>
                  <td class="py-2 px-3 text-right ${t.need <= 0 ? "text-up" : "text-amber-400"}">${fmtPct(t.need, 1)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    };

    document.getElementById("avg-wl-picker")?.addEventListener("change", (e) => {
      const opt = e.target.selectedOptions[0];
      if (!opt || !opt.value) return;
      const price = Number(opt.dataset.price);
      const cur = opt.dataset.currency || "USD";
      a.tickerLabel = opt.dataset.label || opt.value;
      document.getElementById("avg-ticker-badge").textContent = a.tickerLabel;
      document.getElementById("avg-currency").value = cur;
      if (Number.isFinite(price) && price > 0) {
        document.getElementById("avg-add-price").value = price.toFixed(cur === "KRW" ? 0 : 2);
      }
      calc();
    });

    ["avg-currency", "avg-cur-qty", "avg-cur-price", "avg-add-price", "avg-add-qty", "avg-target-ret", "avg-buy-fx"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", calc);
      document.getElementById(id)?.addEventListener("change", calc);
    });
    calc();
  }

  // =========================================================
  // TAB 5: Dividend & Passive Income Goal Calculator
  // =========================================================
  renderDividendTool(panel) {
    const dv = this.data.dividend;
    const presetsHtml = DIVIDEND_PRESETS.map(
      (pr, i) => `
      <button type="button" data-div-preset="${i}" class="px-2.5 py-1 rounded-md subtle-box hover:border-blue-500 text-[11px] font-semibold text-sub hover:text-blue-400 transition cursor-pointer">
        ${esc(pr.label)} (${pr.yieldPct}%)
      </button>
    `
    ).join("");

    panel.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-5 glass-card p-5 space-y-3.5">
          <h2 class="text-sm font-bold text-main pb-2 border-b border-slate-700/50">목표 배당 현금흐름 설정</h2>

          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-dim">배당주·ETF 프리셋</div>
            <div class="flex flex-wrap gap-1.5">${presetsHtml}</div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">목표 세후 월 배당 (만원)</label>
              <input id="div-target" type="number" step="10" min="1" value="${dv.targetMonthlyMan}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">배당소득세율 (%)</label>
              <select id="div-tax" class="mb-input">
                <option value="15.4" ${dv.taxPct === 15.4 ? "selected" : ""}>15.4% (일반 계좌)</option>
                <option value="0" ${dv.taxPct === 0 ? "selected" : ""}>0% (연금·ISA 비과세)</option>
                <option value="9.9" ${dv.taxPct === 9.9 ? "selected" : ""}>9.9% (ISA 분리과세)</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">현재 배당수익률 (%)</label>
              <input id="div-yield" type="number" step="0.1" min="0.1" max="30" value="${dv.yieldPct}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">연 배당성장률 (%)</label>
              <input id="div-growth" type="number" step="0.5" min="0" max="25" value="${dv.growthPct}" class="mb-input" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-label">현재 배당자산 (만원)</label>
              <input id="div-init" type="number" step="100" min="0" value="${dv.initialMan}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">월 추가 적립 (만원)</label>
              <input id="div-add" type="number" step="10" min="0" value="${dv.monthlyAddMan}" class="mb-input" />
            </div>
          </div>
        </div>

        <div class="lg:col-span-7 glass-card p-5 space-y-4" id="div-result-box"></div>
      </div>
    `;

    const calc = () => {
      const targetMonthly = Math.max(1, Number(document.getElementById("div-target").value) || 1);
      const yieldPct = Math.max(0.1, Number(document.getElementById("div-yield").value) || 0.1);
      const growthPct = Math.max(0, Number(document.getElementById("div-growth").value) || 0);
      const taxPct = Number(document.getElementById("div-tax").value) || 0;
      const initMan = Math.max(0, Number(document.getElementById("div-init").value) || 0);
      const monthlyAdd = Math.max(0, Number(document.getElementById("div-add").value) || 0);

      Object.assign(dv, { targetMonthlyMan: targetMonthly, yieldPct, growthPct, taxPct, initialMan: initMan, monthlyAddMan: monthlyAdd });
      saveSimState(this.data);

      const afterTaxFactor = 1 - taxPct / 100;
      const neededNowMan = (targetMonthly * 12) / ((yieldPct / 100) * afterTaxFactor);

      let capital = initMan;
      let annualDiv = capital * (yieldPct / 100) * afterTaxFactor;
      let reachYear = annualDiv / 12 >= targetMonthly ? 0 : null;
      const milestones = [];

      for (let y = 1; y <= 30; y++) {
        const addedCapital = monthlyAdd * 12 + annualDiv;
        annualDiv = annualDiv * (1 + growthPct / 100) + addedCapital * (yieldPct / 100) * afterTaxFactor;
        capital += addedCapital;
        const monthlyNet = annualDiv / 12;
        if (reachYear === null && monthlyNet >= targetMonthly) reachYear = y;
        if ([3, 5, 10, 15, 20].includes(y)) {
          milestones.push({ year: y, capital, monthlyNet, annualDiv });
        }
      }

      const box = document.getElementById("div-result-box");
      box.innerHTML = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">지금 필요한 투자 원금</div>
            <div class="text-xl font-extrabold font-mono-num text-blue-400 mt-0.5">${esc(fmtMan(neededNowMan))}</div>
            <div class="text-[10.5px] text-dim">세후 월 ${targetMonthly.toLocaleString()}만원 기준</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">적립 + 재투자 달성 시점</div>
            <div class="text-xl font-extrabold font-mono-num text-up mt-0.5">${reachYear !== null ? `${reachYear}년 후` : "30년 초과"}</div>
            <div class="text-[10.5px] text-dim">월 ${monthlyAdd.toLocaleString()}만원 적립 기준</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">현재 보유금 월 배당</div>
            <div class="text-xl font-extrabold font-mono-num text-main mt-0.5">${((initMan * (yieldPct / 100) * afterTaxFactor) / 12).toFixed(1)}만원</div>
            <div class="text-[10.5px] text-dim">세후 월 환산</div>
          </div>
        </div>

        <div class="overflow-x-auto subtle-box rounded-xl">
          <table class="w-full text-xs text-left">
            <thead>
              <tr class="border-b border-slate-700/50 text-dim">
                <th class="py-2 px-3">경과 기간</th>
                <th class="py-2 px-3 text-right">누적 투자원금</th>
                <th class="py-2 px-3 text-right">세후 월 배당</th>
                <th class="py-2 px-3 text-right">목표 달성률</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/50 font-mono-num">
              ${milestones
                .map((m) => {
                  const pct = Math.min(999, (m.monthlyNet / targetMonthly) * 100);
                  return `
                    <tr>
                      <td class="py-2 px-3 font-sans font-bold text-main">${m.year}년 후</td>
                      <td class="py-2 px-3 text-right text-sub">${esc(fmtMan(m.capital))}</td>
                      <td class="py-2 px-3 text-right font-bold text-up">${m.monthlyNet.toFixed(1)}만원</td>
                      <td class="py-2 px-3 text-right ${pct >= 100 ? "text-up font-bold" : "text-dim"}">${pct.toFixed(0)}%</td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    };

    panel.querySelectorAll("[data-div-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pr = DIVIDEND_PRESETS[Number(btn.dataset.divPreset)];
        if (!pr) return;
        document.getElementById("div-yield").value = pr.yieldPct;
        document.getElementById("div-growth").value = pr.growthPct;
        calc();
      });
    });

    ["div-target", "div-yield", "div-growth", "div-tax", "div-init", "div-add"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", calc);
      document.getElementById(id)?.addEventListener("change", calc);
    });
    calc();
  }
}
