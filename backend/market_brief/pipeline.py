"""Market Brief 일간 브리핑 파이프라인 오케스트레이터."""
from __future__ import annotations

import argparse
import logging
import sys
from datetime import timedelta

import pandas as pd

from . import SCHEMA_VERSION, ai, analytics as an, builders, market_data
from .config import (
    CORRELATION_DAYS,
    DEFAULT_WATCHLIST,
    HISTORY_PERIOD,
    MACRO_TICKERS,
    SECTOR_ETFS,
    load_settings,
)
from .storage import SupabaseStore, sanitize_for_json, save_json_snapshot

log = logging.getLogger("market_brief")

VERIFIED_YOUTUBE_LINKS = [
    {"title": "한경 글로벌마켓 공식 채널 (개장전·마감시황)", "source": "한경 글로벌마켓", "url": "https://www.youtube.com/@hkglobalmarket"},
    {"title": "삼프로TV 경제의신과함께", "source": "삼프로TV", "url": "https://www.youtube.com/@3protv"},
]

_IMPORTANCE_MAP = {
    "매우 높음": "HIGH",
    "높음": "HIGH",
    "HIGH": "HIGH",
    "보통": "MEDIUM",
    "MEDIUM": "MEDIUM",
    "낮음": "LOW",
    "LOW": "LOW",
}


def normalize_importance(val: str | None) -> str:
    if not val:
        return "MEDIUM"
    key = str(val).strip().upper()
    return _IMPORTANCE_MAP.get(key) or _IMPORTANCE_MAP.get(str(val).strip(), "MEDIUM")


def merge_calendar_events(
    ai_events: list[dict], wl_items: list[dict], target_date: str
) -> list[dict]:
    """AI 거시 일정 + 관심종목 실적/배당락 일정을 날짜순으로 병합."""
    events: list[dict] = []
    seen: set[tuple[str, str]] = set()

    for ev in ai_events or []:
        d = str(ev.get("date") or "").strip()
        title = str(ev.get("title") or "").strip()
        if not d or not title:
            continue
        key = (d, title)
        if key in seen:
            continue
        seen.add(key)
        events.append({
            "date": d,
            "title": title,
            "importance": normalize_importance(ev.get("importance")),
            "kind": "macro",
        })

    # 기준일 기준 앞으로 45일 내 관심종목 실적/배당락 일정 자동 추가
    try:
        from datetime import date as dt_date

        base_d = dt_date.fromisoformat(target_date)
        limit_d = (base_d + timedelta(days=45)).isoformat()
    except ValueError:
        limit_d = "9999-12-31"

    for w in wl_items:
        ed = w.get("earnings_date")
        if ed and target_date <= ed <= limit_d:
            title = f"{w['name']} ({w['ticker']}) 실적 발표 예정"
            if (ed, title) not in seen:
                seen.add((ed, title))
                events.append({"date": ed, "title": title, "importance": "HIGH", "kind": "earnings"})
        xd = w.get("ex_dividend_date")
        if xd and target_date <= xd <= limit_d:
            title = f"{w['name']} ({w['ticker']}) 배당락일"
            if (xd, title) not in seen:
                seen.add((xd, title))
                events.append({"date": xd, "title": title, "importance": "LOW", "kind": "dividend"})

    events.sort(key=lambda e: (e["date"], 0 if e["importance"] == "HIGH" else 1 if e["importance"] == "MEDIUM" else 2))
    return events[:12]


def slice_closes_as_of(closes: dict[str, pd.Series], target_date: str) -> dict[str, pd.Series]:
    """기준일(KST 오전 브리핑) 시점의 종가만 남기도록 시계열을 절단 (과거 백필 시 미래 데이터 누수 방지).

    - 미국/글로벌 심볼: KST 오전 기준 전일 마감 (< target_date)
    - 한국 심볼(.KS/.KQ/^KS11/^KQ11) 및 환율(KRW=X): 기준일 당일까지 (<= target_date)
    """
    cutoff = pd.Timestamp(target_date)
    kr_syms = {"^KS11", "^KQ11", "KRW=X"}
    sliced: dict[str, pd.Series] = {}
    for sym, s in closes.items():
        if s is None or s.empty:
            continue
        is_kr_or_fx = sym in kr_syms or sym.endswith((".KS", ".KQ"))
        sub = s[s.index <= cutoff] if is_kr_or_fx else s[s.index < cutoff]
        if len(sub) >= 2:
            sliced[sym] = sub
    return sliced


