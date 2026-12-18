"""정적 설정 및 환경변수.

티커·섹터·지표 정의는 이 파일 한 곳에서만 관리한다 (프런트엔드는 저장된 payload의 메타데이터를 그대로 사용).
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

# 서비스 아카이브 시작일 (2026년 11월 1일부터 정식 일간 운영)
ARCHIVE_START_DATE = "2026-11-01"


@dataclass(frozen=True)
class MacroTicker:
    key: str
    name: str
    symbol: str
    unit: str          # "" | "$" | "원" | "%"
    category: str      # 프런트 그룹핑용
    invert: bool = False  # True 이면 하락이 '긍정'(예: VIX)


MACRO_TICKERS: list[MacroTicker] = [
    MacroTicker("sp500", "S&P 500", "^GSPC", "", "미국 증시"),
    MacroTicker("nasdaq", "나스닥 종합 (IXIC)", "^IXIC", "", "미국 증시"),
    MacroTicker("dow", "다우존스 (DJI)", "^DJI", "", "미국 증시"),
    MacroTicker("sox", "필라델피아 반도체 (SOX)", "^SOX", "", "미국 증시"),
    MacroTicker("kospi", "코스피 (KOSPI)", "^KS11", "", "한국 증시"),
    MacroTicker("kosdaq", "코스닥 (KOSDAQ)", "^KQ11", "", "한국 증시"),
    MacroTicker("usdkrw", "원/달러 환율", "KRW=X", "원", "환율·금리"),
    MacroTicker("dxy", "달러 인덱스 (DXY)", "DX-Y.NYB", "", "환율·금리"),
    MacroTicker("us10y", "미 국채 10년물", "^TNX", "%", "환율·금리"),
    MacroTicker("us3m", "미 국채 3개월물", "^IRX", "%", "환율·금리"),
    MacroTicker("wti", "국제유가 (WTI)", "CL=F", "$", "원자재·리스크"),
    MacroTicker("gold", "금 선물 (Gold)", "GC=F", "$", "원자재·리스크"),
    MacroTicker("btc", "비트코인 (BTC)", "BTC-USD", "$", "원자재·리스크"),
    MacroTicker("vix", "변동성지수 (VIX)", "^VIX", "", "원자재·리스크", invert=True),
]


@dataclass(frozen=True)
class SectorEtf:
    symbol: str
    name: str
    name_en: str
    weight: float  # S&P 500 내 대략적 비중(%) — 타일 크기 산정용 근사치


# SPDR Select Sector ETF = S&P 500 11개 GICS 섹터 대용치
SECTOR_ETFS: list[SectorEtf] = [
    SectorEtf("XLK", "정보기술", "Technology", 32.0),
    SectorEtf("XLF", "금융", "Financials", 13.0),
    SectorEtf("XLY", "임의소비재", "Consumer Disc.", 10.5),
    SectorEtf("XLC", "커뮤니케이션", "Communication", 10.0),
    SectorEtf("XLV", "헬스케어", "Health Care", 9.5),
    SectorEtf("XLI", "산업재", "Industrials", 8.5),
    SectorEtf("XLP", "필수소비재", "Cons. Staples", 5.5),
    SectorEtf("XLE", "에너지", "Energy", 3.2),
    SectorEtf("XLU", "유틸리티", "Utilities", 2.5),
    SectorEtf("XLRE", "부동산", "Real Estate", 2.2),
    SectorEtf("XLB", "소재", "Materials", 1.9),
]

# 보유 20종목 + 신규 테마 관심 10종목 (총 30종목)
DEFAULT_WATCHLIST: list[dict] = [
    # --- 보유 종목 (20개) ---
    {"tv_symbol": "NASDAQ:NVDA",  "yf_ticker": "NVDA",      "name": "엔비디아",              "asset_type": "STOCK", "sector": "AI/반도체",     "is_holding": True,  "display_order": 1},
    {"tv_symbol": "NASDAQ:GOOGL", "yf_ticker": "GOOGL",     "name": "알파벳 A",              "asset_type": "STOCK", "sector": "빅테크",        "is_holding": True,  "display_order": 2},
    {"tv_symbol": "NASDAQ:ASML",  "yf_ticker": "ASML",      "name": "ASML",                  "asset_type": "STOCK", "sector": "AI/반도체",     "is_holding": True,  "display_order": 3},
    {"tv_symbol": "NASDAQ:MSFT",  "yf_ticker": "MSFT",      "name": "마이크로소프트",        "asset_type": "STOCK", "sector": "빅테크",        "is_holding": True,  "display_order": 4},
    {"tv_symbol": "NASDAQ:TSLA",  "yf_ticker": "TSLA",      "name": "테슬라",                "asset_type": "STOCK", "sector": "로보틱스",      "is_holding": True,  "display_order": 5},
    {"tv_symbol": "NASDAQ:AMZN",  "yf_ticker": "AMZN",      "name": "아마존닷컴",            "asset_type": "STOCK", "sector": "빅테크",        "is_holding": True,  "display_order": 6},
    {"tv_symbol": "NASDAQ:SPCX",  "yf_ticker": "SPCX",      "name": "스페이스X",             "asset_type": "STOCK", "sector": "우주항공/방산", "is_holding": True,  "display_order": 7},
    {"tv_symbol": "NASDAQ:PLTR",  "yf_ticker": "PLTR",      "name": "팔란티어 테크",         "asset_type": "STOCK", "sector": "AI/반도체",     "is_holding": True,  "display_order": 8},
    {"tv_symbol": "NYSE:UNH",     "yf_ticker": "UNH",       "name": "유나이티드 헬스 그룹",  "asset_type": "STOCK", "sector": "헬스케어/금융", "is_holding": True,  "display_order": 9},
    {"tv_symbol": "NYSE:BAC",     "yf_ticker": "BAC",       "name": "뱅크오브아메리카",      "asset_type": "STOCK", "sector": "헬스케어/금융", "is_holding": True,  "display_order": 10},
    {"tv_symbol": "NYSE:O",       "yf_ticker": "O",         "name": "리얼티인컴",            "asset_type": "STOCK", "sector": "배당/인컴",     "is_holding": True,  "display_order": 11},
    {"tv_symbol": "AMEX:SCHD",    "yf_ticker": "SCHD",      "name": "SCHD",                  "asset_type": "ETF",   "sector": "배당/인컴",     "is_holding": True,  "display_order": 12},
    {"tv_symbol": "NYSE:KO",      "yf_ticker": "KO",        "name": "코카콜라",              "asset_type": "STOCK", "sector": "배당/인컴",     "is_holding": True,  "display_order": 13},
    {"tv_symbol": "NASDAQ:JEPQ",  "yf_ticker": "JEPQ",      "name": "JEPQ",                  "asset_type": "ETF",   "sector": "배당/인컴",     "is_holding": True,  "display_order": 14},
    {"tv_symbol": "KRX:000660",   "yf_ticker": "000660.KS", "name": "SK하이닉스",            "asset_type": "STOCK", "sector": "AI/반도체",     "is_holding": True,  "display_order": 15},
    {"tv_symbol": "KRX:005930",   "yf_ticker": "005930.KS", "name": "삼성전자",              "asset_type": "STOCK", "sector": "AI/반도체",     "is_holding": True,  "display_order": 16},
    {"tv_symbol": "KRX:379800",   "yf_ticker": "379800.KS", "name": "KODEX 미국S&P500",      "asset_type": "ETF",   "sector": "지수/인덱스",   "is_holding": True,  "display_order": 17},
    {"tv_symbol": "KRX:379810",   "yf_ticker": "379810.KS", "name": "KODEX 미국나스닥100",   "asset_type": "ETF",   "sector": "지수/인덱스",   "is_holding": True,  "display_order": 18},
    {"tv_symbol": "KRX:411060",   "yf_ticker": "411060.KS", "name": "ACE KRX금현물",         "asset_type": "ETF",   "sector": "안전자산",      "is_holding": True,  "display_order": 19},
    {"tv_symbol": "KRX:489250",   "yf_ticker": "489250.KS", "name": "KODEX 미국배당다우존스", "asset_type": "ETF",  "sector": "배당/인컴",     "is_holding": True,  "display_order": 20},
    # --- 신규 미래 테마 관심종목 (10개) ---
    {"tv_symbol": "NASDAQ:CRWD",  "yf_ticker": "CRWD",      "name": "크라우드스트라이크",    "asset_type": "STOCK", "sector": "사이버보안",    "is_holding": False, "display_order": 21},
    {"tv_symbol": "NASDAQ:PANW",  "yf_ticker": "PANW",      "name": "팔로알토 네트웍스",     "asset_type": "STOCK", "sector": "사이버보안",    "is_holding": False, "display_order": 22},
    {"tv_symbol": "NYSE:LLY",     "yf_ticker": "LLY",       "name": "일라이 릴리",           "asset_type": "STOCK", "sector": "바이오/치매·암", "is_holding": False, "display_order": 23},
    {"tv_symbol": "NYSE:MRK",     "yf_ticker": "MRK",       "name": "머크 (암정복·키트루다)", "asset_type": "STOCK", "sector": "바이오/치매·암", "is_holding": False, "display_order": 24},
    {"tv_symbol": "NYSE:IONQ",    "yf_ticker": "IONQ",      "name": "아이온큐",              "asset_type": "STOCK", "sector": "양자컴퓨팅",    "is_holding": False, "display_order": 25},
    {"tv_symbol": "NASDAQ:RGTI",  "yf_ticker": "RGTI",      "name": "리게티 컴퓨팅",         "asset_type": "STOCK", "sector": "양자컴퓨팅",    "is_holding": False, "display_order": 26},
    {"tv_symbol": "NASDAQ:CEG",   "yf_ticker": "CEG",       "name": "컨스텔레이션 에너지",   "asset_type": "STOCK", "sector": "전력/SMR",      "is_holding": False, "display_order": 27},
    {"tv_symbol": "NYSE:ETN",     "yf_ticker": "ETN",       "name": "이튼 (전력그리드)",     "asset_type": "STOCK", "sector": "전력/SMR",      "is_holding": False, "display_order": 28},
    {"tv_symbol": "NYSE:SMR",     "yf_ticker": "SMR",       "name": "뉴스케일 파워 (SMR)",   "asset_type": "STOCK", "sector": "전력/SMR",      "is_holding": False, "display_order": 29},
    {"tv_symbol": "NYSE:OKLO",    "yf_ticker": "OKLO",      "name": "오클로 (차세대 SMR)",   "asset_type": "STOCK", "sector": "전력/SMR",      "is_holding": False, "display_order": 30},
]

HOLDING_TICKERS: set[str] = {w["yf_ticker"].upper() for w in DEFAULT_WATCHLIST if w.get("is_holding")}
SECTOR_OVERRIDES: dict[str, str] = {"SPCX": "우주항공/방산"}

# 공식 기본 모델 목록. GitHub Variables/Secrets 의 GEMINI_MODELS(쉼표 구분)로 코드 수정 없이 교체 가능.
DEFAULT_GEMINI_MODELS = [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-flash-latest",  # 최종 폴백(별칭) — 개별 모델 단종 시에도 동작하도록
]

HISTORY_PERIOD = "2y"        # 200일선·52주·1년 수익률 계산에 충분한 기간
SPARKLINE_DAYS = 66          # 약 3개월
CORRELATION_DAYS = 90


@dataclass
class Settings:
    target_date: str
    supabase_url: str | None
    supabase_key: str | None
    gemini_key: str | None
    gemini_models: list[str]
    generated_at: datetime

    @property
    def has_supabase(self) -> bool:
        return bool(self.supabase_url and self.supabase_key)

    @property
    def has_gemini(self) -> bool:
        return bool(self.gemini_key)


def load_settings(target_date: str | None = None) -> Settings:
    now = datetime.now(KST)
    date = (target_date or os.environ.get("TARGET_DATE", "")).strip() or now.strftime("%Y-%m-%d")
    models_env = os.environ.get("GEMINI_MODELS", "").strip()
    models = [m.strip() for m in models_env.split(",") if m.strip()] or list(DEFAULT_GEMINI_MODELS)
    return Settings(
        target_date=date,
        supabase_url=os.environ.get("SUPABASE_URL") or None,
        supabase_key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or None,
        gemini_key=os.environ.get("GEMINI_API_KEY") or None,
        gemini_models=models,
        generated_at=now,
    )
