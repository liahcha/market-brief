-- Market Brief v4 — Watchlist 확장(보유 마크 + 신규 테마 10종목 + SPCX 우주항공/방산) & 26년 10월 정리
-- Supabase SQL Editor에서 1회 실행하시면 is_holding 컬럼 생성 및 DB 정리가 즉시 완료됩니다.

-- 1. watchlist 테이블에 보유 여부(is_holding) 컬럼 추가
ALTER TABLE public.watchlist
  ADD COLUMN IF NOT EXISTS is_holding BOOLEAN NOT NULL DEFAULT false;

-- 2. 기존 20종목 전체 '보유(is_holding = true)' 처리 및 SPCX 섹터 교정
UPDATE public.watchlist
SET is_holding = true
WHERE yf_ticker IN (
  'NVDA','GOOGL','ASML','MSFT','TSLA','AMZN','SPCX','PLTR','UNH','BAC',
  'O','SCHD','KO','JEPQ','000660.KS','005930.KS','379800.KS','379810.KS','411060.KS','489250.KS'
);

UPDATE public.watchlist
SET sector = '우주항공/방산'
WHERE yf_ticker = 'SPCX';

-- 3. 신규 미래 테마 대표주 10종목 추가 (사이버보안 / 바이오·치매·암정복 / 양자컴퓨팅 / 전력그리드·SMR)
INSERT INTO public.watchlist (tv_symbol, yf_ticker, name, asset_type, sector, display_order, is_active, is_holding)
SELECT v.tv_symbol, v.yf_ticker, v.name, v.asset_type, v.sector, v.display_order, true, false
FROM (VALUES
  ('NASDAQ:CRWD', 'CRWD', '크라우드스트라이크',    'STOCK', '사이버보안',    21),
  ('NASDAQ:PANW', 'PANW', '팔로알토 네트웍스',     'STOCK', '사이버보안',    22),
  ('NYSE:LLY',    'LLY',  '일라이 릴리',           'STOCK', '바이오/치매·암', 23),
  ('NYSE:MRK',    'MRK',  '머크 (암정복·키트루다)', 'STOCK', '바이오/치매·암', 24),
  ('NYSE:IONQ',   'IONQ', '아이온큐',              'STOCK', '양자컴퓨팅',    25),
  ('NASDAQ:RGTI', 'RGTI', '리게티 컴퓨팅',         'STOCK', '양자컴퓨팅',    26),
  ('NASDAQ:CEG',  'CEG',  '컨스텔레이션 에너지',   'STOCK', '전력/SMR',      27),
  ('NYSE:ETN',    'ETN',  '이튼 (전력그리드)',     'STOCK', '전력/SMR',      28),
  ('NYSE:SMR',    'SMR',  '뉴스케일 파워 (SMR)',   'STOCK', '전력/SMR',      29),
  ('NYSE:OKLO',   'OKLO', '오클로 (차세대 SMR)',   'STOCK', '전력/SMR',      30)
) AS v(tv_symbol, yf_ticker, name, asset_type, sector, display_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.watchlist w WHERE w.yf_ticker = v.yf_ticker
);

-- 4. 2026년 10월 테스트 데이터 삭제 (2026년 11월 1일부터 정식 운영 기준)
DELETE FROM public.daily_briefings WHERE briefing_date < '2026-11-01';
DELETE FROM public.monthly_reports WHERE month_key < '2026-11';
