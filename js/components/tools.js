// Market Brief v3 — Investment Decision Toolkit (100% Client-Side, LocalStorage Only)
import { DIVIDEND_PRESETS } from "../config.js";
import { esc, fmtKrw, fmtNum, fmtPct, fmtPrice, normMacroKey } from "../utils.js";

const STORAGE_KEY = "mb_tools_v3";

const DEFAULT_TOOL_DATA = {
  activeTab: "position",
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
  dca: {
    initialMan: 1000,
    monthlyMan: 150,
    annualReturn: 9.0,
    years: 15,
    inflation: 2.5,
    taxFree: false
  },
  rebalance: {
    noSellMode: true,
    extraCashKrw: 3000000,
    rows: [
      { name: "미국 성장주 (AI/빅테크)", currency: "USD", amount: 18000, targetPct: 40 },
      { name: "미국 배당·지수 ETF", currency: "USD", amount: 10000, targetPct: 25 },
      { name: "국내 주식·ETF", currency: "KRW", amount: 12000000, targetPct: 20 },
      { name: "금·현금성 안전자산", currency: "KRW", amount: 6000000, targetPct: 15 }
    ]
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

function loadToolState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_TOOL_DATA);
    const parsed = JSON.parse(raw);
    return {
      activeTab: parsed.activeTab || "position",
      position: { ...DEFAULT_TOOL_DATA.position, ...(parsed.position || {}) },
      average: { ...DEFAULT_TOOL_DATA.average, ...(parsed.average || {}) },
      dca: { ...DEFAULT_TOOL_DATA.dca, ...(parsed.dca || {}) },
      rebalance: {
        ...DEFAULT_TOOL_DATA.rebalance,
        ...(parsed.rebalance || {}),
        rows: Array.isArray(parsed.rebalance?.rows) && parsed.rebalance.rows.length
          ? parsed.rebalance.rows
          : structuredClone(DEFAULT_TOOL_DATA.rebalance.rows)
      },
      dividend: { ...DEFAULT_TOOL_DATA.dividend, ...(parsed.dividend || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_TOOL_DATA);
  }
}

function saveToolState(ts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ts));
  } catch {
    // ignore storage quota errors
  }
}

export function getLiveUsdKrw(appState) {
  const macro = appState?.currentBriefing?.macro_data || [];
  const fx = macro.find((m) => normMacroKey(m) === "usdkrw");
  const num = Number(fx?.price);
  return Number.isFinite(num) && num > 500 ? num : 1380;
}

export class InvestmentToolsController {
  constructor(appState) {
    this.appState = appState;
    this.data = loadToolState();
  }

  prefillFromTicker(item) {
    if (!item) return;
    const price = Number(item.price);
    const currency = item.currency || (item.market === "KR" ? "KRW" : "USD");
    const label = `${item.yf_ticker || item.ticker} (${item.name})`;
    const validPrice = Number.isFinite(price) && price > 0;

    this.data.position.tickerLabel = label;
    this.data.position.currency = currency;
    if (validPrice) {
      this.data.position.entry = Number(price.toFixed(currency === "KRW" ? 0 : 2));
      this.data.position.stop = Number((price * 0.92).toFixed(currency === "KRW" ? 0 : 2));
      this.data.position.target = Number((price * 1.2).toFixed(currency === "KRW" ? 0 : 2));
    }

    this.data.average.tickerLabel = label;
    this.data.average.currency = currency;
    if (validPrice) {
      this.data.average.addPrice = Number(price.toFixed(currency === "KRW" ? 0 : 2));
      this.data.average.curAvg = Number((price * 1.15).toFixed(currency === "KRW" ? 0 : 2));
    }
    saveToolState(this.data);
  }

  openTab(tabName) {
    if (tabName) {
      this.data.activeTab = tabName;
      saveToolState(this.data);
    }
    this.render();
  }

