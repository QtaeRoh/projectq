# 선택과목 진로 탐색기

고2·고3 선택과목(2022 개정)별로 진로 계열 추천 방향, 시의성 질문, 진로역량 질문을 보여 주고, 회원별 맞춤 주제와 회원 선택 비율, AI 맞춤 추천을 제공하는 서비스입니다.

## 시작하기
```bash
npm install
cp .env.example .env.local   # 값 채우기 (비워 두면 로그인 없이 로컬 모드)
npm run dev
```

## Supabase 설정
1. 새 프로젝트를 만듭니다.
2. SQL 편집기에서 `supabase/migrations/0001_init.sql`을 실행합니다.
3. Authentication → URL Configuration에서 Site URL과 Redirect URL에 배포 주소를 넣습니다.
4. Project Settings → API의 URL, anon key, service role key를 `.env.local`과 Vercel 환경 변수에 넣습니다.

## 배포 (Vercel)
GitHub 저장소를 Vercel에 연결하고 `.env.example`의 변수를 모두 등록하면 됩니다.

문서: `AGENTS.md`(Claude Code·Codex 공통 작업 지침), `docs/BUSINESS.md`(요금·예산), `docs/ROADMAP.md`(다음 작업)
