-- AI 사용량: 월 한도에 넣을지 여부
-- 응답이 잘리거나 거절되어 결과를 주지 못한 호출도 원가 추적을 위해 기록하되,
-- 회원의 월 한도에서는 빼지 않습니다(counted = false).
alter table public.ai_usage
  add column counted boolean not null default true;

comment on column public.ai_usage.counted is
  '월 한도 계산에 포함할지 여부. 결과를 주지 못한 호출은 false로 기록합니다.';
