"""Unit tests for builders, AI fallback, calendar merge, and storage sanitization."""
from __future__ import annotations

import math

import pandas as pd

from backend.market_brief import ai, builders, pipeline
from backend.market_brief.storage import sanitize_for_json


def _series(vals: list[float], end: str = "2026-12-16") -> pd.Series:
    return pd.Series(vals, index=pd.bdate_range(end=end, periods=len(vals)), dtype=float)


def test_normalize_watchlist_handles_stock_etf_and_legacy_korean():
    us_stock = builders.normalize_watchlist_row(
        {"tv_symbol": "NASDAQ:NVDA", "yf_ticker": "NVDA", "name": "엔비디아", "asset_type": "STOCK", "sector": "AI/반도체"}
    )
    assert us_stock["market"] == "US"
    assert us_stock["currency"] == "USD"
    assert us_stock["asset_label"] == "미국주식"

    kr_etf = builders.normalize_watchlist_row(
        {"tv_symbol": "KRX:379800", "yf_ticker": "379800.KS", "name": "KODEX S&P500", "asset_type": "ETF", "sector": "지수/인덱스"}
    )
    assert kr_etf["market"] == "KR"
    assert kr_etf["currency"] == "KRW"
    assert kr_etf["asset_label"] == "국내 ETF"

    legacy = builders.normalize_watchlist_row(
        {"tv_symbol": "NASDAQ:MSFT", "yf_ticker": "MSFT", "name": "MSFT", "asset_type": "해외주식", "sector": "빅테크"}
    )
    assert legacy["asset_type"] == "STOCK"
    assert legacy["asset_label"] == "미국주식"


def test_heatmap_includes_sp500_sectors_and_watchlist_tiles_for_stock_asset_type():
    """Regression test: Supabase watchlist uses asset_type='STOCK'/'ETF', not '해외주식'."""
    rows = [
        {"tv_symbol": "NASDAQ:NVDA", "yf_ticker": "NVDA", "name": "엔비디아", "asset_type": "STOCK", "sector": "AI/반도체"},
        {"tv_symbol": "KRX:005930", "yf_ticker": "005930.KS", "name": "삼성전자", "asset_type": "STOCK", "sector": "AI/반도체"},
        {"tv_symbol": "AMEX:SCHD", "yf_ticker": "SCHD", "name": "SCHD", "asset_type": "ETF", "sector": "배당/인컴"},
    ]
    closes = {
        "NVDA": _series([100.0] * 60 + [105.0]),
        "005930.KS": _series([70000.0] * 60 + [72100.0]),
        "SCHD": _series([80.0] * 60 + [79.2]),
        "XLK": _series([200.0] * 60 + [206.0]),
        "XLF": _series([50.0] * 60 + [49.5]),
    }
    sector_map = builders.build_sector_map(closes)
    wl_items = builders.build_watchlist_items(rows, closes, {})
    hm = builders.build_heatmap(sector_map, wl_items, "2026-12-17", "2026-12-16")

    assert len(hm["sp500_sectors"]) == 2
    assert len(hm["watchlist_groups"]) == 2
    total_tiles = sum(len(g["tiles"]) for g in hm["watchlist_groups"])
    assert total_tiles == 3
    # Legacy sectors mirror must also be non-empty
    assert sum(len(s["tiles"]) for s in hm["sectors"]) == 3


def test_calendar_merge_normalizes_korean_importance_and_adds_earnings():
    ai_events = [
        {"date": "2026-12-19", "title": "미국 PCE 물가지수", "importance": "매우 높음"},
        {"date": "2026-12-18", "title": "신규 실업수당", "importance": "보통"},
    ]
    wl_items = [
        {"ticker": "UNH", "name": "유나이티드 헬스", "earnings_date": "2027-01-12", "ex_dividend_date": "2026-12-22"},
        {"ticker": "FAR", "name": "먼 일정", "earnings_date": "2027-06-01", "ex_dividend_date": None},
    ]
    merged = pipeline.merge_calendar_events(ai_events, wl_items, "2026-12-17")
    assert [e["importance"] for e in merged[:2]] == ["MEDIUM", "HIGH"]
    titles = [e["title"] for e in merged]
    assert any("유나이티드 헬스" in t and "실적" in t for t in titles)
    assert any("배당락" in t for t in titles)
    assert not any("먼 일정" in t for t in titles)


def test_fallback_ai_output_and_json_sanitizer():
    macro = [{"key": "sp500", "name": "S&P 500", "display_val": "7,000.00", "change_pct": 1.2}]
    sectors = [{"name": "정보기술", "change_pct": 2.5}, {"name": "에너지", "change_pct": -1.1}]
    wl = [{"ticker": "NVDA", "name": "엔비디아", "change_pct": 3.4, "rsi14": 33.0, "dd_52w": -40.0, "vs_ma200": -20.0}]
    movers = {"gainers": [{"ticker": "NVDA", "name": "엔비디아", "change_pct": 3.4}], "losers": []}

    fb = ai.fallback_output(macro, sectors, wl, movers, {"score": 45, "label": "중립"})
    assert "S&P 500" in fb["headline"]
    assert len(fb["takeaways"]) == 3
    assert len(fb["watchlist_comments"]) == 1

    dirty = {"ok": 1.5, "bad_nan": float("nan"), "bad_inf": math.inf, "nested": [float("-inf"), 2]}
    clean = sanitize_for_json(dirty)
    assert clean == {"ok": 1.5, "bad_nan": None, "bad_inf": None, "nested": [None, 2]}


def test_spcx_reclassified_and_holding_flags_and_point_in_time_slicing():
    from backend.market_brief.config import DEFAULT_WATCHLIST

    assert len(DEFAULT_WATCHLIST) == 30
    assert sum(1 for w in DEFAULT_WATCHLIST if w["is_holding"]) == 20
    assert sum(1 for w in DEFAULT_WATCHLIST if not w["is_holding"]) == 10

    spcx = builders.normalize_watchlist_row(
        {"tv_symbol": "NASDAQ:SPCX", "yf_ticker": "SPCX", "name": "스페이스X", "asset_type": "STOCK", "sector": "기타"}
    )
    assert spcx["sector"] == "우주항공/방산"
    assert spcx["is_holding"] is True

    crwd = builders.normalize_watchlist_row(
        {"tv_symbol": "NASDAQ:CRWD", "yf_ticker": "CRWD", "name": "크라우드스트라이크", "asset_type": "STOCK", "sector": "사이버보안"}
    )
    assert crwd["is_holding"] is False

    # Point-in-time cutoff: US < target_date, KR <= target_date
    closes = {
        "NVDA": _series([100, 102, 105, 110, 120], end="2026-12-04"),
        "005930.KS": _series([60000, 61000, 62000, 63000, 64000], end="2026-12-04"),
    }
    sliced = pipeline.slice_closes_as_of(closes, "2026-12-02")
    assert sliced["NVDA"].index[-1].strftime("%Y-%m-%d") == "2026-12-01"
    assert sliced["005930.KS"].index[-1].strftime("%Y-%m-%d") == "2026-12-02"

