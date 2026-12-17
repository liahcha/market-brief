"""Gemini 구조화 출력 + 모델 폴백 + 규칙 기반 대체 요약.

설계 원칙
- 숫자(등락률·가격)는 전부 코드가 계산한 값을 사용하고, AI 는 '해석 문장'만 작성한다.
- 링크(URL)는 AI 가 만들지 않는다 (환각 URL 방지) → market_data.fetch_news 로 공급.
- AI 호출이 전부 실패해도 규칙 기반 요약으로 그날 브리핑은 반드시 저장한다.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Literal

from pydantic import BaseModel, Field

log = logging.getLogger(__name__)


class TakeawayItem(BaseModel):
    title: str
    detail: str


class TickerNote(BaseModel):
    ticker: str
    text: str


class CalendarEvent(BaseModel):
    date: str = Field(description="YYYY-MM-DD")
    title: str
    importance: Literal["HIGH", "MEDIUM", "LOW"]


class BriefingAIOutputV3(BaseModel):
    headline: str
    takeaways: list[TakeawayItem]
    sector_flow: str
    risks: list[str]
    opportunities: list[str]
    mover_reasons: list[TickerNote]
    watchlist_comments: list[TickerNote]
    calendar_events: list[CalendarEvent]


def _compact(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def build_prompt(date_str: str, macro: list[dict], sectors: list[dict], wl: list[dict], movers: dict, regime: dict | None) -> str:
    macro_view = [{k: m.get(k) for k in ("name", "display_val", "change_pct", "ret_1m", "ret_ytd")} for m in macro]
    sector_view = [{k: s.get(k) for k in ("name", "change_pct", "ret_1m")} for s in sectors]
    wl_view = [
        {k: w.get(k) for k in ("ticker", "name", "sector", "change_pct", "ret_1m", "rsi14", "dd_52w", "vs_ma200")}
        for w in wl
    ]
    mover_tickers = [m["ticker"] for m in movers.get("gainers", []) + movers.get("losers", [])]
    return f"""
기준일: {date_str} (한국 시간 오전 브리핑, 미국은 전일 마감)
아래 '확정 데이터'만 근거로 한국어 글로벌 데일리 시장 브리핑을 작성해줘. 숫자를 새로 만들거나 바꾸지 마.

[확정 데이터]
- 매크로 지표: {_compact(macro_view)}
- S&P 500 섹터(ETF 대용) 당일/1개월 등락: {_compact(sector_view)}
- 시장 온도계(0~100, 휴리스틱): {_compact(regime) if regime else "없음"}
- 관심종목 지표: {_compact(wl_view)}
- 사유가 필요한 특징주 티커: {mover_tickers}

[작성 규칙]
1) 개인 자산·보유 수량·계좌 표현 금지. 특정 종목 매수/매도 '권유' 표현 금지(관찰·해석만).
2) headline: 한 문장(60자 내외)으로 당일 시장 핵심.
3) takeaways: 핵심 시사점 정확히 3개 (title 20자 내외, detail 2문장 이내, 수치 인용).
4) sector_flow: 섹터 데이터를 근거로 강세/약세 섹터와 자금 흐름 2~3문장.
5) risks / opportunities: 각 2~3개, 투자자가 점검할 '체크포인트' 형태의 짧은 문장.
6) mover_reasons: 위 특징주 티커 각각에 대해 한 줄 사유(text). 확실하지 않으면 지표 기반으로 서술.
7) watchlist_comments: 관심종목 지표의 모든 티커에 대해 한 줄 코멘트(text). RSI/52주 고점 대비/200일선 등 수치를 활용.
8) calendar_events: 기준일 이후 1주일 내 주요 거시경제·실적 일정 3~6건. importance 는 HIGH/MEDIUM/LOW 중 하나.
   확실하지 않은 일정은 넣지 말 것.
