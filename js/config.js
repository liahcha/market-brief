// Market Brief v3 — Public Frontend Configuration
// 주의: 반드시 공개용 Publishable(anon) 키만 넣습니다. (Secret 키 절대 금지)

export const SUPABASE_URL = "https://esbmqqqgpugicvxnfeqt.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fa7-OwRpTiq0OVkrUFllcg_3s_Ii-n1";

export const DEFAULT_WATCHLIST = [
  { tv_symbol: "NASDAQ:NVDA",  yf_ticker: "NVDA",      name: "엔비디아",              asset_type: "STOCK", sector: "AI/반도체" },
  { tv_symbol: "NASDAQ:GOOGL", yf_ticker: "GOOGL",     name: "알파벳 A",              asset_type: "STOCK", sector: "빅테크" },
  { tv_symbol: "NASDAQ:ASML",  yf_ticker: "ASML",      name: "ASML",                  asset_type: "STOCK", sector: "AI/반도체" },
  { tv_symbol: "NASDAQ:MSFT",  yf_ticker: "MSFT",      name: "마이크로소프트",        asset_type: "STOCK", sector: "빅테크" },
  { tv_symbol: "NASDAQ:TSLA",  yf_ticker: "TSLA",      name: "테슬라",                asset_type: "STOCK", sector: "로보틱스" },
  { tv_symbol: "NASDAQ:AMZN",  yf_ticker: "AMZN",      name: "아마존닷컴",            asset_type: "STOCK", sector: "빅테크" },
  { tv_symbol: "NASDAQ:SPCX",  yf_ticker: "SPCX",      name: "스페이스X",             asset_type: "STOCK", sector: "기타" },
  { tv_symbol: "NASDAQ:PLTR",  yf_ticker: "PLTR",      name: "팔란티어 테크",         asset_type: "STOCK", sector: "AI/반도체" },
  { tv_symbol: "NYSE:UNH",     yf_ticker: "UNH",       name: "유나이티드 헬스 그룹",  asset_type: "STOCK", sector: "헬스케어/금융" },
  { tv_symbol: "NYSE:BAC",     yf_ticker: "BAC",       name: "뱅크오브아메리카",      asset_type: "STOCK", sector: "헬스케어/금융" },
  { tv_symbol: "NYSE:O",       yf_ticker: "O",         name: "리얼티인컴",            asset_type: "STOCK", sector: "배당/인컴" },
  { tv_symbol: "AMEX:SCHD",    yf_ticker: "SCHD",      name: "SCHD",                  asset_type: "ETF",   sector: "배당/인컴" },
  { tv_symbol: "NYSE:KO",      yf_ticker: "KO",        name: "코카콜라",              asset_type: "STOCK", sector: "배당/인컴" },
  { tv_symbol: "NASDAQ:JEPQ",  yf_ticker: "JEPQ",      name: "JEPQ",                  asset_type: "ETF",   sector: "배당/인컴" },
  { tv_symbol: "KRX:000660",   yf_ticker: "000660.KS", name: "SK하이닉스",            asset_type: "STOCK", sector: "AI/반도체" },
  { tv_symbol: "KRX:005930",   yf_ticker: "005930.KS", name: "삼성전자",              asset_type: "STOCK", sector: "AI/반도체" },
  { tv_symbol: "KRX:379800",   yf_ticker: "379800.KS", name: "KODEX 미국S&P500",      asset_type: "ETF",   sector: "지수/인덱스" },
  { tv_symbol: "KRX:379810",   yf_ticker: "379810.KS", name: "KODEX 미국나스닥100",   asset_type: "ETF",   sector: "지수/인덱스" },
  { tv_symbol: "KRX:411060",   yf_ticker: "411060.KS", name: "ACE KRX금현물",         asset_type: "ETF",   sector: "안전자산" },
  { tv_symbol: "KRX:489250",   yf_ticker: "489250.KS", name: "KODEX 미국배당다우존스", asset_type: "ETF",  sector: "배당/인컴" }
];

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

// Treemap span configuration for S&P 500 11 GICS Sector ETFs (12-column grid)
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

if (typeof window !== "undefined") {
  window.APP_CONFIG = { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY };
}
