# 선택과목 진로 탐색기 — 코딩 에이전트 작업 지침

이 파일은 Claude Code와 Codex가 함께 읽는 단일 지침입니다. Claude Code는 `CLAUDE.md`가 이 파일을 불러오고, Codex는 이 파일을 바로 읽습니다. 지침을 바꿀 때는 이 파일만 고칩니다.

고2·고3 학생이 선택과목(2022 개정)을 고르면 진로 계열별 추천 방향, 시의성 질문, 진로역량 질문을 보여 주는 월 구독 서비스입니다. 회원별 맞춤 주제, 회원 선택 비율, AI 맞춤 추천을 제공합니다.

## 스택
- Next.js 16 (App Router, TypeScript), React 19
- Supabase: 이메일 로그인, Postgres, RLS — `supabase/migrations/`
- Claude API (`@anthropic-ai/sdk`): 서버 라우트에서만 호출 — `app/api/ai/`
- 배포: Vercel, 결제: 토스페이먼츠 빌링(정기결제) 예정

## 명령
- `npm run dev` — 로컬 실행 (환경 변수 없으면 로그인 없이 로컬 저장 모드로 동작)
- `npm run build` — 배포 전 반드시 통과
- `npm run typecheck`
- DB 스키마 적용: Supabase 대시보드 SQL 편집기에서 `supabase/migrations/0001_init.sql` 실행, 또는 `supabase db push`

## 폴더
- `components/Explorer.tsx` — 메인 화면(진로 설정, 맞춤 추천, 과목 보드, 결과)
- `lib/plans.ts` — 요금제·월 한도·모델. **가격을 바꾸면 예산 시트와 docs/BUSINESS.md도 함께 고칩니다.**
- `lib/recommend.ts` — 규칙 기반 맞춤 랭킹 + AI 추천 프롬프트
- `lib/pricing.ts` — 모델 단가(원가 기록용)
- `public/data/subjects.json` — 과목×진로 데이터. `docs/prototype/build_data.py`로 생성
- `docs/prototype/` — 처음 만든 단일 HTML 시안(참고용)

## 지켜야 할 원칙
1. **AI 호출은 서버에서만.** `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`를 클라이언트 코드나 `NEXT_PUBLIC_` 변수에 넣지 않습니다.
2. **호출 전 월 한도 확인, 호출 후 `ai_usage` 기록.** 원가 관리의 핵심입니다. 새 AI 기능도 같은 패턴을 따릅니다.
3. **AI는 데이터 후보 안에서만 고릅니다.** 없는 주제를 지어내지 않게 프롬프트에 후보 번호를 주고 번호로 받습니다.
4. **내부 데이터 노출 금지.** 화면·API 응답 어디에도 원본 DB의 주제ID, 포화도 수치·등급, DB·시트 이름을 내보내지 않습니다. 주제 키는 주제명 해시(`topicKey`)만 씁니다.
5. **선택 비율은 집계 숫자만.** 누가 무엇을 골랐는지는 `topic_pick_rates` 함수 밖으로 나가지 않습니다.
6. **화면 문구는 정중한 설명체(~합니다/~입니다).** 과장 수식어를 쓰지 않습니다.
7. **미성년자 서비스.** 결제는 학부모(법정대리인) 명의를 기본으로 설계합니다.

## 요금제 (확정안)
| | 정가 | 쿠폰가 |
|---|---|---|
| 베이직 | 월 9,900원 · AI 추천 20회(Haiku 5.5) | 월 4,900원 · AI 추천 10회 |
| 프리미엄 | 월 24,900원 · AI 추천 100회(Sonnet 5.5), 진로역량 피드백 40회, 추천서 4건 | 월 12,900원 · AI 추천 40회(Haiku 5.5), 피드백 20회, 추천서 1건 |
| 무료 | AI 추천 체험 월 3회 | |

자세한 근거는 `docs/BUSINESS.md`.

## 두 에이전트 협업 규칙 (Claude Code + Codex)
1. **작업마다 브랜치.** `main`에 바로 커밋하지 않습니다. 브랜치 이름에 도구를 붙입니다: `claude/<작업>`, `codex/<작업>` (예: `claude/supabase-setup`, `codex/toss-billing`).
2. **한 기능은 한 에이전트가 끝까지.** 같은 파일을 두 에이전트가 동시에 고치지 않도록, 시작 전에 `docs/ROADMAP.md`의 해당 항목 끝에 `(진행 중: claude)` 또는 `(진행 중: codex)`를 적고 커밋합니다. 끝나면 체크하고 표시를 지웁니다.
3. **시작 전에 최신화.** 작업 시작 전 `git pull origin main`, PR 전 `main`을 다시 받아 충돌을 먼저 해결합니다.
4. **PR로 합치기.** 합치기 전에 `npm run build`와 `npm run typecheck`가 통과해야 합니다. PR 설명에 무엇을 바꿨는지, 확인한 것과 확인하지 못한 것을 적습니다.
5. **공유 파일은 신중하게.** `lib/plans.ts`, `lib/types.ts`, `supabase/migrations/`, 이 파일은 여러 기능이 함께 씁니다. 바꿀 때는 PR 설명에 따로 적습니다. 마이그레이션은 기존 파일을 고치지 않고 번호를 올린 새 파일(`0002_...sql`)로 추가합니다.
6. **비밀 값은 커밋하지 않습니다.** `.env.local`은 저장소에 올리지 않고, 새 변수가 생기면 `.env.example`에 이름만 추가합니다.

## 다음 작업
`docs/ROADMAP.md`의 순서대로 진행합니다.
