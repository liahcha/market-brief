"""
scripts/generate_briefing.py
매일 자동 실행되어 글로벌 증시/매크로 지표를 수집하고 Gemini API로 시황 브리핑을 생성한 뒤
Supabase daily_briefings 테이블에 저장(upsert)하는 자동화 파이프라인 스크립트.

필수 환경변수 (GitHub Repository Secrets 또는 로컬 .env):
- GEMINI_API_KEY
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
"""

import json
import os
import re
from datetime import datetime
import pytz
import yfinance as yf
from google import genai
from google.genai import types
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

KST = pytz.timezone("Asia/Seoul")

MACRO_TICKERS = {
    "sp500": ("^GSPC", "S&P 500"),
    "nasdaq": ("^IXIC", "나스닥 종합"),
    "dow": ("^DJI", "다우존스"),
    "kospi": ("^KS11", "코스피"),
    "kosdaq": ("^KQ11", "코스닥"),
    "usdkrw": ("KRW=X", "원/달러 환율"),
    "dxy": ("DX-Y.NYB", "달러 인덱스"),
    "wti": ("CL=F", "WTI 국제유가"),
    "vix": ("^VIX", "변동성지수 (VIX)"),
}

# 미국 상장 주요 관심종목 13개 (비상장 SPCX 제외)
WATCHLIST_TICKERS = [
    "NVDA", "MSFT", "GOOGL", "AMZN", "TSLA",
    "ASML", "PLTR", "UNH", "KO", "SCHD",
    "O", "BAC", "JEPQ"
]


def fetch_ticker_snapshot(symbol: str) -> dict:
    """yfinance에서 최근 2거래일 종가와 등락률을 조회한다. (환율 등 동일일자 중복 봉 보정 포함)"""
    try:
        hist = yf.Ticker(symbol).history(period="7d")
        if hist.empty:
            return {"val": "-", "delta": "데이터 확인 필요", "pct": 0.0, "close": 0.0}

        # 날짜별로 마지막 유효 종가만 남겨 동일 거래일 중복 봉으로 인한 0% 왜곡 방지
        closes_by_day = []
        seen_dates = set()
        for idx, row in hist.iterrows():
            day_key = idx.strftime("%Y-%m-%d")
            close_val = float(row["Close"])
            if close_val <= 0:
                continue
            if day_key in seen_dates:
                closes_by_day[-1] = close_val
            else:
                seen_dates.add(day_key)
                closes_by_day.append(close_val)

        if len(closes_by_day) < 2:
            last_close = closes_by_day[-1] if closes_by_day else 0.0
            return {
                "close": round(last_close, 2),
                "val": f"{last_close:,.2f}" if last_close else "-",
                "delta": "데이터 확인 필요",
                "pct": 0.0,
            }

        prev_close = closes_by_day[-2]
        last_close = closes_by_day[-1]
        diff = last_close - prev_close
        pct = (diff / prev_close) * 100 if prev_close else 0.0
        arrow = "▲" if diff > 0 else ("▼" if diff < 0 else "-")
        return {
            "close": round(last_close, 2),
            "val": f"{last_close:,.2f}",
            "delta": f"{arrow} {diff:+,.2f} ({pct:+.2f}%)",
            "pct": round(pct, 2),
        }
    except Exception as exc:
        return {"val": "-", "delta": f"조회 오류: {exc}", "pct": 0.0, "close": 0.0}


def collect_market_data() -> dict:
    """9대 글로벌 매크로 지표와 주요 관심종목 스냅샷을 수집한다."""
    macro = {}
    for key, (symbol, label) in MACRO_TICKERS.items():
        snap = fetch_ticker_snapshot(symbol)
        if key == "usdkrw" and snap["close"] > 0:
            snap["val"] = f"{snap['close']:,.2f}원"
            diff_val = snap["close"] - (snap["close"] / (1 + snap["pct"] / 100)) if snap["pct"] != -100 else 0.0
            arrow = "▲" if diff_val > 0 else ("▼" if diff_val < 0 else "-")
            snap["delta"] = f"{arrow} {diff_val:+,.2f}원 ({snap['pct']:+.2f}%)"
        elif key == "wti" and snap["close"] > 0:
            snap["val"] = f"${snap['close']:,.2f}"
        snap["note"] = f"{label} 최근 마감 기준"
        macro[key] = snap

    watchlist = {}
    for sym in WATCHLIST_TICKERS:
        watchlist[sym] = fetch_ticker_snapshot(sym)

    return {"macro": macro, "watchlist": watchlist}


def extract_json_payload(raw_text: str) -> dict:
    """Google Search Grounding 응답 텍스트에서 순수 JSON 객체를 추출해 파싱한다."""
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        text = text[start:end + 1]
    return json.loads(text)


