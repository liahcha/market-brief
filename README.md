# Market Brief · Automated Global Macro & Portfolio Web App

글로벌 시황 브리핑(`index.html`)과 비공개 개인 포트폴리오(`portfolio.html`)를 분리하여 운영하는 정적 웹앱(PWA 지원) 및 자동화 데이터 파이프라인입니다.

---

## 1. GitHub 저장소 디렉터리 구조 (`market-brief`)

드라이브의 `1. GitHub_업로드용` 폴더에 정리된 파일들을 아래와 같이 배치해 주세요.

```text
market-brief/
├── .github/
│   └── workflows/
│       └── daily-briefing.yml   # 매일 KST 08:30 자동 수집 및 GitHub Pages 배포
├── icons/
│   ├── favicon-32.png           # 브라우저 파비콘 (32x32)
│   ├── apple-touch-icon.png     # iOS 홈 화면 아이콘 (180x180)
│   ├── icon-192.png             # PWA 매니페스트 아이콘 (192x192)
│   └── icon-512.png             # PWA 매니페스트 아이콘 (512x512)
├── js/
│   ├── briefing.js              # 보조 시황 데이터 조회 모듈
│   └── portfolio.js             # portfolio.html용 Google Apps Script API 연동
├── scripts/
│   └── generate_briefing.py     # 글로벌 지수·관심종목 수집 + Gemini AI 요약 + Supabase 적재
├── index.html                   # 메인 글로벌 시황 브리핑 대시보드 (모바일 반응형·PWA)
├── portfolio.html               # 개인 포트폴리오 조회 페이지 (런타임 GAS 토큰 인증)
├── manifest.json                # PWA 앱 매니페스트 설정
├── requirements.txt             # Python 의존성 목록
├── .gitignore                   # 민감정보(.env, 기존 자산 HTML 등) 제외 규칙
├── .env.example                 # 환경변수 템플릿 (실제 값 미포함)
└── README.md                    # 프로젝트 안내서
```

**참고:** 드라이브에서 개별 파일을 다운로드할 경우 `gitignore.txt`, `env.example.txt` 파일은 GitHub 업로드 시 각각 `.gitignore`, `.env.example`로 이름을 변경해 주세요.

---

## 2. 관심종목(Watchlist) 및 차트 연동 안내

- **관심종목 구성 (총 19종목 · 비상장 SPCX 제외)**:
  - **미국 종목/ETF (13개)**: `NVDA`, `GOOGL`, `ASML`, `MSFT`, `TSLA`, `AMZN`, `PLTR`, `UNH`, `BAC`, `O`, `SCHD`, `KO`, `JEPQ` (TradingView 실시간 위젯 지원)
  - **한국 종목/ETF (6개)**: `000660`(SK하이닉스), `005930`(삼성전자), `379800`(KODEX 미국S&P500), `379810`(KODEX 미국나스닥100), `411060`(ACE KRX금현물), `489250`(KODEX 미국배당다우존스)
  - 한국거래소(`KRX`) 종목은 무료 외부 임베드 위젯의 시세 제공 제한을 고려해, 종목 선택 시 **네이버 증권 · TradingView 웹 · Google Finance** 바로가기 패널이 자동으로 표시됩니다.
- Supabase `watchlist` 테이블을 운영 중인 경우 `2. GitHub_비업로드_보안 및 백엔드설정/supabase_schema.sql` 전체를 SQL Editor에서 실행하면 `headline` 컬럼과 19개 관심종목이 자동 반영됩니다.

---

## 3. GitHub Repository Secrets 설정

GitHub 저장소의 **Settings > Secrets and variables > Actions > New repository secret**에 아래 3개 키를 등록해야 워크플로우가 정상 동작합니다.

| Secret 이름 | 설명 |
| :--- | :--- |
| `GEMINI_API_KEY` | Google AI Studio에서 발급받은 Gemini API 키 |
| `SUPABASE_URL` | Supabase 프로젝트 URL (`https://xxxx.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` 비밀 키 (DB 쓰기 권한용) |

---

## 4. 보안 아키텍처 요약

1. **시황 데이터 (`index.html`)**: 공개 가능한 글로벌 지수·뉴스·요약만 Supabase `daily_briefings` 테이블에 저장하고, 프론트엔드에서는 읽기 전용 `anon` 키만 사용합니다.
2. **개인 자산 데이터 (`portfolio.html`)**: 보유 종목·수량·매입평단·계좌 잔액은 GitHub나 Supabase에 저장하지 않고, 비공개 Google Sheets(`Financial Status`)와 연동된 **Google Apps Script Web App**을 통해 브라우저 인증 후 실시간으로만 조회합니다.
