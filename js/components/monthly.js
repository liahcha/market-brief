// Market Brief v3 — Monthly Macro Comparison & Trajectory Chart
import { MONTHLY_INDICATORS } from "../config.js";
import { deltaCls, esc, fmtNum, normMacroKey } from "../utils.js";

function getMacroNum(allMacroByDate, dateStr, indKey) {
  const arr = allMacroByDate[dateStr] || [];
  const found = arr.find((m) => normMacroKey(m) === indKey);
  if (!found) return null;
  const n = Number(found.price);
  return Number.isNaN(n) || n === 0 ? null : n;
}

export function renderMonthlyComparison(state, monthKey) {
  const [y, m] = monthKey.split("-");
  const ascDates = [...state.availableDates].sort((a, b) => a.localeCompare(b));
  const curDates = ascDates.filter((d) => d.startsWith(monthKey));
  const prevDates = ascDates.filter((d) => d < `${monthKey}-01`);
  const baseDate = prevDates.length ? prevDates[prevDates.length - 1] : curDates[0];
  const latestDate = curDates[curDates.length - 1];

  const saved = state.monthlyReportsMap[monthKey];
  const tbody = document.getElementById("m_macroTableBody");

  // Prefer live auto-calculation when daily rows have MORE dates than saved snapshot (e.g. saved froze mid-month)
  const useSaved = saved && Array.isArray(saved.macro_rows) && saved.macro_rows.length > 0 && curDates.length <= 2;

  if (useSaved) {
    document.getElementById("m_headerTitle").textContent = saved.title;
    document.getElementById("m_headerSubtitle").textContent = saved.subtitle;
    document.getElementById("m_periodBadge").textContent = saved.period_badge || "월간 비교";
    document.getElementById("m_thPrevMacro").textContent = saved.prev_label || "직전월 마감";
    document.getElementById("m_thCurMacro").textContent = saved.cur_label || "해당월 기준";

    if (tbody) {
      tbody.innerHTML = saved.macro_rows
        .map((r) => {
          const isVix = String(r.name || "").includes("VIX");
          const pctNum = parseFloat(String(r.mom_pct || "0").replace(/[^0-9.+-]/g, ""));
          const cls = deltaCls(pctNum, isVix);
          return `
            <tr class="hover:bg-slate-800/30 transition">
              <td class="py-3 px-3">
                <div class="font-bold text-main">${esc(r.name)}</div>
                <div class="text-[10.5px] text-dim">${esc(r.category || "")}</div>
              </td>
              <td class="py-3 px-3 text-right font-mono-num text-sub">${esc(r.prev_val)}</td>
              <td class="py-3 px-3 text-center font-mono-num text-[11px]">
                <div class="text-up">H ${esc(r.high_val)}</div>
                <div class="text-down">L ${esc(r.low_val)}</div>
              </td>
              <td class="py-3 px-3 text-right font-mono-num font-bold text-main">${esc(r.cur_val)}</td>
              <td class="py-3 px-3 text-right font-mono-num">
                <div class="font-extrabold ${cls}">${esc(r.mom_pct)}</div>
                <div class="text-[10.5px] text-dim">${esc(r.mom_change)}</div>
              </td>
              <td class="py-3 px-3 text-sub leading-snug">${esc(r.trend_note || "-")}</td>
            </tr>
          `;
        })
        .join("");
    }
  } else {
    const hasPrev = prevDates.length > 0;
    document.getElementById("m_headerTitle").textContent = `${y}년 ${Number(m)}월 월간 매크로 트렌드 비교 리포트`;
    document.getElementById("m_headerSubtitle").textContent = hasPrev
      ? `직전월 마감 (${baseDate}) vs 해당월 누적 (${curDates[0]} ~ ${latestDate} · ${curDates.length}거래일)`
      : `해당월 첫 기록 (${baseDate || "-"}) vs 최신 (${latestDate || "-"} · ${curDates.length}거래일)`;
    document.getElementById("m_periodBadge").textContent = `${curDates.length}일 실시간 집계`;
    document.getElementById("m_thPrevMacro").textContent = hasPrev ? `직전월 마감 (${baseDate.slice(5)})` : `월초 (${baseDate ? baseDate.slice(5) : "-"})`;
    document.getElementById("m_thCurMacro").textContent = `해당월 최신 (${latestDate ? latestDate.slice(5) : "-"})`;

    if (tbody) {
      const rowsHtml = MONTHLY_INDICATORS.map((ind) => {
        const baseVal = baseDate ? getMacroNum(state.allMacroByDate, baseDate, ind.key) : null;
        const curVal = latestDate ? getMacroNum(state.allMacroByDate, latestDate, ind.key) : null;
        const series = curDates
          .map((d) => ({ date: d, val: getMacroNum(state.allMacroByDate, d, ind.key) }))
          .filter((p) => p.val !== null);

        if (curVal === null && !series.length) return "";

        let hi = series[0];
        let lo = series[0];
        series.forEach((p) => {
          if (p.val > hi.val) hi = p;
          if (p.val < lo.val) lo = p;
        });

        const fmt = (v) =>
          v === null ? "-" : ind.unit === "$" ? `$${fmtNum(v)}` : ind.unit === "원" ? `${fmtNum(v)}원` : ind.unit === "%" ? `${fmtNum(v)}%` : fmtNum(v);

        let momHtml = `<span class="text-dim">-</span>`;
        let note = "일별 데이터 자동 집계";
        if (baseVal !== null && curVal !== null) {
          const diff = curVal - baseVal;
          const pct = (diff / baseVal) * 100;
          const cls = deltaCls(pct, ind.invert);
          const sign = diff > 0 ? "+" : "";
          momHtml = `<div class="font-extrabold ${cls}">${sign}${pct.toFixed(2)}%</div><div class="text-[10.5px] text-dim">${sign}${fmtNum(diff)}</div>`;
          if (hi && lo && lo.val > 0) {
            const amp = (((hi.val - lo.val) / lo.val) * 100).toFixed(1);
            const fromHi = (((curVal - hi.val) / hi.val) * 100).toFixed(1);
            note = `월중 변동폭 ${amp}% · 고점(${hi.date.slice(5)}) 대비 ${curVal >= hi.val * 0.995 ? "고점권" : `${fromHi}%`}`;
          }
        }

        return `
          <tr class="hover:bg-slate-800/30 transition cursor-pointer" data-m-ind="${ind.key}" title="클릭하여 하단 추이 차트 보기">
            <td class="py-3 px-3">
              <div class="font-bold text-main">${esc(ind.label)}</div>
              <div class="text-[10.5px] text-dim">${esc(ind.cat)}</div>
            </td>
            <td class="py-3 px-3 text-right font-mono-num text-sub">${esc(fmt(baseVal))}</td>
            <td class="py-3 px-3 text-center font-mono-num text-[11px]">
              ${hi && lo ? `<div class="text-up">H ${esc(fmt(hi.val))} (${hi.date.slice(5)})</div><div class="text-down">L ${esc(fmt(lo.val))} (${lo.date.slice(5)})</div>` : "-"}
            </td>
            <td class="py-3 px-3 text-right font-mono-num font-bold text-main">${esc(fmt(curVal))}</td>
            <td class="py-3 px-3 text-right font-mono-num">${momHtml}</td>
            <td class="py-3 px-3 text-sub">${esc(note)}</td>
          </tr>
        `;
      }).join("");

      tbody.innerHTML = rowsHtml || `<tr><td colspan="6" class="py-8 text-center text-dim">비교할 월간 매크로 데이터가 부족합니다.</td></tr>`;
      tbody.querySelectorAll("[data-m-ind]").forEach((tr) => {
        tr.addEventListener("click", () => {
          state.monthlyChartIndicator = tr.getAttribute("data-m-ind") || "sp500";
          renderMonthlyTrajectory(state, baseDate, curDates);
        });
      });
    }
  }

  renderMonthlyTrajectory(state, baseDate, curDates);
}