def run_pipeline(
    *,
    target_date: str | None = None,
    dry_run: bool = False,
    use_ai: bool = True,
    output_path: str | None = None,
    preloaded_closes: dict[str, pd.Series] | None = None,
    preloaded_watchlist: list[dict] | None = None,
    skip_monthly_sync: bool = False,
    skip_external_extras: bool = False,
) -> dict:
    settings = load_settings(target_date)
    log.info("=== Market Brief 파이프라인 v%d 시작 (기준일: %s, dry_run=%s) ===",
             SCHEMA_VERSION, settings.target_date, dry_run)

    store = SupabaseStore(settings.supabase_url, settings.supabase_key) if settings.has_supabase else None
    watchlist_rows = (
        list(preloaded_watchlist)
        if preloaded_watchlist is not None
        else (store.fetch_watchlist() if store else list(DEFAULT_WATCHLIST))
    )
    log.info("관심종목 %d개 로드 완료", len(watchlist_rows))

    # 1. 모든 심볼 수집 (또는 사전 다운로드된 시계열을 기준일 시점으로 슬라이싱)
    macro_syms = [t.symbol for t in MACRO_TICKERS]
    sector_syms = [e.symbol for e in SECTOR_ETFS]
    wl_syms = [r.get("yf_ticker", "") for r in watchlist_rows]
    all_syms = list(dict.fromkeys(macro_syms + sector_syms + wl_syms))

    raw_closes = preloaded_closes if preloaded_closes is not None else market_data.download_closes(all_syms, period=HISTORY_PERIOD)
    closes = slice_closes_as_of(raw_closes, settings.target_date)
    log.info("시세 준비 완료: %d / %d 심볼 (기준일 %s)", len(closes), len(all_syms), settings.target_date)

    # 2. 지표 및 분석 계산
    macro_data = builders.build_macro_items(closes)
    sector_map = builders.build_sector_map(closes)
    if skip_external_extras:
        wl_events = {}
    else:
        event_syms = [
            r.get("yf_ticker", "")
            for r in watchlist_rows
            if r.get("yf_ticker")
            and not str(r.get("yf_ticker")).endswith((".KS", ".KQ"))
            and str(r.get("asset_type", "")).upper() != "ETF"
        ]
        wl_events = market_data.fetch_events(event_syms)
    wl_items = builders.build_watchlist_items(watchlist_rows, closes, wl_events)
    movers = builders.pick_movers(wl_items, n=4)

    us_close_date = next((m.get("last_date") for m in macro_data if m["key"] == "sp500"), None)
    kr_close_date = next((m.get("last_date") for m in macro_data if m["key"] == "kospi"), None)

    sector_closes = {e.symbol: closes[e.symbol] for e in SECTOR_ETFS if e.symbol in closes}
    regime = an.market_regime(
        spx=closes.get("^GSPC"),
        kospi=closes.get("^KS11"),
        vix=closes.get("^VIX"),
        us10y=closes.get("^TNX"),
        us3m=closes.get("^IRX"),
        sector_closes=sector_closes,
    )

    # 주요 관심종목 + 대표 지수 90일 상관관계 매트릭스 (상위 16개 — 보유 + 신규 테마 포함)
    corr_candidates: dict[str, object] = {}
    for sym, label in [("^GSPC", "S&P500"), ("^KS11", "KOSPI"), ("KRW=X", "USD/KRW"), ("GC=F", "GOLD")]:
        if sym in closes:
            corr_candidates[label] = closes[sym]
    for w in wl_items:
        if len(corr_candidates) >= 16:
            break
        if w["ticker"] in closes and w["ticker"] not in corr_candidates:
            corr_candidates[w["ticker"].replace(".KS", "")] = closes[w["ticker"]]
    correlation = an.correlation_matrix(corr_candidates, days=CORRELATION_DAYS)

    heatmap_data = builders.build_heatmap(sector_map, wl_items, settings.target_date, us_close_date)

    # 3. 검증된 실제 뉴스 URL 수집 (과거 백필 시 생략)
    if skip_external_extras:
        verified_news = []
    else:
        news_seed = ["^GSPC", "^IXIC"] + [m["ticker"] for m in movers["gainers"][:2] + movers["losers"][:1]]
        verified_news = market_data.fetch_news(news_seed, limit=6)

    # 4. AI 요약 생성 (실패 시 규칙 기반 폴백)
    ai_model_used = "rule-fallback"
    ai_result: dict
    if use_ai and settings.has_gemini:
        prompt = ai.build_prompt(settings.target_date, macro_data, sector_map, wl_items, movers, regime)
        try:
            ai_result, ai_model_used = ai.generate(settings.gemini_key, settings.gemini_models, prompt)
        except Exception as e:  # noqa: BLE001
            log.error("Gemini 호출 최종 실패, 규칙 기반 요약으로 대체합니다: %s", e)
            ai_result = ai.fallback_output(macro_data, sector_map, wl_items, movers, regime)
    else:
        log.info("AI 비활성 또는 GEMINI_API_KEY 미설정 — 규칙 기반 요약 생성")
        ai_result = ai.fallback_output(macro_data, sector_map, wl_items, movers, regime)

    # 5. 특징주 사유 + 관심종목 코멘트 병합 (숫자는 전부 코드 확정값 유지)
    mover_reason_map = {n["ticker"].upper(): n["text"] for n in ai_result.get("mover_reasons") or []}
    for bucket in ("gainers", "losers"):
        for item in movers[bucket]:
            t_up = item["ticker"].upper()
            item["reason"] = (
                mover_reason_map.get(t_up)
                or mover_reason_map.get(t_up.split(".")[0])
                or f"전일 대비 {item['change_pct']:+.2f}% 마감"
            )

    comment_map = {n["ticker"].upper(): n["text"] for n in ai_result.get("watchlist_comments") or []}
    merged_watchlist = []
    for w in wl_items:
        t_up = w["ticker"].upper()
        comment = (
            comment_map.get(t_up)
            or comment_map.get(t_up.split(".")[0])
            or (f"전일 대비 {w['change_pct']:+.2f}% 마감" if w.get("change_pct") is not None else "시세 정보 없음")
        )
        entry = dict(w)
        entry["comment"] = comment
        merged_watchlist.append(entry)

    fx_item = next((m for m in macro_data if m["key"] == "usdkrw"), None)
    ai_summary = {
        "headline": ai_result.get("headline") or f"{settings.target_date} 글로벌 데일리 브리핑",
        "takeaways": ai_result.get("takeaways") or [],
        "sector_flow": ai_result.get("sector_flow") or "",
        "risks": ai_result.get("risks") or [],
        "opportunities": ai_result.get("opportunities") or [],
        "news_links": verified_news,
        "youtube_links": list(VERIFIED_YOUTUBE_LINKS),
        "us_date_label": f"미국 {us_close_date[5:].replace('-', '/')} 마감 종가 기준" if us_close_date else "미국 전일 마감 종가 기준",
        "kr_date_label": f"한국 {kr_close_date[5:].replace('-', '/')} 마감 종가 기준" if kr_close_date else "한국 전일 마감 종가 기준",
        "fx_val": fx_item["display_val"] if fx_item else "-",
        "fx_delta": fx_item["delta_text"] if fx_item else "-",
        "regime": regime,
        "correlation": correlation,
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "ai_model": ai_model_used,
            "generated_at": settings.generated_at.isoformat(),
            "symbols_ok": len(closes),
            "symbols_total": len(all_syms),
        },
    }

    calendar_events = merge_calendar_events(
        ai_result.get("calendar_events") or [], wl_items, settings.target_date
    )

    payload = sanitize_for_json({
        "briefing_date": settings.target_date,
        "macro_data": macro_data,
        "heatmap_data": heatmap_data,
        "ai_summary": ai_summary,
        "key_movers": movers,
        "watchlist_comments": merged_watchlist,
        "calendar_events": calendar_events,
    })

    if output_path:
        saved = save_json_snapshot(payload, output_path)
        log.info("로컬 스냅샷 저장: %s", saved)

    if dry_run:
        log.info("[dry-run] Supabase 업로드를 생략했습니다.")
    else:
        if not store:
            raise RuntimeError("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 환경변수가 필요합니다.")
        store.upsert_briefing(payload)
        log.info("[%s] daily_briefings v%d 적재 완료 (AI=%s)", settings.target_date, SCHEMA_VERSION, ai_model_used)
        if not skip_monthly_sync:
            store.sync_monthly_report(settings.target_date)

    return payload


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Market Brief 일간 브리핑 생성 및 적재")
    p.add_argument("--date", help="기준일 YYYY-MM-DD (기본: 오늘 KST)")
    p.add_argument("--dry-run", action="store_true", help="DB 업로드를 생략하고 로컬 검증만 실행")
    p.add_argument("--no-ai", action="store_true", help="Gemini 호출 없이 규칙 기반 요약만 생성")
    p.add_argument("--output", help="생성된 JSON을 저장할 파일 경로")
    p.add_argument("-v", "--verbose", action="store_true")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
        datefmt="%H:%M:%S",
    )
    run_pipeline(
        target_date=args.date,
        dry_run=args.dry_run,
        use_ai=not args.no_ai,
        output_path=args.output,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
