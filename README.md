# Market Brief v3 · 글로벌 시황 & 투자 의사결정 대시보드

매일 미국·한국 장 마감 데이터를 자동 수집·분석해 Supabase에 적재하고, GitHub Pages 정적 웹앱으로 제공하는 **장기 운영형 글로벌 시황 & 투자 의사결정 도구**입니다.

---

## 1. 아키텍처 & 디렉터리 구조

빌드 도구 의존성 없는 **Native ES Modules 프런트엔드** + **모듈형 Python 백엔드 파이프라인**으로 구성해 향후 2~3년 이상 유지보수 부담 없이 운영할 수 있습니다.

```text
market-brief/
├── .github/workflows/
│   ├── daily_briefing.yml        # 화~토 07:30 KST 자동 실행 + 수동 실행 옵션(target_date, no_ai)
│   └── ci.yml                    # push/PR 시 pytest 단위 테스트 + JS 문법 자동 검증
├── backend/market_brief/
│   ├── config.py                 # 매크로 14개·S&P 500 11대 섹터 ETF·Gemini 모델 설정 단일 소스
│   ├── market_data.py            # yfinance 배치 수집 + 누락 티커 개별 재시도 + 검증된 뉴스/실적일정
│   ├── analytics.py              # 순수 계산(RSI14, MA20/50/200, 52주 낙폭, 변동성, 시장 온도계, 90일 상관관계)
│   ├── builders.py               # 매크로·S&P 500 11대 섹터맵·관심종목 섹터 타일맵 조립
│   ├── ai.py                     # Gemini 구조화 요약 + 다중 모델 폴백 + 규칙 기반 대체 요약
│   ├── storage.py                # Supabase upsert + monthly_reports 자동 집계 갱신 + JSON 스냅샷
│   └── pipeline.py               # 전체 오케스트레이션 (--dry-run, --date, --no-ai 지원)
├── scripts/
│   ├── generate_briefing.py      # GitHub Actions / CLI 진입점
│   └── requirements.txt          # Python 의존성 (버전 범위 지정)
├── js/
│   ├── config.js                 # Supabase 공개 설정·지표 메타데이터·배당 프리셋
│   ├── utils.js                  # 포맷/보안 이스케이프/레거시 섹터맵 자동 복원/SVG 스파크라인
│   ├── api.js                    # Supabase 페이지네이션 조회(1,000건 이상 장기 아카이브 대응) & 날짜별 캐시
│   ├── app.js                    # 앱 컨트롤러·연/월/일 아카이브 트리·URL 해시·키보드 단축키
│   └── components/
│       ├── heatmap.js            # 당일 S&P 500 11대 섹터맵(1D/1W/1M/3M/YTD) + 관심종목 타일맵 + 실시간 히트맵
│       ├── briefing.js           # 시장 온도계·카테고리 매크로·기술적 스크리너·KRX 스마트 차트·상관관계·일정
│       ├── monthly.js            # 월간 매크로 비교 테이블 + 인터랙티브 SVG 추이 차트
│       └── tools.js              # 5종 투자 의사결정 계산기 (브라우저 localStorage 전용)
├── css/app.css                   # 다크/라이트 테마·US/KR 색상 기준·반응형 트레맵 스타일
├── sql/upgrade_v3.sql            # 장기 운영용 Supabase 인덱스·RLS 확인 스크립트 (선택 실행)
├── tests/                        # pytest 백엔드 단위 테스트
└── index.html                    # 메인 대시보드
```

---

## 2. 주요 기능 (v3 업그레이드)

1. **당일 섹터맵 완전 복구 & 고도화**
   - 기존 `asset_type == "해외주식"` 필터 불일치로 타일이 비어 보이던 버그를 해결했습니다.
   - **S&P 500 11대 섹터 ETF(XLK~XLB)** 기반 가중 타일맵(`당일 / 1주 / 1개월 / 3개월 / YTD` 전환)과 **관심종목 섹터 타일맵(US+KR 통합)**을 함께 제공합니다.
   - 기존 DB에 저장된 과거 날짜도 `watchlist_comments` 기반으로 섹터 타일을 자동 복원합니다.
2. **투자 의사결정 보조 지표**
   - **시장 투자 온도계 (0~100)**: S&P 500/코스피 200일선 추세, 1개월 모멘텀, VIX, 섹터 폭, 장단기 금리차(10Y-3M) 6팩터 종합.
   - **관심종목 기술적 스크리너**: RSI(14), 50/200일선 괴리, 52주 고점 대비 낙폭·레인지 바, 1년 변동성·MDD, 실적발표·배당락일, 과매도/추세 시그널 필터 및 정렬.
   - **90일 상관관계 매트릭스**: 보유/관심 자산 간 동조화 및 금·환율 완충 효과 확인.
   - **KRX 종목 스마트 차트**: 무료 TradingView 임베드 제한이 있는 국내 종목은 3개월 종가 SVG 차트 + 네이버 증권·TradingView·Yahoo Finance 바로가기를 제공합니다.
3. **5종 투자 계산기 (100% 브라우저 로컬 계산 · 개인정보 미전송)**
   - **포지션 사이징 & 손익비(R:R)**: 허용 리스크(%) 기반 적정 매수 수량 및 손익분기 승률 계산 (관심종목 현재가 원클릭 연동).
   - **물타기(평단가) & 목표가**: 추가 매수 시 신규 평단가, 본전 필요 상승률, 환율 반영 원화 평가손익, 3단계 분할 매수 비교.
   - **적립식(DCA) & 복리 시뮬레이터**: 연도별 원금/복리 수익 SVG 차트, 물가 반영 실질 구매력, 보수/기준/공격 3-시나리오 비교.
   - **리밸런싱 & 환율 민감도**: 일반 리밸런싱 및 **무매도 추가입금 리밸런싱** 지원 + 원/달러 환율 ±50원/±100원 변동 시 자산 영향 시뮬레이션.
   - **목표 배당 · 인컴 계산기**: SCHD·O·JEPQ·KO 프리셋, 배당소득세/비과세(ISA·연금) 반영, 배당 재투자(DRIP) 목표 달성 시점 계산.

---

## 3. 장기 운영(2~3년) 설정 가이드

### GitHub Repository Secrets (필수)
| 이름 | 설명 |
| :--- | :--- |
| `GEMINI_API_KEY` | Google AI Studio API 키 |
| `SUPABASE_URL` | Supabase 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` 비밀 키 |

### GitHub Repository Variables (선택 · 코드 수정 없이 모델 교체)
| 이름 | 예시 |
| :--- | :--- |
| `GEMINI_MODELS` | `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-flash-latest` |

향후 Gemini 모델 버전이 변경되더라도 **Settings > Secrets and variables > Actions > Variables**에서 `GEMINI_MODELS`만 수정하면 코드 배포 없이 즉시 반영됩니다. 모든 AI 호출이 실패하더라도 규칙 기반 요약 폴백으로 당일 데이터는 빠짐없이 적재됩니다.

### 로컬 테스트 & 드라이런
```bash
pip install -r scripts/requirements.txt pytest
pytest -v
python scripts/generate_briefing.py --dry-run --no-ai --output /tmp/briefing.json
```

### 선택 SQL 인덱스 적용
장기 아카이브 조회 성능을 높이려면 [sql/upgrade_v3.sql](sql/upgrade_v3.sql)을 Supabase SQL Editor에서 1회 실행하세요 (실행하지 않아도 백엔드 v3는 기존 테이블과 즉시 호환됩니다).
