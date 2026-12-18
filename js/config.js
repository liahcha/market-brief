// Market Brief v4 — Public Frontend Configuration
// 주의: 반드시 공개용 Publishable(anon) 키만 넣습니다. (Secret 키 절대 금지)

export const SUPABASE_URL = "https://esbmqqqgpugicvxnfeqt.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fa7-OwRpTiq0OVkrUFllcg_3s_Ii-n1";

// 2026년 11월 1일부터 정식 일간 운영 기준 (26년 10월 테스트 데이터 제외)
export const ARCHIVE_START_DATE = "2026-11-01";

export const DEFAULT_WATCHLIST = [
  // --- 보유 종목 (20개) ---
  { tv_symbol: "NASDAQ:NVDA",  yf_ticker: "NVDA",      name: "엔비디아",              asset_type: "STOCK", sector: "AI/반도체",     is_holding: true },
  { tv_symbol: "NASDAQ:GOOGL", yf_ticker: "GOOGL",     name: "알파벳 A",              asset_type: "STOCK", sector: "빅테크",        is_holding: true },
  { tv_symbol: "NASDAQ:ASML",  yf_ticker: "ASML",      name: "ASML",                  asset_type: "STOCK", sector: "AI/반도체",     is_holding: true },
  { tv_symbol: "NASDAQ:MSFT",  yf_ticker: "MSFT",      name: "마이크로소프트",        asset_type: "STOCK", sector: "빅테크",        is_holding: true },
  { tv_symbol: "NASDAQ:TSLA",  yf_ticker: "TSLA",      name: "테슬라",                asset_type: "STOCK", sector: "로보틱스",      is_holding: true },
  { tv_symbol: "NASDAQ:AMZN",  yf_ticker: "AMZN",      name: "아마존닷컴",            asset_type: "STOCK", sector: "빅테크",        is_holding: true },
  { tv_symbol: "NASDAQ:SPCX",  yf_ticker: "SPCX",      name: "스페이스X",             asset_type: "STOCK", sector: "우주항공/방산", is_holding: true },
  { tv_symbol: "NASDAQ:PLTR",  yf_ticker: "PLTR",      name: "팔란티어 테크",         asset_type: "STOCK", sector: "AI/반도체",     is_holding: true },
  { tv_symbol: "NYSE:UNH",     yf_ticker: "UNH",       name: "유나이티드 헬스 그룹",  asset_type: "STOCK", sector: "헬스케어/금융", is_holding: true },
  { tv_symbol: "NYSE:BAC",     yf_ticker: "BAC",       name: "뱅크오브아메리카",      asset_type: "STOCK", sector: "헬스케어/금융", is_holding: true },
  { tv_symbol: "NYSE:O",       yf_ticker: "O",         name: "리얼티인컴",            asset_type: "STOCK", sector: "배당/인컴",     is_holding: true },
  { tv_symbol: "AMEX:SCHD",    yf_ticker: "SCHD",      name: "SCHD",                  asset_type: "ETF",   sector: "배당/인컴",     is_holding: true },
  { tv_symbol: "NYSE:KO",      yf_ticker: "KO",        name: "코카콜라",              asset_type: "STOCK", sector: "배당/인컴",     is_holding: true },
  { tv_symbol: "NASDAQ:JEPQ",  yf_ticker: "JEPQ",      name: "JEPQ",                  asset_type: "ETF",   sector: "배당/인컴",     is_holding: true },
  { tv_symbol: "KRX:000660",   yf_ticker: "000660.KS", name: "SK하이닉스",            asset_type: "STOCK", sector: "AI/반도체",     is_holding: true },
  { tv_symbol: "KRX:005930",   yf_ticker: "005930.KS", name: "삼성전자",              asset_type: "STOCK", sector: "AI/반도체",     is_holding: true },
  { tv_symbol: "KRX:379800",   yf_ticker: "379800.KS", name: "KODEX 미국S&P500",      asset_type: "ETF",   sector: "지수/인덱스",   is_holding: true },
  { tv_symbol: "KRX:379810",   yf_ticker: "379810.KS", name: "KODEX 미국나스닥100",   asset_type: "ETF",   sector: "지수/인덱스",   is_holding: true },
  { tv_symbol: "KRX:411060",   yf_ticker: "411060.KS", name: "ACE KRX금현물",         asset_type: "ETF",   sector: "안전자산",      is_holding: true },
  { tv_symbol: "KRX:489250",   yf_ticker: "489250.KS", name: "KODEX 미국배당다우존스", asset_type: "ETF",  sector: "배당/인컴",     is_holding: true },
  // --- 신규 미래 테마 관심종목 (10개) ---
  { tv_symbol: "NASDAQ:CRWD",  yf_ticker: "CRWD",      name: "크라우드스트라이크",    asset_type: "STOCK", sector: "사이버보안",    is_holding: false },
  { tv_symbol: "NASDAQ:PANW",  yf_ticker: "PANW",      name: "팔로알토 네트웍스",     asset_type: "STOCK", sector: "사이버보안",    is_holding: false },
  { tv_symbol: "NYSE:LLY",     yf_ticker: "LLY",       name: "일라이 릴리",           asset_type: "STOCK", sector: "바이오/치매·암", is_holding: false },
  { tv_symbol: "NYSE:MRK",     yf_ticker: "MRK",       name: "머크 (암정복·키트루다)", asset_type: "STOCK", sector: "바이오/치매·암", is_holding: false },
  { tv_symbol: "NYSE:IONQ",    yf_ticker: "IONQ",      name: "아이온큐",              asset_type: "STOCK", sector: "양자컴퓨팅",    is_holding: false },
  { tv_symbol: "NASDAQ:RGTI",  yf_ticker: "RGTI",      name: "리게티 컴퓨팅",         asset_type: "STOCK", sector: "양자컴퓨팅",    is_holding: false },
  { tv_symbol: "NASDAQ:CEG",   yf_ticker: "CEG",       name: "컨스텔레이션 에너지",   asset_type: "STOCK", sector: "전력/SMR",      is_holding: false },
  { tv_symbol: "NYSE:ETN",     yf_ticker: "ETN",       name: "이튼 (전력그리드)",     asset_type: "STOCK", sector: "전력/SMR",      is_holding: false },
  { tv_symbol: "NYSE:SMR",     yf_ticker: "SMR",       name: "뉴스케일 파워 (SMR)",   asset_type: "STOCK", sector: "전력/SMR",      is_holding: false },
  { tv_symbol: "NYSE:OKLO",    yf_ticker: "OKLO",      name: "오클로 (차세대 SMR)",   asset_type: "STOCK", sector: "전력/SMR",      is_holding: false }
];

