"""원시 시세 → 저장용 payload 조립."""
from __future__ import annotations

import pandas as pd

from . import analytics as an
from .config import HOLDING_TICKERS, MACRO_TICKERS, SECTOR_ETFS, SECTOR_OVERRIDES, SPARKLINE_DAYS


# ---------------------------------------------------------------- 공통 포맷
def format_value(v: float | None, unit: str) -> str:
    if v is None:
        return "-"
    if unit == "$":
        return f"${v:,.2f}"
    if unit == "원":
        return f"{v:,.2f}원"
    if unit == "%":
        return f"{v:.2f}%"
    return f"{v:,.2f}"


def delta_text(diff: float | None, pct: float | None, unit: str = "") -> str:
    if diff is None or pct is None:
        return "-"
    arrow = "▲ +" if diff > 0 else ("▼ " if diff < 0 else "")
    suffix = "%p" if unit == "%" else ("원" if unit == "원" else "")
    return f"{arrow}{diff:,.2f}{suffix} ({'+' if pct > 0 else ''}{pct:.2f}%)"


# ---------------------------------------------------------------- 매크로 지표
def build_macro_items(closes: dict[str, pd.Series]) -> list[dict]:
    """기존 macro_data 스키마(key/name/symbol/price/display_val/change_pct/delta_text/note) 호환 + 확장 필드."""
    items = []
    for t in MACRO_TICKERS:
        s = closes.get(t.symbol)
        if s is None or len(s) < 2:
            continue
        price, diff, pct = an.last_change(s)
        if price is None or pct is None:
            continue
        items.append({
            "key": t.key,
            "name": t.name,
            "symbol": t.symbol,
            "category": t.category,
            "unit": t.unit,
            "invert": t.invert,
            "price": round(price, 2),
            "display_val": format_value(price, t.unit),
            "change_pct": pct,
            "delta_text": delta_text(diff, pct, t.unit),
            "ret_1m": an.period_return(s, 30),
            "ret_ytd": an.ytd_return(s),
            "spark": an.sparkline(s, 22),
            "note": f"최근 마감 ({s.index[-1].strftime('%m/%d')})",
            "last_date": s.index[-1].strftime("%Y-%m-%d"),
        })
    return items


# ---------------------------------------------------------------- 관심종목
ASSET_LABELS = {
    ("STOCK", "US"): "미국주식",
    ("STOCK", "KR"): "국내주식",
    ("ETF", "US"): "미국 ETF",
    ("ETF", "KR"): "국내 ETF",
}

# 레거시 한글 asset_type 값 호환
_ASSET_ALIASES = {"해외주식": "STOCK", "국내주식": "STOCK", "주식": "STOCK", "ETF": "ETF", "etf": "ETF"}


def normalize_watchlist_row(row: dict) -> dict:
    tv = str(row.get("tv_symbol") or "")
    ticker = str(row.get("yf_ticker") or "").strip()
    market = "KR" if tv.startswith("KRX:") or ticker.endswith((".KS", ".KQ")) else "US"
    raw_type = str(row.get("asset_type") or "STOCK").strip()
    asset_type = _ASSET_ALIASES.get(raw_type, raw_type.upper() if raw_type.upper() in ("STOCK", "ETF") else "STOCK")
    raw_sector = (row.get("sector") or "기타").strip() or "기타"
    sector = SECTOR_OVERRIDES.get(ticker.upper(), raw_sector) if raw_sector == "기타" else raw_sector
    is_holding = row.get("is_holding")
    if is_holding is None:
        is_holding = ticker.upper() in HOLDING_TICKERS
    return {
        "ticker": ticker,
        "tv_symbol": tv,
        "name": row.get("name") or ticker,
        "market": market,
        "currency": "KRW" if market == "KR" else "USD",
        "asset_type": asset_type,
        "asset_label": ASSET_LABELS.get((asset_type, market), asset_type),
        "sector": sector,
        "is_holding": bool(is_holding),
    }


