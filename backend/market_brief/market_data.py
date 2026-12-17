"""외부 시세/뉴스 수집 (yfinance).

- 배치 다운로드 1회 → 누락 티커만 개별 재시도 (rate-limit·sqlite lock 대응)
- 모든 함수는 실패 시 빈 결과를 반환하고 예외를 올리지 않는다 (하루치 브리핑 전체가 실패하지 않도록)
"""
from __future__ import annotations

import logging
import time
from datetime import date, datetime

import pandas as pd
import yfinance as yf

log = logging.getLogger(__name__)


def _extract_close(df: pd.DataFrame, symbol: str, multi: bool) -> pd.Series | None:
    try:
        sub = df[symbol] if multi else df
        col = "Close" if "Close" in sub.columns else None
        if col is None:
            return None
        s = sub[col].dropna()
        s = s[~s.index.duplicated(keep="last")]
        return s.astype(float) if len(s) else None
    except Exception:  # noqa: BLE001
        return None


def download_closes(symbols: list[str], period: str = "2y", retries: int = 2) -> dict[str, pd.Series]:
    """심볼별 일간 종가 시계열(index=Date)을 반환."""
    symbols = list(dict.fromkeys(s for s in symbols if s))
    out: dict[str, pd.Series] = {}
    if not symbols:
        return out

    try:
        df = yf.download(
            symbols,
            period=period,
            interval="1d",
            group_by="ticker",
            auto_adjust=False,
            progress=False,
            threads=False,  # sqlite tz-cache 'database is locked' 회피
        )
        multi = isinstance(df.columns, pd.MultiIndex)
        for sym in symbols:
            s = _extract_close(df, sym, multi)
            if s is not None and len(s) >= 2:
                out[sym] = s
    except Exception as e:  # noqa: BLE001
        log.warning("배치 다운로드 실패: %s", e)

    missing = [s for s in symbols if s not in out]
    for sym in missing:
        for attempt in range(1, retries + 1):
            try:
                hist = yf.Ticker(sym).history(period=period, auto_adjust=False)
                s = _extract_close(hist, sym, False)
                if s is not None and len(s) >= 2:
                    out[sym] = s
                    break
            except Exception as e:  # noqa: BLE001
                log.warning("[재시도 %s/%s] %s: %s", attempt, retries, sym, e)
            time.sleep(1.5 * attempt)
        if sym not in out:
            log.warning("[시세 누락] %s", sym)

    # 타임존 제거(날짜 단위 비교 일관성)
    for sym, s in out.items():
        idx = pd.to_datetime(s.index)
        if getattr(idx, "tz", None) is not None:
            idx = idx.tz_localize(None)
        out[sym] = pd.Series(s.values, index=idx.normalize(), name=sym)
    return out


def _parse_news_item(item: dict) -> dict | None:
    """yfinance 뉴스는 버전에 따라 구조가 다르므로 두 형식을 모두 지원."""
    content = item.get("content") if isinstance(item.get("content"), dict) else None
    if content:
        title = content.get("title")
        url = (content.get("canonicalUrl") or {}).get("url") or (content.get("clickThroughUrl") or {}).get("url")
        source = (content.get("provider") or {}).get("displayName") or "Yahoo Finance"
        published = content.get("pubDate") or content.get("displayTime")
    else:
        title = item.get("title")
        url = item.get("link")
        source = item.get("publisher") or "Yahoo Finance"
        ts = item.get("providerPublishTime")
        published = datetime.utcfromtimestamp(ts).isoformat() + "Z" if isinstance(ts, (int, float)) else None
    if not title or not url or not str(url).startswith("http"):
        return None
    return {"title": str(title).strip(), "url": str(url).strip(), "source": str(source), "published_at": published}


def fetch_news(symbols: list[str], limit: int = 8) -> list[dict]:
    """실제 존재하는 기사 URL만 수집 (AI 가 URL 을 지어내지 않도록 링크는 전부 여기서 공급)."""
    seen: set[str] = set()
    items: list[dict] = []
    for sym in symbols:
        try:
            raw = yf.Ticker(sym).news or []
        except Exception as e:  # noqa: BLE001
            log.warning("[뉴스 건너뜀] %s: %s", sym, e)
            continue
        for it in raw:
            parsed = _parse_news_item(it) if isinstance(it, dict) else None
            if not parsed or parsed["url"] in seen:
                continue
            seen.add(parsed["url"])
            parsed["related"] = sym
            items.append(parsed)
    items.sort(key=lambda x: x.get("published_at") or "", reverse=True)
    return items[:limit]


def _to_iso(v) -> str | None:
    if isinstance(v, list):
        v = v[0] if v else None
    if isinstance(v, (date, datetime)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, pd.Timestamp):
        return v.strftime("%Y-%m-%d")
    return None


def fetch_events(symbols: list[str], budget_sec: float = 40.0) -> dict[str, dict]:
    """관심종목별 다음 실적 발표일 / 배당락일 (best-effort, 시간 예산 내에서만)."""
    out: dict[str, dict] = {}
    start = time.monotonic()
    for sym in symbols:
        if time.monotonic() - start > budget_sec:
            log.info("[일정 수집] 시간 예산 초과로 중단")
            break
        try:
            cal = yf.Ticker(sym).calendar
            if isinstance(cal, pd.DataFrame):
                cal = {k: v.iloc[0] if len(v) else None for k, v in cal.to_dict(orient="series").items()}
            if not isinstance(cal, dict):
                continue
            ev = {
                "earnings_date": _to_iso(cal.get("Earnings Date")),
                "ex_dividend_date": _to_iso(cal.get("Ex-Dividend Date")),
            }
            if any(ev.values()):
                out[sym] = ev
        except Exception as e:  # noqa: BLE001
            log.debug("[일정 건너뜀] %s: %s", sym, e)
    return out
