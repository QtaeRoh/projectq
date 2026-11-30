-- 운영자(관리자) 계정 표시
-- subscriptions 테이블은 회원에게 읽기 정책만 있어, 회원이 스스로 값을 바꿀 수 없습니다.
-- (profiles에는 본인 수정 정책이 있으므로 관리자 표시를 두지 않습니다.)
alter table public.subscriptions
  add column is_admin boolean not null default false;

comment on column public.subscriptions.is_admin is
  '운영자 계정. 서버(service role) 또는 SQL로만 지정합니다.';
