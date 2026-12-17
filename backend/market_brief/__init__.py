"""Market Brief daily data pipeline.

Modules
-------
config       : 정적 설정(티커 레지스트리, 섹터 ETF, 환경변수)
market_data  : yfinance 배치 수집 + 개별 재시도, 뉴스/실적 일정
analytics    : 순수 계산 함수(수익률, RSI, 이동평균, 낙폭, 변동성, 시장 온도계, 상관관계)
builders     : 원시 데이터 → 저장용 payload 조립(매크로 카드, 섹터맵, 관심종목 분석)
ai           : Gemini 구조화 출력 + 모델 폴백 + 규칙 기반 대체 요약
storage      : Supabase 저장(컬럼 호환 폴백) + 정적 JSON 스냅샷
pipeline     : 전체 오케스트레이션
"""

SCHEMA_VERSION = 3
