"""Supabase DB 일괄 정비 및 누락 일자 백필 스크립트.

기능:
1) watchlist 테이블 동기화 (SPCX -> 우주항공/방산, 보유 20종목 + 신규 테마 10종목)
2) 2026-11-01 이전(2026년 10월) 브리핑 및 월간 리포트 삭제
3) 2026-11-01 ~ 오늘(KST) 사이 화~토 브리핑 누락 일자를 자동 탐지하여 실제 과거 시세로 백필
4) 2026-11 ~ 현재월 monthly_reports 자동 재집계

사용 예시:
  python scripts/db_maintenance.py --dry-run
  python scripts/db_maintenance.py --use-ai --refresh-today
"""
from __future__ import annotations

import argparse
import logging
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.market_brief import market_data, pipeline  # noqa: E402
from backend.market_brief.config import (  # noqa: E402
    ARCHIVE_START_DATE,
    DEFAULT_WATCHLIST,
    HISTORY_PERIOD,
    KST,
    MACRO_TICKERS,
    SECTOR_ETFS,
    load_settings,
)
from backend.market_brief.storage import SupabaseStore  # noqa: E402

log = logging.getLogger("db_maintenance")


def expected_briefing_dates(start_str: str, end_str: str) -> list[str]:
    """화~토(weekday 1~5, 미국 월~금 장 마감 직후 KST 기준) 예상 브리핑 날짜 목록."""
    start = date.fromisoformat(start_str)
    end = date.fromisoformat(end_str)
    out: list[str] = []
    cur = start
    while cur <= end:
        # 1=Tue, 2=Wed, 3=Thu, 4=Fri, 5=Sat
        if cur.weekday() in (1, 2, 3, 4, 5):
            out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Market Brief DB 정비 및 누락 일자 백필")
    p.add_argument("--start-date", default=ARCHIVE_START_DATE, help="유지 시작일 (기본: 2026-11-01)")
    p.add_argument("--end-date", default="", help="점검 종료일 (기본: 오늘 KST)")
    p.add_argument("--use-ai", action="store_true", help="누락 일자 백필 시 Gemini AI 요약 사용")
    p.add_argument("--refresh-today", action="store_true", help="오늘 날짜 브리핑도 최신 v4(30종목+11섹터)로 덮어쓰기")
    p.add_argument("--dry-run", action="store_true", help="DB 변경 없이 점검 결과만 출력")
    args = p.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s", datefmt="%H:%M:%S")
    settings = load_settings()
    today_str = args.end_date.strip() or datetime.now(KST).strftime("%Y-%m-%d")

    if not settings.has_supabase:
        raise RuntimeError("SUPABASE_URL 및 SUPABASE_SERVICE_ROLE_KEY 환경변수가 필요합니다.")

    store = SupabaseStore(settings.supabase_url, settings.supabase_key)

    # 1. Watchlist 동기화
    if args.dry_run:
        log.info("[dry-run] watchlist %d종목 동기화 예정", len(DEFAULT_WATCHLIST))
    else:
        store.sync_watchlist_catalog(DEFAULT_WATCHLIST)

    # 2. 2026년 10월(start_date 이전) 데이터 삭제
    existing_before = store.list_briefing_dates()
    to_delete = [d for d in existing_before if d < args.start_date]
    log.info("삭제 대상 (< %s): %s", args.start_date, to_delete)
    if to_delete and not args.dry_run:
        store.delete_before_date(args.start_date)

    # 3. 누락 일자 점검
    existing_set = {d for d in existing_before if d >= args.start_date}
    expected = expected_briefing_dates(args.start_date, today_str)
    missing = [d for d in expected if d not in existing_set]
    if args.refresh_today and today_str not in missing:
        missing.append(today_str)
        missing.sort()

    log.info("점검 기간: %s ~ %s | 기존 %d일 | 백필/갱신 대상 %d일: %s",
             args.start_date, today_str, len(existing_set), len(missing), missing)

    if missing and not args.dry_run:
        watchlist_rows = store.fetch_watchlist()
        all_syms = list(dict.fromkeys(
            [t.symbol for t in MACRO_TICKERS]
            + [e.symbol for e in SECTOR_ETFS]
            + [r.get("yf_ticker", "") for r in watchlist_rows]
        ))
        log.info("백필용 전체 시세 1회 일괄 다운로드 중 (%d 심볼)...", len(all_syms))
        closes = market_data.download_closes(all_syms, period=HISTORY_PERIOD)

        for d in missing:
            is_today = (d == today_str)
            pipeline.run_pipeline(
                target_date=d,
                dry_run=False,
                use_ai=(args.use_ai or is_today),
                preloaded_closes=closes,
                preloaded_watchlist=watchlist_rows,
                skip_monthly_sync=True,
                skip_external_extras=(not is_today),
            )

    # 4. 2026-11 ~ 현재월 월간 리포트 재집계
    months = sorted({d[:7] for d in (existing_set | set(missing)) if d >= args.start_date})
    log.info("월간 리포트 재집계 대상: %s", months)
    if not args.dry_run:
        for ym in months:
            store.sync_monthly_report(f"{ym}-28")

    log.info("=== DB 정비 및 백필 완료 ===")
    return 0


if __name__ == "__main__":
    sys.exit(main())