""".strip()


def generate(api_key: str, models: list[str], prompt: str) -> tuple[dict, str]:
    """(결과 dict, 사용 모델명). 전부 실패 시 RuntimeError."""
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    last_error: Exception | None = None
    for model_name in models:
        for attempt in (1, 2):
            try:
                log.info("[AI 호출] %s (시도 %s/2)", model_name, attempt)
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=BriefingAIOutputV3,
                        temperature=0.4,
                    ),
                )
                data = BriefingAIOutputV3.model_validate_json(resp.text).model_dump()
                log.info("[AI 성공] %s", model_name)
                return data, model_name
            except Exception as e:  # noqa: BLE001
                last_error = e
                msg = str(e)
                log.warning("[AI 실패] %s #%s: %s", model_name, attempt, msg[:300])
                # 존재하지 않는 모델/권한 오류는 재시도 없이 다음 모델로
                if any(code in msg for code in ("404", "NOT_FOUND", "PERMISSION_DENIED", "400")):
                    break
                if attempt == 1:
                    time.sleep(12)
    raise RuntimeError(f"모든 후보 모델 호출 실패: {last_error}")


# ---------------------------------------------------------------- 규칙 기반 폴백
def _pct(v) -> str:
    return "-" if v is None else f"{v:+.2f}%"


def fallback_output(macro: list[dict], sectors: list[dict], wl: list[dict], movers: dict, regime: dict | None) -> dict:
    mm = {m["key"]: m for m in macro}

    def g(key, field="change_pct"):
        return (mm.get(key) or {}).get(field)

    headline = f"S&P 500 {_pct(g('sp500'))} · 나스닥 {_pct(g('nasdaq'))} · 코스피 {_pct(g('kospi'))}"
    if regime:
        headline += f" — 시장 온도 {regime['score']} ({regime['label']})"

    best = max(sectors, key=lambda s: s.get("change_pct") or -999) if sectors else None
    worst = min(sectors, key=lambda s: s.get("change_pct") or 999) if sectors else None
    takeaways = [
        {"title": "미국 증시 마감", "detail": f"S&P 500 {_pct(g('sp500'))}, 나스닥 {_pct(g('nasdaq'))}, 다우 {_pct(g('dow'))}, 반도체(SOX) {_pct(g('sox'))}."},
        {"title": "국내 증시와 환율", "detail": f"코스피 {_pct(g('kospi'))}, 코스닥 {_pct(g('kosdaq'))}, 원/달러 {(mm.get('usdkrw') or {}).get('display_val', '-')} ({_pct(g('usdkrw'))})."},
        {"title": "리스크 지표", "detail": f"VIX {(mm.get('vix') or {}).get('display_val', '-')} ({_pct(g('vix'))}), 미 10년물 {(mm.get('us10y') or {}).get('display_val', '-')}, WTI {(mm.get('wti') or {}).get('display_val', '-')}."},
    ]
    sector_flow = (
        f"S&P 500 섹터 중 {best['name']}({_pct(best.get('change_pct'))})가 가장 강했고 {worst['name']}({_pct(worst.get('change_pct'))})가 가장 약했습니다."
        if best and worst else ""
    )

    def comment(w):
        parts = [f"전일 대비 {_pct(w.get('change_pct'))}"]
        if w.get("rsi14") is not None:
            parts.append(f"RSI {w['rsi14']:.0f}")
        if w.get("dd_52w") is not None:
            parts.append(f"52주 고점 대비 {w['dd_52w']:+.1f}%")
        if w.get("vs_ma200") is not None:
            parts.append(f"200일선 대비 {w['vs_ma200']:+.1f}%")
        return " · ".join(parts)

    return {
        "headline": headline,
        "takeaways": takeaways,
        "sector_flow": sector_flow,
        "risks": [],
        "opportunities": [],
        "mover_reasons": [{"ticker": m["ticker"], "text": comment(next((w for w in wl if w["ticker"] == m["ticker"]), m))}
                          for m in movers.get("gainers", []) + movers.get("losers", [])],
        "watchlist_comments": [{"ticker": w["ticker"], "text": comment(w)} for w in wl if w.get("change_pct") is not None],
        "calendar_events": [],
    }
