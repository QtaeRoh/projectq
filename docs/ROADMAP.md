# 로드맵

## 0단계 — 지금 들어 있는 것
- [x] 과목 보드, 진로 탭, 추천 방향, 시의성·진로역량 질문 (`components/Explorer.tsx`)
- [x] 내 진로 설정, 맞춤 주제 랭킹, 주제 선택(최대 10개)
- [x] Supabase 스키마: profiles, subscriptions, coupons, picks, ai_usage, 선택 비율 집계 함수
- [x] AI 맞춤 추천 API: 로그인 확인 → 월 한도 확인 → Claude 호출 → 사용량 기록

## 1단계 — 연결과 첫 배포
- [x] Supabase 프로젝트 생성, `0001_init.sql` 적용, 이메일 로그인 설정(Site URL, Redirect URL)
- [x] Vercel 프로젝트 연결, 환경 변수 등록(.env.example 참고)
- [ ] 도메인 연결
- [ ] 실제 로그인·주제 선택·선택 비율·AI 추천 동작 확인

## 2단계 — 결제
- [ ] 토스페이먼츠 빌링 연동: 카드 등록(빌링키) → 월 결제 → `subscriptions` 갱신(서버, service role)
- [ ] 쿠폰 입력 → `coupons` 검증 → `price_tier='coupon'`, `coupon_until` 설정, 만료 시 정가 전환
- [ ] 결제 실패·해지·환불 처리, 웹훅
- [ ] 요금제 안내·결제 페이지, 이용약관·개인정보 처리방침·환불 규정

## 3단계 — 프리미엄 기능
- [ ] 진로역량 답변 피드백: 지시문·평가 기준 프롬프트 캐싱
- [ ] 탐구주제 추천서 Word: 배치 API로 생성 후 다운로드
- [ ] 회원별 이번 달 AI 사용량 표시

## 4단계 — 운영
- [ ] 관리자 화면: 회원 수, 구독 현황, 월 AI 원가(`ai_usage` 합계), 쿠폰 발급
- [ ] 학기마다 시의성 이슈·주제 데이터 갱신(`docs/prototype/build_data.py`)
- [ ] 학기권 요금, 학원·학교 단체 요금