def generate_ai_briefing(market_data: dict, today_kst: datetime) -> dict:
    """Gemini API + Google Search Grounding으로 일간 시황 브리핑 JSON을 생성한다."""
    api_key = os.environ["GEMINI_API_KEY"]
    client = genai.Client(api_key=api_key)

    date_str = today_kst.strftime("%Y-%m-%d")
    weekday_en = today_kst.strftime("%a")

    prompt = f"""
오늘은 {date_str} ({weekday_en}) 한국시간 오전입니다.
아래는 수집된 글로벌 매크로 지표 및 주요 종목 종가 데이터입니다:
{json.dumps(market_data, ensure_ascii=False, indent=2)}

위 데이터를 바탕으로 한국어 글로벌 투자 브리핑 JSON을 생성해 주세요.
사실 기반(최신 언론 기사 및 한경 글로벌마켓 유튜브)으로만 작성하고, 설명이나 마크다운 문구 없이 반드시 아래 JSON 스키마만 순수 JSON으로 반환하세요:
{{
  "date_title": "{date_str} ({weekday_en})",
  "headline": "당일 글로벌 증시 핵심을 요약하는 한 줄 헤드라인",
  "us_date_label": "미국 직전 영업일 마감 종가 기준",
  "kr_date_label": "한국 전일 마감 종가 기준",
  "takeaways": [
    {{"title": "핵심 시사점 1 제목", "body": "구체적 수치와 원인을 포함한 2~3문장 요약"}},
    {{"title": "핵심 시사점 2 제목", "body": "구체적 수치와 원인을 포함한 2~3문장 요약"}},
    {{"title": "핵심 시사점 3 제목", "body": "구체적 수치와 원인을 포함한 2~3문장 요약"}}
  ],
  "news_links": [
    {{"title": "실제 언론 기사 제목", "url": "기사 URL", "source": "언론사명"}}
  ],
  "youtube_links": [
    {{"title": "한경 글로벌마켓 영상 제목", "url": "유튜브 URL", "channel": "한경 글로벌마켓"}}
  ],
  "gainers": [
    {{"ticker": "티커", "name": "종목명 (티커)", "region": "US", "price": "$000.00", "change_pct": 0.00, "reason": "상승 사유 한줄 요약"}}
  ],
  "losers": [
    {{"ticker": "티커", "name": "종목명 (티커)", "region": "KR", "price": "000,000원", "change_pct": -0.00, "reason": "하락 사유 한줄 요약"}}
  ]
}}
"""

    # Google Search Grounding과 response_mime_type="application/json" 동시 사용 시 400 오류 방지를 위해 텍스트 응답 후 JSON 파싱
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config=types.GenerateContentConfig(
            tools=[{"google_search": {}}],
            temperature=0.2,
        ),
    )
    return extract_json_payload(response.text)


def build_finviz_html(watchlist: dict) -> str:
    """수집된 관심종목 등락률로 Finviz 스타일 그리드 HTML을 생성한다."""
    def tile_class(pct: float) -> str:
        if pct >= 3.0:
            return "finviz-gain-deep"
        if pct >= 1.0:
            return "finviz-gain"
        if pct >= 0:
            return "finviz-gain-light"
        if pct <= -3.0:
            return "finviz-loss-deep"
        if pct <= -1.0:
            return "finviz-loss"
        return "finviz-loss-light"

    tiles = []
    for sym, info in watchlist.items():
        pct = float(info.get("pct", 0.0))
        close = info.get("close", 0.0)
        cls = tile_class(pct)
        tiles.append(
            f'<div class="finviz-tile {cls}">'
            f'<span class="font-bold text-white text-xs">{sym}</span>'
            f'<span class="text-[10px] text-slate-100 font-mono">{pct:+.2f}% (${close})</span>'
            f"</div>"
        )

    return f"""
    <div class="md:col-span-12 bg-slate-900/90 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
      <div class="flex justify-between items-center text-xs font-bold text-slate-300 border-b border-slate-800 pb-1.5">
        <span>주요 글로벌 관심종목 히트맵 (종가 기준)</span>
        <span class="text-blue-400 text-[11px] font-mono">Watchlist Heatmap</span>
      </div>
      <div class="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2">
        {''.join(tiles)}
      </div>
    </div>
    """


def save_to_supabase(record: dict) -> None:
    """Supabase daily_briefings 테이블에 날짜 기준으로 upsert 한다."""
    url = os.environ["SUPABASE_URL"]
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    supabase: Client = create_client(url, key)
    supabase.table("daily_briefings").upsert(record, on_conflict="briefing_date").execute()


def main():
    now_kst = datetime.now(KST)
    date_str = now_kst.strftime("%Y-%m-%d")

    market_data = collect_market_data()
    ai_summary = generate_ai_briefing(market_data, now_kst)

    macro = market_data["macro"]
    usdkrw = macro.get("usdkrw", {})
    takeaways = ai_summary.get("takeaways", [])
    default_headline = takeaways[0].get("title") if takeaways else f"{date_str} 글로벌 증시 브리핑"

    record = {
        "briefing_date": date_str,
        "date_title": ai_summary.get("date_title", date_str),
        "headline": ai_summary.get("headline") or default_headline,
        "us_date_label": ai_summary.get("us_date_label", ""),
        "kr_date_label": ai_summary.get("kr_date_label", ""),
        "fx_rate": usdkrw.get("val", "-"),
        "fx_delta": usdkrw.get("delta", "-"),
        "macro_indices": macro,
        "finviz_html": build_finviz_html(market_data["watchlist"]),
        "takeaways": takeaways,
        "news_links": ai_summary.get("news_links", []),
        "youtube_links": ai_summary.get("youtube_links", []),
        "gainers": ai_summary.get("gainers", []),
        "losers": ai_summary.get("losers", []),
    }

    save_to_supabase(record)
    print(f"[SUCCESS] {date_str} Market Brief upserted to Supabase.")


if __name__ == "__main__":
    main()