export const HOLDING_TICKER_SET = new Set(
  DEFAULT_WATCHLIST.filter((w) => w.is_holding).map((w) => w.yf_ticker.toUpperCase())
);

export const SECTOR_OVERRIDES = {
  SPCX: "우주항공/방산"
};

// 섹터별 대표 색상 및 기본 연 변동성/최대낙폭 추정치 (실제 DB 지표가 없을 때 보조로만 사용)
export const SECTOR_META = {
  "AI/반도체":     { color: "#3b82f6", vol: 44, mdd: -38, defensive: false },
  "빅테크":        { color: "#6366f1", vol: 28, mdd: -24, defensive: false },
  "로보틱스":      { color: "#8b5cf6", vol: 52, mdd: -44, defensive: false },
  "우주항공/방산": { color: "#0ea5e9", vol: 42, mdd: -35, defensive: false },
  "사이버보안":    { color: "#06b6d4", vol: 38, mdd: -32, defensive: false },
  "바이오/치매·암": { color: "#ec4899", vol: 29, mdd: -25, defensive: false },
  "양자컴퓨팅":    { color: "#f97316", vol: 78, mdd: -62, defensive: false },
  "전력/SMR":      { color: "#eab308", vol: 46, mdd: -38, defensive: false },
  "헬스케어/금융": { color: "#14b8a6", vol: 24, mdd: -20, defensive: true },
  "배당/인컴":     { color: "#10b981", vol: 16, mdd: -15, defensive: true },
  "지수/인덱스":   { color: "#64748b", vol: 18, mdd: -18, defensive: false },
  "안전자산":      { color: "#f59e0b", vol: 14, mdd: -12, defensive: true },
  "기타":          { color: "#94a3b8", vol: 30, mdd: -28, defensive: false }
};

