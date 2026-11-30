-- 받은 AI 추천 보관
-- 한 번 나간 주제는 다시 추천되지 않으므로, 받은 추천은 계정에 남겨 언제든 다시 볼 수 있게 합니다.
-- 기록은 서버(service role)만 하고, 회원은 본인 것만 읽습니다.
create table public.ai_recs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_key text not null, -- 추천 이력(topic_claims)과 같은 키
  title text not null, -- 화면에 보여 준 제목
  base_title text not null, -- 겹침·선택 집계에 쓰는 원래 주제명
  subject text not null default '',
  track text not null default '',
  sat smallint check (sat in (0, 1, 2)),
  reason text not null default '',
  question text not null default '',
  issue text,
  unit text,
  fresh boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, topic_key)
);
create index ai_recs_user_idx on public.ai_recs (user_id, created_at desc);

alter table public.ai_recs enable row level security;
create policy "본인 추천 읽기" on public.ai_recs for select using (auth.uid() = user_id);