  render() {
    const root = document.getElementById("tools-root");
    if (!root) return;

    const fx = getLiveUsdKrw(this.appState);
    const tabs = [
      { id: "position",  icon: "fa-solid fa-crosshairs",       label: "포지션 사이징 · 손익비" },
      { id: "average",   icon: "fa-solid fa-layer-group",      label: "물타기 · 평단가" },
      { id: "dca",       icon: "fa-solid fa-seedling",         label: "적립식(DCA) · 복리" },
      { id: "rebalance", icon: "fa-solid fa-scale-balanced",   label: "리밸런싱 · 환율 민감도" },
      { id: "dividend",  icon: "fa-solid fa-coins",            label: "목표 배당 · 인컴" }
    ];

    const tabsHtml = tabs
      .map(
        (t) => `
        <button type="button" data-tool-tab="${t.id}"
          class="px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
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
                <i class="fa-solid fa-shield-halved mr-1"></i>브라우저 로컬 계산 전용 (서버 미전송)
              </span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-mono-num subtle-box text-sub">
                연동 환율 USD/KRW: <b>${fmtNum(fx, 2)}원</b>
              </span>
            </div>
            <h1 class="text-xl sm:text-2xl font-extrabold text-main tracking-tight">투자 의사결정 계산기 &amp; 시뮬레이터</h1>
            <p class="text-xs sm:text-sm text-sub">
              관심종목 현재가와 당일 환율을 바로 불러와 리스크·평단가·복리·리밸런싱·배당 현금흐름을 점검하세요. 입력값은 내 브라우저에만 저장됩니다.
            </p>
          </div>
          <button type="button" id="tools-reset-btn" class="shrink-0 self-start lg:self-center px-3 py-1.5 rounded-lg subtle-box hover:border-rose-500/60 text-xs font-semibold text-dim hover:text-rose-400 transition">
            <i class="fa-solid fa-rotate-left mr-1"></i>기본값 초기화
          </button>
        </header>

        <div class="flex flex-wrap gap-2" id="tools-tab-bar">${tabsHtml}</div>

        <div id="tools-panel"></div>
      </div>
    `;

    root.querySelectorAll("[data-tool-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.data.activeTab = btn.getAttribute("data-tool-tab");
        saveToolState(this.data);
        this.render();
      });
    });

    document.getElementById("tools-reset-btn")?.addEventListener("click", () => {
      const keepTab = this.data.activeTab;
      this.data = structuredClone(DEFAULT_TOOL_DATA);
      this.data.activeTab = keepTab;
      saveToolState(this.data);
      this.render();
    });

    const panel = document.getElementById("tools-panel");
    if (!panel) return;
    if (this.data.activeTab === "position") this.renderPositionTool(panel, fx);
    else if (this.data.activeTab === "average") this.renderAverageTool(panel, fx);
    else if (this.data.activeTab === "dca") this.renderDcaTool(panel);
    else if (this.data.activeTab === "rebalance") this.renderRebalanceTool(panel, fx);
    else if (this.data.activeTab === "dividend") this.renderDividendTool(panel);
  }

  // Helper: dropdown to pull any watchlist stock's current price
  renderWatchlistPicker(selectId) {
    const wl = this.appState?.watchlist || [];
    const comments = this.appState?.currentBriefing?.watchlist_comments || [];
    const opts = wl
      .map((w) => {
        const mc = comments.find(
          (c) => String(c.ticker || "").toUpperCase() === w.yf_ticker.toUpperCase() || c.name === w.name
        );
        const price = mc?.price;
        const pTxt = price ? ` · ${fmtPrice(price, w.currency)}` : "";
        return `<option value="${esc(w.yf_ticker)}" data-price="${price ?? ""}" data-currency="${esc(w.currency)}" data-label="${esc(w.yf_ticker)} (${esc(w.name)})">${esc(w.name)} (${esc(w.yf_ticker)})${esc(pTxt)}</option>`;
      })
      .join("");
    return `
      <select id="${selectId}" class="mb-input text-xs">
        <option value="">관심종목 현재가 불러오기...</option>
        ${opts}
      </select>
    `;
  }

  // ---------------------------------------------------------
  // 1. Position Sizing & Risk-Reward Calculator
  // ---------------------------------------------------------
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
            <label class="mb-label">관심종목 빠른 선택 (현재가 자동 반영)</label>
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

          <div class="text-[11px] text-dim leading-relaxed pt-1">
            <i class="fa-solid fa-circle-info text-blue-400 mr-1"></i>
            <b>리스크 기반 사이징</b>: 손절가에 도달해도 전체 계좌 손실이 설정한 허용 리스크(보통 1~2%)를 넘지 않도록 매수 수량을 역산합니다.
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
      saveToolState(this.data);

      const box = document.getElementById("pos-result-box");
      const riskPerShare = entry - stop;
      const rewardPerShare = target - entry;
      if (entry <= 0 || stop <= 0 || riskPerShare <= 0) {
        box.innerHTML = `<div class="text-xs text-amber-400 py-10 text-center">진입가는 손절가보다 높아야 합니다. (롱 포지션 기준)</div>`;
        return;
      }

      const maxLossKrw = cap * (riskPct / 100);
      const rate = cur === "USD" ? fx : 1;
      const riskPerShareKrw = riskPerShare * rate;
      const qty = Math.floor(maxLossKrw / riskPerShareKrw);
      const investNative = qty * entry;
      const investKrw = investNative * rate;
      const weightPct = cap > 0 ? (investKrw / cap) * 100 : 0;
      const actualLossKrw = qty * riskPerShareKrw;
      const expectedGainKrw = qty * Math.max(0, rewardPerShare) * rate;
      const rr = rewardPerShare > 0 ? rewardPerShare / riskPerShare : 0;
      const breakevenWin = rr > 0 ? (1 / (1 + rr)) * 100 : 100;
      const stopPct = ((stop - entry) / entry) * 100;
      const targetPct = ((target - entry) / entry) * 100;

      const rrBadge =
        rr >= 2.5
          ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">우수 (1:${rr.toFixed(2)})</span>`
          : rr >= 1.5
          ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">양호 (1:${rr.toFixed(2)})</span>`
          : `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">주의 (손익비 낮음 1:${rr.toFixed(2)})</span>`;

      const overCapWarn =
        weightPct > 100
          ? `<div class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
               <i class="fa-solid fa-triangle-exclamation mr-1"></i>손절 폭이 매우 좁아 계산된 투입금이 총 시드를 초과(${weightPct.toFixed(1)}%)합니다. 시드 한도 내 수량은 최대 <b>${Math.floor(cap / (entry * rate)).toLocaleString()}주</b>입니다.
             </div>`
          : "";

      const totalRange = Math.max(target, entry) - stop || 1;
      const entryPos = Math.max(5, Math.min(95, ((entry - stop) / totalRange) * 100));

      box.innerHTML = `
        <div class="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-700/50">
          <h3 class="text-sm font-bold text-main">적정 포지션 산출 결과</h3>
          ${rrBadge}
        </div>

        ${overCapWarn}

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
            <div class="text-[10.5px] text-dim">손익비 1 : ${rr.toFixed(2)}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">손절 시 예상 손실</div>
            <div class="text-base font-extrabold font-mono-num text-down mt-0.5">-${esc(fmtKrw(actualLossKrw))}</div>
            <div class="text-[10.5px] text-dim font-mono-num">${fmtPct(stopPct, 1)} (${esc(fmtPrice(stop, cur))})</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">목표 도달 시 기대 수익</div>
            <div class="text-base font-extrabold font-mono-num text-up mt-0.5">+${esc(fmtKrw(expectedGainKrw))}</div>
            <div class="text-[10.5px] text-dim font-mono-num">${fmtPct(targetPct, 1)} (${esc(fmtPrice(target, cur))})</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">1주당 리스크 / 기대수익</div>
            <div class="text-sm font-bold font-mono-num text-main mt-1">
              <span class="text-down">-${esc(fmtPrice(riskPerShare, cur))}</span> / <span class="text-up">+${esc(fmtPrice(Math.max(0, rewardPerShare), cur))}</span>
            </div>
          </div>
        </div>

        <div class="subtle-box rounded-xl p-3.5 space-y-2">
          <div class="flex justify-between text-[11px] font-mono-num">
            <span class="text-down font-bold">손절 ${esc(fmtPrice(stop, cur))} (${fmtPct(stopPct, 1)})</span>
            <span class="text-blue-400 font-bold">진입 ${esc(fmtPrice(entry, cur))}</span>
            <span class="text-up font-bold">목표 ${esc(fmtPrice(target, cur))} (${fmtPct(targetPct, 1)})</span>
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

  // ---------------------------------------------------------
  // 2. Average-Down & FX-Adjusted Target Calculator
  // ---------------------------------------------------------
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
            <label class="mb-label">관심종목 빠른 선택 (현재가 자동 반영)</label>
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
              <label class="mb-label">추가 매수 예정가 (현재가)</label>
              <input id="avg-add-price" type="number" step="any" min="0" value="${a.addPrice}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">추가 매수 수량 (주)</label>
              <input id="avg-add-qty" type="number" step="any" min="0" value="${a.addQty}" class="mb-input" />
            </div>
          </div>

          <div id="avg-fx-wrap" class="${a.currency === "USD" ? "" : "hidden"}">
            <label class="mb-label">기존 매입시 평균 환율 (원/달러 · 현재 ${fmtNum(fx, 1)}원)</label>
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
      saveToolState(this.data);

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
      const avgDropPct = curAvg > 0 ? ((newAvg - curAvg) / curAvg) * 100 : 0;
      const breakevenNeedPct = ((newAvg - addPrice) / addPrice) * 100;
      const targetPrice = newAvg * (1 + targetRetPct / 100);
      const targetNeedPct = ((targetPrice - addPrice) / addPrice) * 100;

      const rate = cur === "USD" ? fx : 1;
      const curValKrw = totalQty * addPrice * rate;
      const totalCostKrw = cur === "USD" ? curCost * buyFx + addCost * fx : totalCost;
      const unrealizedKrw = curValKrw - totalCostKrw;
      const unrealizedPct = totalCostKrw > 0 ? (unrealizedKrw / totalCostKrw) * 100 : 0;

      // 3-step staggered buy simulation (-0%, -5%, -10%)
      const tiers = [0, -5, -10].map((drop) => {
        const p = addPrice * (1 + drop / 100);
        const q = addQty > 0 ? addQty : Math.max(1, Math.round(curQty * 0.5));
        const nAvg = (curCost + p * q) / (curQty + q);
        const need = ((nAvg - p) / p) * 100;
        return { label: drop === 0 ? "현재가 매수" : `${drop}% 추가 하락 시`, price: p, qty: q, newAvg: nAvg, need };
      });

      box.innerHTML = `
        <div class="pb-2 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-2">
          <h3 class="text-sm font-bold text-main">물타기 · 평단가 시뮬레이션 결과</h3>
          <span class="text-[11px] font-mono-num text-dim">총 ${totalQty.toLocaleString()}주 · 추가매수 ${esc(fmtKrw(addCost * rate))}</span>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">신규 평균단가</div>
            <div class="text-xl font-extrabold font-mono-num text-blue-400 mt-0.5">${esc(fmtPrice(newAvg, cur))}</div>
            <div class="text-[10.5px] font-mono-num text-sub">기존 대비 ${fmtPct(avgDropPct, 1)}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">본전 회복 필요 상승률</div>
            <div class="text-xl font-extrabold font-mono-num ${breakevenNeedPct <= 0 ? "text-up" : "text-amber-400"} mt-0.5">${fmtPct(breakevenNeedPct, 1)}</div>
            <div class="text-[10.5px] text-dim">현재가 기준</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">목표(+${targetRetPct}%) 도달가</div>
            <div class="text-xl font-extrabold font-mono-num text-up mt-0.5">${esc(fmtPrice(targetPrice, cur))}</div>
            <div class="text-[10.5px] text-dim font-mono-num">현재가 대비 ${fmtPct(targetNeedPct, 1)}</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">총 매입원금 (환율반영)</div>
            <div class="text-base font-extrabold font-mono-num text-main mt-0.5">${esc(fmtKrw(totalCostKrw))}</div>
            ${cur === "USD" ? `<div class="text-[10.5px] text-dim font-mono-num">${esc(fmtPrice(totalCost, "USD"))}</div>` : ""}
          </div>
          <div class="subtle-box rounded-xl p-3 sm:col-span-2">
            <div class="text-[11px] text-dim">현재 원화 환산 평가손익 ${cur === "USD" ? `(환율 ${fmtNum(fx, 1)}원 기준)` : ""}</div>
            <div class="text-base font-extrabold font-mono-num ${unrealizedKrw >= 0 ? "text-up" : "text-down"} mt-0.5">
              ${unrealizedKrw >= 0 ? "+" : ""}${esc(fmtKrw(unrealizedKrw))} (${fmtPct(unrealizedPct, 2)})
            </div>
            <div class="text-[10.5px] text-dim font-mono-num">평가액 ${esc(fmtKrw(curValKrw))}</div>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-xs font-bold text-sub">가격대별 분할 매수 시 평단가 비교 (추가 ${addQty || Math.max(1, Math.round(curQty * 0.5))}주 기준)</div>
          <div class="overflow-x-auto subtle-box rounded-xl">
            <table class="w-full text-xs text-left">
              <thead>
                <tr class="border-b border-slate-700/50 text-dim">
                  <th class="py-2 px-3">시나리오</th>
                  <th class="py-2 px-3 text-right">매수가</th>
                  <th class="py-2 px-3 text-right">예상 평단가</th>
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

  // ---------------------------------------------------------
  // 3. DCA & Compound Growth Simulator
  // ---------------------------------------------------------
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
            <label class="mb-label">연 물가상승률 (실질가치 계산, %)</label>
            <input id="dca-infl" type="number" step="0.1" min="0" max="15" value="${d.inflation}" class="mb-input" />
          </div>
          <label class="flex items-center gap-2 text-xs text-sub cursor-pointer pt-1">
            <input id="dca-taxfree" type="checkbox" ${d.taxFree ? "checked" : ""} class="rounded" />
            <span>ISA / 연금저축 비과세·과세이연 적용 (해제 시 수익에 15.4% 세금 가정)</span>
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

    const fmtMan = (man) => {
      if (man >= 10000) return `${(man / 10000).toFixed(2)}억원`;
      return `${Math.round(man).toLocaleString("ko-KR")}만원`;
    };

    const calc = () => {
      const initMan = Math.max(0, Number(document.getElementById("dca-init").value) || 0);
      const monthlyMan = Math.max(0, Number(document.getElementById("dca-monthly").value) || 0);
      const ratePct = Math.max(0, Number(document.getElementById("dca-rate").value) || 0);
      const years = Math.max(1, Math.min(40, Math.round(Number(document.getElementById("dca-years").value) || 10)));
      const inflPct = Math.max(0, Number(document.getElementById("dca-infl").value) || 0);
      const taxFree = Boolean(document.getElementById("dca-taxfree").checked);

      Object.assign(d, { initialMan: initMan, monthlyMan, annualReturn: ratePct, years, inflation: inflPct, taxFree });
      saveToolState(this.data);

      const base = simulate(initMan, monthlyMan, ratePct, years, inflPct, taxFree);
      const cons = simulate(initMan, monthlyMan, Math.max(1, ratePct - 2), years, inflPct, taxFree);
      const aggr = simulate(initMan, monthlyMan, ratePct + 2, years, inflPct, taxFree);
      const mult = base.principal > 0 ? base.netBalance / base.principal : 1;

      // Build stacked bar SVG (principal vs compound gain)
      const maxVal = Math.max(...base.yearly.map((y) => y.balance), 1);
      const W = 680;
      const H = 190;
      const padL = 16;
      const padR = 16;
      const padT = 18;
      const padB = 26;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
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
                <title>${row.year}년차: 총 ${fmtMan(row.balance)} (원금 ${fmtMan(row.principal)})</title>
              </rect>
              <rect x="${x.toFixed(1)}" y="${(padT + plotH - prinH).toFixed(1)}" width="${barW.toFixed(1)}" height="${prinH.toFixed(1)}" rx="2" fill="#3b82f6" opacity="0.85">
                <title>${row.year}년차 원금: ${fmtMan(row.principal)}</title>
              </rect>
              ${showYear ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-family="JetBrains Mono, monospace">${row.year}년</text>` : ""}
            </g>
          `;
        })
        .join("");

      const box = document.getElementById("dca-result-box");
      box.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">${years}년 후 세후 예상 자산</div>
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
            <div class="text-[11px] text-dim">현재가치 환산 (물가 ${inflPct}%)</div>
            <div class="text-lg font-extrabold font-mono-num text-amber-400 mt-0.5">${esc(fmtMan(base.realBalance))}</div>
            <div class="text-[10.5px] text-dim">실질 구매력 기준</div>
          </div>
        </div>

        <div class="subtle-box rounded-xl p-3 space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-dim">
            <span class="font-bold text-sub">연도별 자산 성장 (세전 기준)</span>
            <div class="flex items-center gap-3">
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-blue-500 inline-block"></span>납입 원금</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block"></span>복리 수익</span>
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
                <th class="py-2 px-3">수익률 시나리오</th>
                <th class="py-2 px-3 text-right">연 수익률</th>
                <th class="py-2 px-3 text-right">세후 최종 자산</th>
                <th class="py-2 px-3 text-right">세후 순수익</th>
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
                  <td class="py-2 px-3 text-right text-sub">+${esc(fmtMan(s.res.netGain))}</td>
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

  // ---------------------------------------------------------
  // 4. Portfolio Rebalancing & FX Sensitivity Simulator
  // ---------------------------------------------------------
  renderRebalanceTool(panel, fx) {
    const rb = this.data.rebalance;

    const renderRows = () => {
      const tbody = document.getElementById("rb-rows-body");
      if (!tbody) return;
      tbody.innerHTML = rb.rows
        .map(
          (r, i) => `
        <tr class="border-b border-slate-800/50">
          <td class="py-2 pr-2"><input type="text" data-rb-field="name" data-idx="${i}" value="${esc(r.name)}" class="mb-input font-sans text-xs" /></td>
          <td class="py-2 pr-2 w-24">
            <select data-rb-field="currency" data-idx="${i}" class="mb-input text-xs">
              <option value="USD" ${r.currency === "USD" ? "selected" : ""}>USD</option>
              <option value="KRW" ${r.currency === "KRW" ? "selected" : ""}>KRW</option>
            </select>
          </td>
          <td class="py-2 pr-2 w-36"><input type="number" step="any" min="0" data-rb-field="amount" data-idx="${i}" value="${r.amount}" class="mb-input text-xs text-right" /></td>
          <td class="py-2 pr-2 w-24"><input type="number" step="1" min="0" max="100" data-rb-field="targetPct" data-idx="${i}" value="${r.targetPct}" class="mb-input text-xs text-right" /></td>
          <td class="py-2 text-center w-10">
            <button type="button" data-rb-del="${i}" class="text-dim hover:text-rose-400 p-1" title="행 삭제"><i class="fa-solid fa-trash-can text-xs"></i></button>
          </td>
        </tr>
      `
        )
        .join("");

      tbody.querySelectorAll("[data-rb-field]").forEach((el) => {
        el.addEventListener("input", () => {
          const idx = Number(el.dataset.idx);
          const field = el.dataset.rbField;
          rb.rows[idx][field] = field === "name" || field === "currency" ? el.value : Number(el.value) || 0;
          saveToolState(this.data);
          calc();
        });
      });

      tbody.querySelectorAll("[data-rb-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (rb.rows.length <= 1) return;
          rb.rows.splice(Number(btn.dataset.rbDel), 1);
          saveToolState(this.data);
          renderRows();
          calc();
        });
      });
    };

    panel.innerHTML = `
      <div class="space-y-5">
        <div class="glass-card p-5 space-y-4">
          <div class="flex items-center justify-between flex-wrap gap-3 pb-2 border-b border-slate-700/50">
            <div>
              <h2 class="text-sm font-bold text-main">자산군별 현재 평가액 &amp; 목표 비중</h2>
              <p class="text-[11px] text-dim mt-0.5">외화(USD) 자산은 당일 라이브 환율(${fmtNum(fx, 2)}원)로 자동 환산됩니다.</p>
            </div>
            <div class="flex items-center gap-3 flex-wrap">
              <label class="flex items-center gap-1.5 text-xs text-sub cursor-pointer">
                <input id="rb-nosell" type="checkbox" ${rb.noSellMode ? "checked" : ""} />
                <span>무매도 추가입금 리밸런싱</span>
              </label>
              <button type="button" id="rb-add-row" class="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-blue-400 text-xs font-bold">
                + 자산군 추가
              </button>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead>
                <tr class="text-dim border-b border-slate-700/50">
                  <th class="py-1.5 pr-2">자산군 / 종목</th>
                  <th class="py-1.5 pr-2">통화</th>
                  <th class="py-1.5 pr-2 text-right">현재 평가액</th>
                  <th class="py-1.5 pr-2 text-right">목표 비중(%)</th>
                  <th class="py-1.5 text-center">삭제</th>
                </tr>
              </thead>
              <tbody id="rb-rows-body"></tbody>
            </table>
          </div>

          <div id="rb-extra-wrap" class="flex items-center gap-3 flex-wrap pt-2 ${rb.noSellMode ? "" : "hidden"}">
            <label class="text-xs font-semibold text-sub">신규 투입 현금 (원화 KRW):</label>
            <input id="rb-extra-cash" type="number" step="500000" min="0" value="${rb.extraCashKrw}" class="mb-input max-w-[200px]" />
            <span class="text-[11px] text-dim">기존 자산을 팔지 않고 부족한 비중 자산에만 신규 현금을 배분합니다.</span>
          </div>
        </div>

        <div id="rb-result-box" class="space-y-5"></div>
      </div>
    `;

    const calc = () => {
      rb.noSellMode = Boolean(document.getElementById("rb-nosell").checked);
      rb.extraCashKrw = Math.max(0, Number(document.getElementById("rb-extra-cash").value) || 0);
      document.getElementById("rb-extra-wrap")?.classList.toggle("hidden", !rb.noSellMode);
      saveToolState(this.data);

      const box = document.getElementById("rb-result-box");
      const targetSum = rb.rows.reduce((s, r) => s + (Number(r.targetPct) || 0), 0);
      const items = rb.rows.map((r) => {
        const krw = r.currency === "USD" ? (Number(r.amount) || 0) * fx : Number(r.amount) || 0;
        return { ...r, krw };
      });
      const totalCurKrw = items.reduce((s, x) => s + x.krw, 0);
      const totalUsdNative = items.filter((x) => x.currency === "USD").reduce((s, x) => s + (Number(x.amount) || 0), 0);
      const totalAfterKrw = totalCurKrw + (rb.noSellMode ? rb.extraCashKrw : 0);

      // Compute suggested trades
      const gaps = items.map((x) => {
        const curPct = totalCurKrw > 0 ? (x.krw / totalCurKrw) * 100 : 0;
        const targetKrw = totalAfterKrw * ((Number(x.targetPct) || 0) / (targetSum || 100));
        return { ...x, curPct, rawDiffKrw: targetKrw - x.krw };
      });

      let actions = gaps;
      if (rb.noSellMode) {
        const positiveGaps = gaps.map((g) => Math.max(0, g.rawDiffKrw));
        const sumPos = positiveGaps.reduce((a, b) => a + b, 0);
        actions = gaps.map((g, i) => ({
          ...g,
          tradeKrw: sumPos > 0 ? (positiveGaps[i] / sumPos) * rb.extraCashKrw : 0
        }));
      } else {
        actions = gaps.map((g) => ({ ...g, tradeKrw: g.rawDiffKrw }));
      }

      // FX Sensitivity table (-100, -50, 0, +50, +100 KRW)
      const fxScenarios = [-100, -50, 0, 50, 100].map((delta) => {
        const simFx = fx + delta;
        const fxDiffKrw = totalUsdNative * delta;
        const simTotal = totalCurKrw + fxDiffKrw;
        const simPct = totalCurKrw > 0 ? (fxDiffKrw / totalCurKrw) * 100 : 0;
        return { delta, simFx, fxDiffKrw, simTotal, simPct };
      });

      const sumWarn =
        Math.abs(targetSum - 100) > 0.1
          ? `<span class="text-amber-400 font-bold">목표 비중 합계: ${targetSum.toFixed(1)}% (100%로 맞추면 정확합니다)</span>`
          : `<span class="text-emerald-400 font-bold">목표 비중 합계: 100%</span>`;

      box.innerHTML = `
        <div class="glass-card p-5 space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-2 text-xs">
            <div>
              <span class="font-bold text-main">리밸런싱 실행 가이드</span>
              <span class="ml-2 font-mono-num text-sub">총 평가액 <b>${esc(fmtKrw(totalCurKrw))}</b></span>
              ${rb.noSellMode ? `<span class="ml-2 font-mono-num text-blue-400">→ 투입 후 ${esc(fmtKrw(totalAfterKrw))}</span>` : ""}
            </div>
            <div>${sumWarn}</div>
          </div>

          <div class="overflow-x-auto subtle-box rounded-xl">
            <table class="w-full text-xs text-left">
              <thead>
                <tr class="border-b border-slate-700/50 text-dim">
                  <th class="py-2 px-3">자산군</th>
                  <th class="py-2 px-3 text-right">현재 원화 환산</th>
                  <th class="py-2 px-3 text-right">현재 → 목표</th>
                  <th class="py-2 px-3 text-right">권장 매매 금액</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/50 font-mono-num">
                ${actions
                  .map((a) => {
                    const cls = a.tradeKrw > 1000 ? "text-up" : a.tradeKrw < -1000 ? "text-down" : "text-dim";
                    const tag = a.tradeKrw > 1000 ? "매수 " : a.tradeKrw < -1000 ? "매도 " : "유지 ";
                    const usdNote = a.currency === "USD" && Math.abs(a.tradeKrw) > 1000 ? ` (${fmtPrice(Math.abs(a.tradeKrw) / fx, "USD")})` : "";
                    return `
                      <tr>
                        <td class="py-2 px-3 font-sans font-semibold text-main">${esc(a.name)}</td>
                        <td class="py-2 px-3 text-right text-sub">${esc(fmtKrw(a.krw))}</td>
                        <td class="py-2 px-3 text-right text-sub">${a.curPct.toFixed(1)}% → <b class="text-main">${Number(a.targetPct).toFixed(1)}%</b></td>
                        <td class="py-2 px-3 text-right font-bold ${cls}">${tag}${esc(fmtKrw(Math.abs(a.tradeKrw)))}${esc(usdNote)}</td>
                      </tr>
                    `;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="glass-card p-5 space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <h3 class="text-sm font-bold text-main"><i class="fa-solid fa-dollar-sign text-blue-400 mr-1.5"></i>원/달러 환율 민감도 시뮬레이션</h3>
            <span class="text-xs font-mono-num text-dim">외화 보유 비중: ${totalCurKrw > 0 ? (((totalUsdNative * fx) / totalCurKrw) * 100).toFixed(1) : "0.0"}% (${esc(fmtPrice(totalUsdNative, "USD"))})</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            ${fxScenarios
              .map(
                (s) => `
              <div class="subtle-box rounded-xl p-3 text-center ${s.delta === 0 ? "border-blue-500/60 bg-blue-500/10" : ""}">
                <div class="text-[11px] font-mono-num text-dim">${s.delta === 0 ? "현재 환율" : `${s.delta > 0 ? "+" : ""}${s.delta}원`}</div>
                <div class="text-sm font-extrabold font-mono-num text-main mt-0.5">${fmtNum(s.simFx, 1)}원</div>
                <div class="text-xs font-bold font-mono-num mt-1 ${s.fxDiffKrw > 0 ? "text-up" : s.fxDiffKrw < 0 ? "text-down" : "text-dim"}">
                  ${s.delta === 0 ? "기준" : `${s.fxDiffKrw >= 0 ? "+" : ""}${fmtKrw(s.fxDiffKrw)}`}
                </div>
                <div class="text-[10.5px] font-mono-num text-dim">${s.delta === 0 ? esc(fmtKrw(s.simTotal)) : fmtPct(s.simPct, 2)}</div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    };

    document.getElementById("rb-add-row")?.addEventListener("click", () => {
      rb.rows.push({ name: "새 자산군", currency: "USD", amount: 0, targetPct: 0 });
      saveToolState(this.data);
      renderRows();
      calc();
    });
    document.getElementById("rb-nosell")?.addEventListener("change", calc);
    document.getElementById("rb-extra-cash")?.addEventListener("input", calc);

    renderRows();
    calc();
  }

  // ---------------------------------------------------------
  // 5. Dividend & Passive Income Goal Calculator
  // ---------------------------------------------------------
  renderDividendTool(panel) {
    const dv = this.data.dividend;
    const presetsHtml = DIVIDEND_PRESETS.map(
      (pr, i) => `
      <button type="button" data-div-preset="${i}" class="px-2.5 py-1 rounded-md subtle-box hover:border-blue-500 text-[11px] font-semibold text-sub hover:text-blue-400 transition">
        ${esc(pr.label)} (${pr.yieldPct}%)
      </button>
    `
    ).join("");

    panel.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-5 glass-card p-5 space-y-3.5">
          <h2 class="text-sm font-bold text-main pb-2 border-b border-slate-700/50">목표 배당 현금흐름 설정</h2>

          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-dim">관심 배당주·ETF 프리셋</div>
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
              <label class="mb-label">현재 보유 배당자산 (만원)</label>
              <input id="div-init" type="number" step="100" min="0" value="${dv.initialMan}" class="mb-input" />
            </div>
            <div>
              <label class="mb-label">매월 추가 적립금 (만원)</label>
              <input id="div-add" type="number" step="10" min="0" value="${dv.monthlyAddMan}" class="mb-input" />
            </div>
          </div>
        </div>

        <div class="lg:col-span-7 glass-card p-5 space-y-4" id="div-result-box"></div>
      </div>
    `;

    const fmtMan = (man) => (man >= 10000 ? `${(man / 10000).toFixed(2)}억원` : `${Math.round(man).toLocaleString("ko-KR")}만원`);

    const calc = () => {
      const targetMonthly = Math.max(1, Number(document.getElementById("div-target").value) || 1);
      const yieldPct = Math.max(0.1, Number(document.getElementById("div-yield").value) || 0.1);
      const growthPct = Math.max(0, Number(document.getElementById("div-growth").value) || 0);
      const taxPct = Number(document.getElementById("div-tax").value) || 0;
      const initMan = Math.max(0, Number(document.getElementById("div-init").value) || 0);
      const monthlyAdd = Math.max(0, Number(document.getElementById("div-add").value) || 0);

      Object.assign(dv, { targetMonthlyMan: targetMonthly, yieldPct, growthPct, taxPct, initialMan: initMan, monthlyAddMan: monthlyAdd });
      saveToolState(this.data);

      const afterTaxFactor = 1 - taxPct / 100;
      const neededNowMan = (targetMonthly * 12) / ((yieldPct / 100) * afterTaxFactor);

      // Simulate year-by-year with DRIP (reinvesting after-tax dividend + monthly add + dividend growth)
      let capital = initMan;
      let annualDiv = capital * (yieldPct / 100) * afterTaxFactor;
      let reachYear = annualDiv / 12 >= targetMonthly ? 0 : null;
      const milestones = [];

      for (let y = 1; y <= 30; y++) {
        // Existing dividend grows at growthPct; new contributions (monthlyAdd*12 + reinvested div) buy at current yieldPct
        const addedCapital = monthlyAdd * 12 + annualDiv;
        annualDiv = annualDiv * (1 + growthPct / 100) + addedCapital * (yieldPct / 100) * afterTaxFactor;
        capital += addedCapital;
        const monthlyNet = annualDiv / 12;
        if (reachYear === null && monthlyNet >= targetMonthly) reachYear = y;
        if ([3, 5, 10, 15, 20].includes(y)) {
          milestones.push({ year: y, capital, monthlyNet, annualDiv, yoc: capital > 0 ? (annualDiv / capital) * 100 : 0 });
        }
      }

      const box = document.getElementById("div-result-box");
      box.innerHTML = `
        <div class="pb-2 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-2">
          <h3 class="text-sm font-bold text-main">배당 현금흐름 시뮬레이션 (배당 재투자 DRIP 가정)</h3>
          <span class="text-[11px] font-mono-num text-dim">세후 실질 배당률 ${(yieldPct * afterTaxFactor).toFixed(2)}%</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">지금 당장 필요한 투자 원금</div>
            <div class="text-xl font-extrabold font-mono-num text-blue-400 mt-0.5">${esc(fmtMan(neededNowMan))}</div>
            <div class="text-[10.5px] text-dim">세후 월 ${targetMonthly.toLocaleString()}만원 기준</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">적립 + DRIP 목표 달성 시점</div>
            <div class="text-xl font-extrabold font-mono-num text-up mt-0.5">${reachYear !== null ? `${reachYear}년 후` : "30년 초과"}</div>
            <div class="text-[10.5px] text-dim">월 ${monthlyAdd.toLocaleString()}만원 적립 기준</div>
          </div>
          <div class="subtle-box rounded-xl p-3">
            <div class="text-[11px] text-dim">현재 보유금 기준 월 배당</div>
            <div class="text-xl font-extrabold font-mono-num text-main mt-0.5">${((initMan * (yieldPct / 100) * afterTaxFactor) / 12).toFixed(1)}만원</div>
            <div class="text-[10.5px] text-dim">세후 월 환산</div>
          </div>
        </div>

        <div class="overflow-x-auto subtle-box rounded-xl">
          <table class="w-full text-xs text-left">
            <thead>
              <tr class="border-b border-slate-700/50 text-dim">
                <th class="py-2 px-3">경과 기간</th>
                <th class="py-2 px-3 text-right">누적 투자원금(재투자포함)</th>
                <th class="py-2 px-3 text-right">세후 월 배당금</th>
                <th class="py-2 px-3 text-right">세후 연 배당금</th>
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
                      <td class="py-2 px-3 text-right text-sub">${Math.round(m.annualDiv).toLocaleString()}만원</td>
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