// 최근 참고가 (DB에 신규 편입 종목 가격이 아직 적재되지 않았을 때 시뮬레이터 자동 입력용)
export const FALLBACK_REF_PRICES = {
  NVDA: 123.28, GOOGL: 266.0, ASML: 1329.46, MSFT: 422.29, TSLA: 363.56,
  AMZN: 250.29, SPCX: 152.41, PLTR: 182.96, UNH: 338.88, BAC: 44.78,
  O: 55.20, SCHD: 28.40, KO: 63.50, JEPQ: 54.10,
  "000660.KS": 210000, "005930.KS": 65000, "379800.KS": 20500,
  "379810.KS": 21800, "411060.KS": 18200, "489250.KS": 12400,
  CRWD: 241.10, PANW: 465.99, LLY: 1325.00, MRK: 137.89,
  IONQ: 33.05, RGTI: 11.25, CEG: 268.03, ETN: 331.68, SMR: 2.68, OKLO: 20.22
};

export const MONTHLY_INDICATORS = [
  { key: "sp500",  label: "S&P 500",               cat: "미국 증시",    invert: false, unit: "" },
  { key: "nasdaq", label: "나스닥 종합 (IXIC)",     cat: "미국 증시",    invert: false, unit: "" },
  { key: "dow",    label: "다우존스 (DJI)",         cat: "미국 증시",    invert: false, unit: "" },
  { key: "sox",    label: "필라델피아 반도체 (SOX)", cat: "미국 증시",    invert: false, unit: "" },
  { key: "kospi",  label: "코스피 (KOSPI)",         cat: "한국 증시",    invert: false, unit: "" },
  { key: "kosdaq", label: "코스닥 (KOSDAQ)",        cat: "한국 증시",    invert: false, unit: "" },
  { key: "usdkrw", label: "원/달러 환율",           cat: "환율·금리",    invert: false, unit: "원" },
  { key: "dxy",    label: "달러 인덱스 (DXY)",      cat: "환율·금리",    invert: false, unit: "" },
  { key: "us10y",  label: "미 국채 10년물",         cat: "환율·금리",    invert: false, unit: "%" },
  { key: "us3m",   label: "미 국채 3개월물",        cat: "환율·금리",    invert: false, unit: "%" },
  { key: "wti",    label: "국제유가 (WTI)",         cat: "원자재·리스크", invert: false, unit: "$" },
  { key: "gold",   label: "금 선물 (Gold)",         cat: "원자재·리스크", invert: false, unit: "$" },
  { key: "btc",    label: "비트코인 (BTC)",         cat: "원자재·리스크", invert: false, unit: "$" },
  { key: "vix",    label: "변동성지수 (VIX)",       cat: "원자재·리스크", invert: true,  unit: "" }
];

export const MACRO_CATEGORIES = ["전체", "미국 증시", "한국 증시", "환율·금리", "원자재·리스크"];

export const SECTOR_TREEMAP_LAYOUT = {
  XLK:  { col: 5, row: 2 },
  XLF:  { col: 4, row: 1 },
  XLY:  { col: 3, row: 1 },
  XLC:  { col: 4, row: 1 },
  XLV:  { col: 3, row: 1 },
  XLI:  { col: 3, row: 1 },
  XLP:  { col: 2, row: 1 },
  XLE:  { col: 2, row: 1 },
  XLU:  { col: 2, row: 1 },
  XLRE: { col: 2, row: 1 },
  XLB:  { col: 1, row: 1 }
};

export const DIVIDEND_PRESETS = [
  { label: "SCHD (미국 배당성장)", yieldPct: 3.6, growthPct: 8.0 },
  { label: "O (리얼티인컴 월배당)", yieldPct: 5.5, growthPct: 3.0 },
  { label: "JEPQ (커버드콜 고배당)", yieldPct: 9.5, growthPct: 1.0 },
  { label: "KO (코카콜라 배당귀족)", yieldPct: 3.1, growthPct: 4.5 },
  { label: "KODEX 미배당다우존스", yieldPct: 3.7, growthPct: 7.5 }
];

// 시뮬레이터 원클릭 신규 테마 편입 번들
export const SIMULATOR_THEME_BUNDLES = [
  { id: "cyber",   label: "+ 사이버보안",    tickers: ["CRWD", "PANW"],      amountMan: 250 },
  { id: "bio",     label: "+ 바이오·치매/암", tickers: ["LLY", "MRK"],        amountMan: 250 },
  { id: "power",   label: "+ 전력·SMR",      tickers: ["CEG", "ETN", "SMR"], amountMan: 200 },
  { id: "quantum", label: "+ 양자컴퓨팅",    tickers: ["IONQ", "RGTI"],      amountMan: 150 },
  { id: "defense", label: "+ 배당·금 방어",   tickers: ["SCHD", "411060.KS"], amountMan: 300 }
];

if (typeof window !== "undefined") {
  window.APP_CONFIG = { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY };
}
