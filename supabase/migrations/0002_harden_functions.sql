-- 함수 권한 정리 (Supabase 보안 점검 결과 반영)
-- Postgres는 새 함수의 실행 권한을 기본으로 모든 역할(PUBLIC)에 줍니다.
-- 로그인하지 않은 방문자가 RPC로 호출하지 못하게 막습니다.

-- 가입 트리거 전용 함수: API로 직접 호출할 일이 없습니다.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 선택 비율 집계: 로그인한 회원만 호출합니다.
revoke execute on function public.topic_pick_rates(text[], text) from public, anon;
grant execute on function public.topic_pick_rates(text[], text) to authenticated;

-- 트리거 함수의 search_path 고정
alter function public.limit_picks() set search_path = public;
revoke execute on function public.limit_picks() from public, anon, authenticated;
