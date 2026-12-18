"""Supabase 저장소 + 월간 리포트 자동 갱신 + 로컬 JSON 스냅샷."""
from __future__ import annotations

import json
import logging
import math
from datetime import datetime
from pathlib import Path
from typing import Any

from .config import DEFAULT_WATCHLIST, KST, MACRO_TICKERS

log = logging.getLogger(__name__)


def sanitize_for_json(obj: Any) -> Any:
    """NaN/Inf 및 numpy/pandas 스칼라를 안전한 JSON 호환 값으로 변환."""
    if obj is None or isinstance(obj, (bool, int, str)):
        return obj
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if hasattr(obj, "item") and callable(obj.item):
        try:
            return sanitize_for_json(obj.item())
        except Exception:  # noqa: BLE001
            return None
    if isinstance(obj, dict):
        return {str(k): sanitize_for_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [sanitize_for_json(v) for v in obj]
    return str(obj)


class SupabaseStore:
    def __init__(self, url: str, key: str):
        from supabase import create_client

        self.client = create_client(url, key)

    def fetch_watchlist(self) -> list[dict]:
        try:
            res = (
                self.client.table("watchlist")
                .select("*")
                .eq("is_active", True)
                .order("display_order")
                .execute()
            )
            if res.data:
                return list(res.data)
        except Exception as e:  # noqa: BLE001
            log.warning("watchlist 조회 실패, 기본 목록 사용: %s", e)
        return list(DEFAULT_WATCHLIST)

    def upsert_briefing(self, payload: dict) -> None:
        clean = sanitize_for_json(payload)
        self.client.table("daily_briefings").upsert(clean, on_conflict="briefing_date").execute()

    def list_briefing_dates(self) -> list[str]:
        res = self.client.table("daily_briefings").select("briefing_date").order("briefing_date").execute()
        return [r["briefing_date"] for r in (res.data or []) if r.get("briefing_date")]

    def delete_before_date(self, start_date: str) -> None:
        """지정 시작일 이전의 일간 브리핑 및 월간 리포트 삭제 (예: 2026-11-01 이전 10월 데이터 정리)."""
        self.client.table("daily_briefings").delete().lt("briefing_date", start_date).execute()
        log.info("[DB 정리] daily_briefings < %s 삭제 완료", start_date)
        try:
            self.client.table("monthly_reports").delete().lt("month_key", start_date[:7]).execute()
            log.info("[DB 정리] monthly_reports < %s 삭제 완료", start_date[:7])
        except Exception as e:  # noqa: BLE001
            log.warning("[DB 정리] monthly_reports 삭제 건너뜀: %s", e)

    def sync_watchlist_catalog(self, catalog: list[dict]) -> int:
        """watchlist 테이블을 최신 카탈로그(SPCX 섹터 교정, is_holding, 신규 테마 10종목)로 동기화.

        is_holding 컬럼이 아직 DB에 없는 경우 자동으로 컬럼을 제외하고 안전하게 동기화한다.
        """
        existing_res = self.client.table("watchlist").select("*").execute()
        existing_rows = existing_res.data or []
        by_ticker = {str(r.get("yf_ticker") or "").upper(): r for r in existing_rows}
        has_holding_col = bool(existing_rows and "is_holding" in existing_rows[0])

        changed = 0
        for idx, item in enumerate(catalog, start=1):
            tk = item["yf_ticker"].upper()
            payload = {
                "tv_symbol": item["tv_symbol"],
                "yf_ticker": item["yf_ticker"],
                "name": item["name"],
                "asset_type": item["asset_type"],
                "sector": item["sector"],
                "display_order": item.get("display_order", idx),
                "is_active": True,
            }
            if has_holding_col:
                payload["is_holding"] = bool(item.get("is_holding", False))

            if tk in by_ticker:
                row_id = by_ticker[tk].get("id")
                if row_id is not None:
                    self.client.table("watchlist").update(payload).eq("id", row_id).execute()
                else:
                    self.client.table("watchlist").update(payload).eq("yf_ticker", item["yf_ticker"]).execute()
                changed += 1
            else:
                self.client.table("watchlist").insert(payload).execute()
                changed += 1

        log.info("[watchlist 동기화] 총 %d종목 반영 완료 (is_holding 컬럼=%s)", changed, has_holding_col)
        return changed

    def sync_monthly_report(self, briefing_date: str) -> None:
        """해당 월의 일별 브리핑을 집계해 monthly_reports 테이블을 자동 갱신 (best-effort)."""
        month_key = briefing_date[:7]
        try:
            # 해당 월 전체 + 직전월 마지막 기록 조회
            cur_res = (
                self.client.table("daily_briefings")
                .select("briefing_date, macro_data")
                .gte("briefing_date", f"{month_key}-01")
                .lte("briefing_date", f"{month_key}-31")
                .order("briefing_date")
                .execute()
            )
            cur_rows = cur_res.data or []
            if not cur_rows:
                return

            prev_res = (
                self.client.table("daily_briefings")
                .select("briefing_date, macro_data")
                .lt("briefing_date", f"{month_key}-01")
                .order("briefing_date", desc=True)
                .limit(1)
                .execute()
            )
            prev_row = (prev_res.data or [None])[0]

            base_row = prev_row or cur_rows[0]
            latest_row = cur_rows[-1]
            has_prev = prev_row is not None

            def extract_val(row: dict | None, key: str) -> float | None:
                if not row:
                    return None
                for item in row.get("macro_data") or []:
                    if item.get("key") == key:
                        v = item.get("price")
                        try:
                            fv = float(v)
                            return fv if math.isfinite(fv) and fv != 0 else None
                        except (TypeError, ValueError):
                            return None
                return None

            def fmt(val: float | None, unit: str) -> str:
                if val is None:
                    return "-"
                if unit == "$":
                    return f"${val:,.2f}"
                if unit == "원":
                    return f"{val:,.2f}원"
                if unit == "%":
                    return f"{val:.2f}%"
                return f"{val:,.2f}"

            macro_rows = []
            for t in MACRO_TICKERS:
                base_val = extract_val(base_row, t.key)
                cur_val = extract_val(latest_row, t.key)
                series = []
                for r in cur_rows:
                    v = extract_val(r, t.key)
                    if v is not None:
                        series.append((r["briefing_date"], v))
                if cur_val is None and not series:
                    continue
                hi = max(series, key=lambda x: x[1]) if series else None
                lo = min(series, key=lambda x: x[1]) if series else None
                mom_pct_str = "-"
                mom_change_str = "-"
                is_up = False
                trend_note = "일별 데이터 자동 집계"
                if base_val is not None and cur_val is not None:
                    diff = cur_val - base_val
                    pct = (diff / base_val) * 100
                    sign = "+" if diff > 0 else ""
                    mom_pct_str = f"{sign}{pct:.2f}%"
                    suffix = "%p" if t.unit == "%" else ("원" if t.unit == "원" else " pt" if not t.unit else "")
                    mom_change_str = f"{sign}{diff:,.2f}{suffix}"
                    is_up = (pct < 0) if t.invert else (pct > 0)
                    if hi and lo and lo[1] > 0:
                        amp = ((hi[1] - lo[1]) / lo[1]) * 100
                        from_hi = ((cur_val - hi[1]) / hi[1]) * 100
                        trend_note = f"월중 변동폭 {amp:.1f}% · 고점({hi[0][5:]}) 대비 {from_hi:+.1f}%"

                macro_rows.append({
                    "key": t.key,
                    "name": t.name,
                    "category": t.category,
                    "is_up": is_up,
                    "prev_val": fmt(base_val, t.unit),
                    "start_val": fmt(base_val, t.unit),
                    "cur_val": fmt(cur_val, t.unit),
                    "high_val": f"{fmt(hi[1], t.unit)} ({hi[0][5:]})" if hi else "-",
                    "low_val": f"{fmt(lo[1], t.unit)} ({lo[0][5:]})" if lo else "-",
                    "mom_pct": mom_pct_str,
                    "mom_change": mom_change_str,
                    "trend_note": trend_note,
                })

            y, m = month_key.split("-")
            report = {
                "month_key": month_key,
                "title": f"{y}년 {int(m)}월 월간 종합 트렌드 (매크로) 비교 리포트",
                "subtitle": (
                    f"직전월 마감 ({base_row['briefing_date']}) vs 해당월 누적 "
                    f"({cur_rows[0]['briefing_date']} ~ {latest_row['briefing_date']} · {len(cur_rows)}일)"
                    if has_prev
                    else f"해당월 누적 ({cur_rows[0]['briefing_date']} ~ {latest_row['briefing_date']} · {len(cur_rows)}일)"
                ),
                "period_badge": f"{len(cur_rows)}일 자동 집계",
                "prev_label": f"직전월 마감 ({base_row['briefing_date'][5:]})" if has_prev else f"월초 ({base_row['briefing_date'][5:]})",
                "cur_label": f"해당월 최신 ({latest_row['briefing_date'][5:]})",
                "macro_rows": macro_rows,
                "updated_at": datetime.now(KST).isoformat(),
            }
            self.client.table("monthly_reports").upsert(
                sanitize_for_json(report), on_conflict="month_key"
            ).execute()
            log.info("[월간 리포트] %s 자동 갱신 완료 (%d일 집계)", month_key, len(cur_rows))
        except Exception as e:  # noqa: BLE001
            log.warning("[월간 리포트 갱신 건너뜀] %s", e)


def save_json_snapshot(payload: dict, path: str | Path) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    clean = sanitize_for_json(payload)
    p.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    return p
