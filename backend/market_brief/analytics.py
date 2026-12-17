"""순수 계산 함수 모음 (외부 I/O 없음 → 단위 테스트 대상).

모든 입력은 날짜 오름차순 pandas Series(종가), 모든 출력은 JSON 직렬화 가능한 float/None.
"""
from __future__ import annotations

import math
from datetime import timedelta

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def _f(v, nd: int = 2):
    """float 정리: NaN/inf → None, 반올림."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return round(x, nd) if math.isfinite(x) else None


def last_change(s: pd.Series) -> tuple[float | None, float | None, float | None]:
    """(종가, 전일대비, 전일대비%)."""
    if s is None or len(s) < 2:
        return (_f(s.iloc[-1]) if s is not None and len(s) else None, None, None)
    c, p = float(s.iloc[-1]), float(s.iloc[-2])
    if p == 0:
        return _f(c), None, None
    return _f(c, 4), _f(c - p, 4), _f((c - p) / p * 100)


def period_return(s: pd.Series, days: int) -> float | None:
    """달력일 기준 N일 전(그 이전 마지막 거래일) 대비 수익률 %."""
    if s is None or len(s) < 2:
        return None
    end = s.index[-1]
    base = s[s.index <= end - timedelta(days=days)]
    if base.empty:
        return None
    b = float(base.iloc[-1])
    return _f((float(s.iloc[-1]) / b - 1) * 100) if b else None


def ytd_return(s: pd.Series) -> float | None:
    if s is None or len(s) < 2:
        return None
    end = s.index[-1]
    prev_year = s[s.index < pd.Timestamp(year=end.year, month=1, day=1)]
    if prev_year.empty:
        return None
    b = float(prev_year.iloc[-1])
    return _f((float(s.iloc[-1]) / b - 1) * 100) if b else None


def sma(s: pd.Series, n: int) -> float | None:
    if s is None or len(s) < n:
        return None
    return _f(s.iloc[-n:].mean(), 4)


def rsi(s: pd.Series, n: int = 14) -> float | None:
    """Wilder RSI."""
    if s is None or len(s) < n + 1:
        return None
    delta = s.diff().dropna()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / n, adjust=False, min_periods=n).mean().iloc[-1]
    avg_loss = loss.ewm(alpha=1 / n, adjust=False, min_periods=n).mean().iloc[-1]
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    rs = avg_gain / avg_loss
    return _f(100 - 100 / (1 + rs), 1)


def annualized_vol(s: pd.Series, window: int = TRADING_DAYS) -> float | None:
    if s is None or len(s) < 21:
        return None
    r = s.pct_change().dropna().iloc[-window:]
    return _f(r.std(ddof=1) * math.sqrt(TRADING_DAYS) * 100, 1)


def max_drawdown(s: pd.Series, window: int = TRADING_DAYS) -> float | None:
    """구간 내 최대 낙폭 % (음수)."""
    if s is None or len(s) < 2:
        return None
    w = s.iloc[-window:]
    peak = w.cummax()
    dd = (w / peak - 1) * 100
    return _f(dd.min())


def range_52w(s: pd.Series) -> dict:
    if s is None or len(s) < 2:
        return {"high_52w": None, "low_52w": None, "dd_52w": None, "range_pos_52w": None}
    end = s.index[-1]
    w = s[s.index > end - timedelta(days=365)]
    hi, lo, c = float(w.max()), float(w.min()), float(s.iloc[-1])
    return {
        "high_52w": _f(hi, 4),
        "low_52w": _f(lo, 4),
        "dd_52w": _f((c / hi - 1) * 100) if hi else None,
        "range_pos_52w": _f((c - lo) / (hi - lo) * 100, 1) if hi > lo else None,
    }


def recent_cross(s: pd.Series, fast: int = 50, slow: int = 200, lookback: int = 10) -> str | None:
    """최근 lookback 거래일 안에 골든/데드 크로스 발생 여부."""
    if s is None or len(s) < slow + lookback:
        return None
    f = s.rolling(fast).mean()
    sl = s.rolling(slow).mean()
    diff = (f - sl).dropna().iloc[-(lookback + 1):]
    if len(diff) < 2:
        return None
    signs = np.sign(diff.values)
    for i in range(1, len(signs)):
        if signs[i - 1] <= 0 < signs[i]:
            return "golden"
        if signs[i - 1] >= 0 > signs[i]:
            return "dead"
    return None


def ticker_metrics(s: pd.Series) -> dict:
    close, diff, chg = last_change(s)
    ma20, ma50, ma200 = sma(s, 20), sma(s, 50), sma(s, 200)
    m = {
        "price": close,
        "change": diff,
        "change_pct": chg,
        "last_date": s.index[-1].strftime("%Y-%m-%d") if s is not None and len(s) else None,
        "ret_1w": period_return(s, 7),
        "ret_1m": period_return(s, 30),
        "ret_3m": period_return(s, 91),
        "ret_6m": period_return(s, 182),
        "ret_ytd": ytd_return(s),
        "ret_1y": period_return(s, 365),
        "ma20": ma20,
        "ma50": ma50,
        "ma200": ma200,
        "vs_ma50": _f((close / ma50 - 1) * 100) if close and ma50 else None,
        "vs_ma200": _f((close / ma200 - 1) * 100) if close and ma200 else None,
        "rsi14": rsi(s),
        "vol_1y": annualized_vol(s),
        "mdd_1y": max_drawdown(s),
        "cross": recent_cross(s),
    }
    m.update(range_52w(s))
    return m


def build_signals(m: dict) -> list[dict]:
    """룰 기반 기술적 신호. tone: pos(긍정) / neg(부정) / neutral."""
    sig: list[dict] = []
    rsi_v, vs200, vs50, dd = m.get("rsi14"), m.get("vs_ma200"), m.get("vs_ma50"), m.get("dd_52w")
    if rsi_v is not None:
        if rsi_v <= 30:
            sig.append({"label": f"과매도 RSI {rsi_v:.0f}", "tone": "pos"})
        elif rsi_v >= 70:
            sig.append({"label": f"과매수 RSI {rsi_v:.0f}", "tone": "neg"})
    if vs200 is not None and vs50 is not None and m.get("ma50") and m.get("ma200"):
        if vs200 > 0 and m["ma50"] > m["ma200"]:
            sig.append({"label": "상승추세(정배열)", "tone": "pos"})
        elif vs200 < 0 and m["ma50"] < m["ma200"]:
            sig.append({"label": "하락추세(역배열)", "tone": "neg"})
        elif vs200 < 0:
            sig.append({"label": "200일선 하회", "tone": "neg"})
    if m.get("cross") == "golden":
        sig.append({"label": "골든크로스(50/200)", "tone": "pos"})
    elif m.get("cross") == "dead":
        sig.append({"label": "데드크로스(50/200)", "tone": "neg"})
    if dd is not None:
        if dd >= -3:
            sig.append({"label": "52주 고점 근접", "tone": "pos"})
        elif dd <= -30:
            sig.append({"label": f"고점대비 {dd:.0f}%", "tone": "neg"})
        elif dd <= -20:
            sig.append({"label": f"고점대비 {dd:.0f}% 조정", "tone": "neutral"})
    vol, chg = m.get("vol_1y"), m.get("change_pct")
    if vol and chg is not None:
        daily_sigma = vol / math.sqrt(TRADING_DAYS)
        if daily_sigma > 0 and abs(chg) >= 2.5 * daily_sigma:
            sig.append({"label": f"이례적 변동 ({abs(chg) / daily_sigma:.1f}σ)", "tone": "neutral"})
    return sig


def sparkline(s: pd.Series, days: int = 66) -> list[float]:
    if s is None or not len(s):
        return []
    w = s.iloc[-days:]
    nd = 2 if float(w.iloc[-1]) < 1000 else 0
    return [_f(v, nd) for v in w.values]


def clamp(v: float, lo: float = 0, hi: float = 100) -> float:
    return max(lo, min(hi, v))


def regime_label(score: float) -> tuple[str, str]:
    if score >= 70:
        return "강세 (Risk-On)", "pos"
    if score >= 55:
        return "우호적", "pos"
    if score >= 45:
        return "중립", "neutral"
    if score >= 30:
        return "경계", "neg"
    return "위험회피 (Risk-Off)", "neg"


def market_regime(
    spx: pd.Series | None,
    kospi: pd.Series | None,
    vix: pd.Series | None,
    us10y: pd.Series | None,
    us3m: pd.Series | None,
    sector_closes: dict[str, pd.Series],
) -> dict | None:
    """6개 구성요소(각 0~100, 높을수록 위험선호 우호)의 평균으로 '시장 온도'를 산출.

    투자 권유가 아닌 상황 인식용 휴리스틱이다.
    """
    comps: list[dict] = []

    def add(key, label, score, value, note):
        comps.append({"key": key, "label": label, "score": round(clamp(score)), "value": value, "note": note})

    if spx is not None and len(spx) >= 200:
        ma200 = spx.iloc[-200:].mean()
        d = (spx.iloc[-1] / ma200 - 1) * 100
        add("trend", "S&P 500 추세", 50 + d * 5, f"200일선 대비 {d:+.1f}%",
            "200일 이동평균 위에 있으면 장기 상승 추세로 해석")
        r1m = period_return(spx, 30)
        if r1m is not None:
            add("momentum", "S&P 500 모멘텀", 50 + r1m * 5, f"1개월 {r1m:+.1f}%", "최근 1개월 수익률 기반 단기 추세")
    if kospi is not None and len(kospi) >= 200:
        ma200k = kospi.iloc[-200:].mean()
        dk = (kospi.iloc[-1] / ma200k - 1) * 100
        add("kr_trend", "코스피 추세", 50 + dk * 4, f"200일선 대비 {dk:+.1f}%", "국내 증시 장기 추세")
    if vix is not None and len(vix):
        v = float(vix.iloc[-1])
        add("volatility", "변동성 (VIX)", 100 - (v - 10) * 3.5, f"VIX {v:.1f}", "20 이하 안정 · 30 이상 공포 구간")
    if sector_closes:
        above = total = 0
        for s in sector_closes.values():
            if s is not None and len(s) >= 50:
                total += 1
                above += int(s.iloc[-1] > s.iloc[-50:].mean())
        if total:
            pct = above / total * 100
            add("breadth", "시장 폭 (섹터)", pct, f"{above}/{total} 섹터 50일선 위",
                "상승이 소수 섹터에 쏠리지 않고 넓게 퍼져 있는지")
    if us10y is not None and us3m is not None and len(us10y) and len(us3m):
        spread = float(us10y.iloc[-1]) - float(us3m.iloc[-1])
        add("curve", "장단기 금리차", 50 + spread * 25, f"10Y-3M {spread:+.2f}%p",
            "역전(음수)은 역사적으로 경기 둔화 선행 신호")

    if not comps:
        return None
    score = round(sum(c["score"] for c in comps) / len(comps))
    label, tone = regime_label(score)
    return {"score": score, "label": label, "tone": tone, "components": comps}


def correlation_matrix(closes: dict[str, pd.Series], days: int = 90) -> dict | None:
    """일간 수익률 상관계수 (공통 거래일 기준, 한국/미국 휴장일 차이는 inner-join 으로 정렬)."""
    series = {k: v for k, v in closes.items() if v is not None and len(v) > days // 2}
    if len(series) < 2:
        return None
    df = pd.DataFrame(series).sort_index()
    rets = df.pct_change(fill_method=None).iloc[-days:]
    rets = rets.dropna(axis=1, thresh=int(days * 0.6))
    if rets.shape[1] < 2:
        return None
    corr = rets.corr(min_periods=int(days * 0.5))
    tickers = list(corr.columns)
    matrix = [[_f(corr.loc[a, b]) for b in tickers] for a in tickers]
    return {"window_days": days, "tickers": tickers, "matrix": matrix}