export function renderMonthlyTrajectory(state, baseDate, curDates) {
  const indKey = state.monthlyChartIndicator;
  const indMeta = MONTHLY_INDICATORS.find((x) => x.key === indKey) || MONTHLY_INDICATORS[0];
  const metaEl = document.getElementById("m_trajMeta");
  const box = document.getElementById("m_trajectoryChartContainer");
  if (!box) return;

  // Render indicator tabs dynamically for indicators that have data
  const tabsBox = document.getElementById("m-chart-indicator-tabs");
  if (tabsBox) {
    tabsBox.innerHTML = MONTHLY_INDICATORS.map(
      (ind) => `<button type="button" class="seg-btn ${ind.key === indKey ? "active" : ""}" data-ind="${ind.key}">${esc(ind.label.split(" (")[0])}</button>`
    ).join("");
    tabsBox.querySelectorAll("[data-ind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.monthlyChartIndicator = btn.getAttribute("data-ind") || "sp500";
        renderMonthlyTrajectory(state, baseDate, curDates);
      });
    });
  }

  const dates = baseDate && !curDates.includes(baseDate) ? [baseDate, ...curDates] : [...curDates];
  const pts = dates
    .map((d) => ({ date: d, val: getMacroNum(state.allMacroByDate, d, indKey) }))
    .filter((p) => p.val !== null);

  if (!pts.length) {
    if (metaEl) metaEl.textContent = `${indMeta.label} 일별 데이터 없음`;
    box.innerHTML = `<div class="text-center text-xs text-dim py-8">해당 월에 표시할 일별 지표 데이터가 없습니다.</div>`;
    return;
  }

  const vals = pts.map((p) => p.val);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;
  const firstV = pts[0].val;
  const lastV = pts[pts.length - 1].val;
  const totalPct = firstV ? ((lastV - firstV) / firstV) * 100 : 0;

  if (metaEl) {
    metaEl.innerHTML = `
      <span>${esc(indMeta.label)} · 최저 <b>${fmtNum(minV)}</b> ~ 최고 <b>${fmtNum(maxV)}</b> (${pts.length}개 시점)</span>
      <span class="ml-3 font-bold ${deltaCls(totalPct, indMeta.invert)}">구간 변동 ${totalPct >= 0 ? "+" : ""}${totalPct.toFixed(2)}%</span>
    `;
  }

  // Responsive SVG area + bar hybrid chart
  const W = Math.max(640, pts.length * 46);
  const H = 210;
  const padL = 24;
  const padR = 24;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const step = pts.length > 1 ? plotW / (pts.length - 1) : 0;

  const coords = pts.map((p, i) => ({
    ...p,
    x: pts.length > 1 ? padL + i * step : W / 2,
    y: padT + plotH - ((p.val - minV) / span) * plotH
  }));

  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${coords[0].x.toFixed(1)},${padT + plotH} ${poly} ${coords[coords.length - 1].x.toFixed(1)},${padT + plotH}`;
  const strokeColor = (indMeta.invert ? totalPct <= 0 : totalPct >= 0) ? "var(--up-color)" : "var(--down-color)";

  const dotsAndLabels = coords
    .map((c, idx) => {
      const isBase = idx === 0 && baseDate !== curDates[0];
      const isLast = idx === coords.length - 1;
      const valStr = fmtNum(c.val, c.val >= 1000 ? 0 : 2);
      const showLabel = pts.length <= 16 || isBase || isLast || idx % 2 === 0;
      return `
        <g>
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${isLast ? 5 : 3.5}"
                  fill="${isBase ? "#94a3b8" : strokeColor}" stroke="var(--bg-surface-solid)" stroke-width="1.5">
            <title>${esc(c.date)}: ${fmtNum(c.val)}</title>
          </circle>
          ${showLabel ? `<text x="${c.x.toFixed(1)}" y="${(c.y - 9).toFixed(1)}" text-anchor="middle" fill="${isLast ? "var(--text-primary)" : "var(--text-muted)"}" font-size="10" font-family="JetBrains Mono, monospace" font-weight="${isLast ? "700" : "500"}">${esc(valStr)}</text>` : ""}
          <text x="${c.x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-family="JetBrains Mono, monospace">${esc(c.date.slice(5))}</text>
        </g>
      `;
    })
    .join("");

  box.innerHTML = `
    <div class="overflow-x-auto">
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="min-w-full">
        <defs>
          <linearGradient id="monthGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.28" />
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border-color)" stroke-dasharray="3 4" />
        <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="var(--border-color)" stroke-dasharray="3 4" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="var(--border-color)" />
        ${coords.length > 1 ? `<polygon fill="url(#monthGrad)" points="${area}" />` : ""}
        ${coords.length > 1 ? `<polyline fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" points="${poly}" />` : ""}
        ${dotsAndLabels}
      </svg>
    </div>
  `;
}
