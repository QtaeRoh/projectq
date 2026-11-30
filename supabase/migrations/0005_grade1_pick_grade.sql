-- 고1 지원과 3개년 탐구 흐름
-- 1) 프로필 학년에 고1을 허용합니다.
alter table public.profiles drop constraint if exists profiles_grade_check;
alter table public.profiles add constraint profiles_grade_check check (grade in (1, 2, 3));

-- 2) 주제를 고른 학년을 남깁니다(3개년 흐름에서 학년별로 배치). 이전 선택은 비어 있습니다.
alter table public.picks add column grade smallint check (grade in (1, 2, 3));

-- 3) 본인 선택의 학년을 바꿀 수 있게 합니다.
create policy "본인 선택 수정" on public.picks for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