def build_watchlist_items(rows: list[dict], closes: dict[str, pd.Series], events: dict[str, dict]) -> list[dict]:
    items = []
    for row in rows:
        base = normalize_watchlist_row(row)
        s = closes.get(base["ticker"])
        if s is not None and len(s) >= 2:
            m = an.ticker_metrics(s)
            m["signals"] = an.build_signals(m)
            m["spark"] = an.sparkline(s, SPARKLINE_DAYS)
        else:
            m = {"price": None, "change_pct": None, "signals": [], "spark": []}
        base.update(m)
        base.update(events.get(base["ticker"], {}))
        items.append(base)
    return items


def pick_movers(items: list[dict], n: int = 4) -> dict:
    valid = [w for w in items if w.get("change_pct") is not None]
    gainers = sorted([w for w in valid if w["change_pct"] > 0], key=lambda w: -w["change_pct"])[:n]
    losers = sorted([w for w in valid if w["change_pct"] < 0], key=lambda w: w["change_pct"])[:n]

    def slim(w):
        return {
            "ticker": w["ticker"], "name": w["name"], "market": w["asset_label"],
            "change_pct": w["change_pct"], "price": w.get("price"), "currency": w.get("currency"),
            "reason": "",
        }

    return {"gainers": [slim(w) for w in gainers], "losers": [slim(w) for w in losers]}


# ---------------------------------------------------------------- 섹터맵
def build_sector_map(closes: dict[str, pd.Series]) -> list[dict]:
    out = []
    for etf in SECTOR_ETFS:
        s = closes.get(etf.symbol)
        if s is None or len(s) < 2:
            continue
        price, _, pct = an.last_change(s)
        out.append({
            "symbol": etf.symbol,
            "name": etf.name,
            "name_en": etf.name_en,
            "weight": etf.weight,
            "price": round(price, 2) if price else None,
            "change_pct": pct,
            "ret_1w": an.period_return(s, 7),
            "ret_1m": an.period_return(s, 30),
            "ret_3m": an.period_return(s, 91),
            "ret_ytd": an.ytd_return(s),
            "vs_ma50": (round((float(s.iloc[-1]) / float(s.iloc[-50:].mean()) - 1) * 100, 2) if len(s) >= 50 else None),
        })
    return out


def build_heatmap(sector_map: list[dict], wl_items: list[dict], date_str: str, us_close: str | None) -> dict:
    """heatmap_data v2.

    - sp500_sectors : S&P 500 11개 섹터(ETF 대용) 당일 등락 — 실제 '당일 섹터맵'
    - watchlist_groups : 관심종목을 사용자 섹터별로 묶은 타일 (미국·한국 모두 포함)
    - sectors : 구버전 프런트 호환용 (title/badge/tiles)
    """
    groups: dict[str, list[dict]] = {}
    for w in wl_items:
        if w.get("change_pct") is None:
            continue
        groups.setdefault(w["sector"], []).append({
            "ticker": w["ticker"], "name": w["name"], "market": w["market"], "currency": w["currency"],
            "price": w.get("price"), "change_pct": w["change_pct"], "is_holding": w.get("is_holding", False),
        })
    wl_groups = []
    for sector, tiles in groups.items():
        tiles.sort(key=lambda t: -(t["change_pct"] or 0))
        avg = round(sum(t["change_pct"] for t in tiles) / len(tiles), 2)
        wl_groups.append({"sector": sector, "avg_change": avg, "tiles": tiles})
    wl_groups.sort(key=lambda g: -len(g["tiles"]))

    up = sum(1 for s in sector_map if (s.get("change_pct") or 0) > 0)
    summary = (
        f"{date_str} 브리핑 · 미국 {us_close or '최근'} 마감 기준 · S&P 500 11개 섹터 중 {up}개 상승"
        if sector_map else f"{date_str} 관심종목 마감 스냅샷"
    )
    legacy = [{"title": g["sector"], "badge": f"평균 {g['avg_change']:+.2f}%", "tiles": g["tiles"]} for g in wl_groups]
    return {
        "version": 2,
        "sp500_sectors": sector_map,
        "watchlist_groups": wl_groups,
        "sectors": legacy,
        "finviz_html": "",
        "summary_bar": summary,
    }
