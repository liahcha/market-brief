"""Unit tests for backend.market_brief.analytics."""
from __future__ import annotations

import numpy as np
import pandas as pd

from backend.market_brief import analytics as an


def _make_series(values: list[float], end: str = "2026-12-16") -> pd.Series:
    idx = pd.bdate_range(end=end, periods=len(values))
    return pd.Series(values, index=idx, dtype=float)


def test_last_change_and_returns():
    s = _make_series([100.0 + i for i in range(260)])
    close, diff, pct = an.last_change(s)
    assert close == 359.0
    assert diff == 1.0
    assert pct == round(1.0 / 358.0 * 100, 2)
    assert an.period_return(s, 30) > 0
    assert an.ytd_return(s) > 0


def test_rsi_bounds_on_monotonic_series():
    up = _make_series([100.0 + i * 2.0 for i in range(40)])
    down = _make_series([200.0 - i * 2.0 for i in range(40)])
    assert an.rsi(up) == 100.0
    assert an.rsi(down) < 5.0


def test_max_drawdown_and_52w_range():
    vals = [100.0] * 10 + [200.0] * 5 + [150.0] * 5
    s = _make_series(vals)
    assert an.max_drawdown(s) == -25.0
    r = an.range_52w(s)
    assert r["high_52w"] == 200.0
    assert r["low_52w"] == 100.0
    assert r["dd_52w"] == -25.0
    assert r["range_pos_52w"] == 50.0


def test_build_signals_oversold_and_downtrend():
    m = {
        "rsi14": 26.4,
        "vs_ma200": -18.0,
        "vs_ma50": -9.0,
        "ma50": 150.0,
        "ma200": 180.0,
        "dd_52w": -34.2,
        "vol_1y": 32.0,
        "change_pct": 6.5,
        "cross": "dead",
    }
    labels = [s["label"] for s in an.build_signals(m)]
    assert any("과매도" in l for l in labels)
    assert any("하락추세" in l for l in labels)
    assert any("데드크로스" in l for l in labels)
    assert any("이례적 변동" in l for l in labels)


def test_market_regime_and_correlation():
    n = 240
    up = _make_series([100 + i * 0.5 for i in range(n)])
    vix = _make_series([15.0] * n)
    us10y = _make_series([4.2] * n)
    us3m = _make_series([3.6] * n)
    sectors = {f"XL{i}": _make_series([50 + j * 0.2 for j in range(n)]) for i in range(5)}

    regime = an.market_regime(up, up, vix, us10y, us3m, sectors)
    assert regime is not None
    assert 60 <= regime["score"] <= 100
    assert len(regime["components"]) == 6

    rng = np.random.default_rng(42)
    base = 100 + np.cumsum(rng.normal(0.1, 1.0, n))
    same = base * 1.5 + rng.normal(0, 0.2, n)
    inv = 300 - base
    corr = an.correlation_matrix(
        {"A": _make_series(base.tolist()), "B": _make_series(same.tolist()), "C": _make_series(inv.tolist())},
        days=90,
    )
    assert corr is not None
    assert corr["tickers"] == ["A", "B", "C"]
    assert corr["matrix"][0][1] > 0.9
    assert corr["matrix"][0][2] < -0.9
