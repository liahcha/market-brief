-- Market Brief v3 — Optional Supabase Performance & Hygiene SQL
-- 주의: 백엔드 v3는 기존 테이블 컬럼과 100% 호환되므로 이 SQL을 실행하지 않아도 즉시 동작합니다.
-- 다만 2~3년 이상 장기 운영 시 조회 성능과 보안을 위해 Supabase SQL Editor에서 1회 실행을 권장합니다.

-- 1. 날짜 역순 조회 인덱스 (750~1,200일+ 장기 아카이브 고속 조회)
CREATE INDEX IF NOT EXISTS idx_daily_briefings_date_desc
  ON public.daily_briefings (briefing_date DESC);

CREATE INDEX IF NOT EXISTS idx_watchlist_active_order
  ON public.watchlist (is_active, display_order);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_month_key
  ON public.monthly_reports (month_key DESC);

-- 2. RLS(Row Level Security) 공개 읽기 전용 정책 확인
ALTER TABLE public.daily_briefings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_briefings' AND policyname = 'Public read daily_briefings'
  ) THEN
    CREATE POLICY "Public read daily_briefings" ON public.daily_briefings FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'watchlist' AND policyname = 'Public read watchlist'
  ) THEN
    CREATE POLICY "Public read watchlist" ON public.watchlist FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'monthly_reports' AND policyname = 'Public read monthly_reports'
  ) THEN
    CREATE POLICY "Public read monthly_reports" ON public.monthly_reports FOR SELECT USING (true);
  END IF;
END $$;
