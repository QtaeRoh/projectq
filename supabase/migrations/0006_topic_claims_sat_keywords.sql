-- 추천 이력(전체 회원 통틀어 한 번만 추천)과 흔한 소재 낱말
-- 두 테이블 모두 정책을 두지 않아 서버(service role)와 아래 함수만 접근합니다.

-- 1) 한 번 추천되었거나 누군가 고른 주제. 같은 주제는 다시 추천하지 않습니다.
create table public.topic_claims (
  topic_key text primary key, -- 주제명 해시(lib/types.ts topicKey)
  title text not null,
  subject text not null default '',
  track text not null default '',
  source text not null check (source in ('ai', 'ai_new', 'pick')), -- AI가 고름 · AI가 새로 조합 · 회원이 고름
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.topic_claims enable row level security;

-- 회원이 주제를 고르면 추천 이력에 올립니다.
create function public.claim_on_pick() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.topic_claims (topic_key, title, subject, track, source, user_id)
  values (new.topic_key, new.title, new.subject, new.track, 'pick', new.user_id)
  on conflict do nothing;
  return new;
end $$;
revoke execute on function public.claim_on_pick() from public, anon, authenticated;
create trigger picks_claim after insert on public.picks
  for each row execute function public.claim_on_pick();

insert into public.topic_claims (topic_key, title, subject, track, source, user_id)
select distinct on (topic_key) topic_key, title, subject, track, 'pick', user_id from public.picks order by topic_key, created_at
on conflict do nothing;

-- 넘겨준 주제 키 가운데 다른 회원에게 이미 추천되었거나 다른 회원이 고른 것만 돌려줍니다(누구인지는 내보내지 않습니다).
create function public.claimed_by_others(keys text[]) returns setof text
language sql stable security definer set search_path = public as $$
  select topic_key from topic_claims where topic_key = any (keys) and user_id is distinct from auth.uid();
$$;
revoke execute on function public.claimed_by_others(text[]) from public;
grant execute on function public.claimed_by_others(text[]) to anon, authenticated;

-- 2) 흔한 소재 낱말. 새로 조합한 주제의 겹침 검사에 씁니다. 값은 npm run data 가 만든 SQL로 채웁니다.
create table public.sat_keywords (
  keyword text primary key,
  band smallint not null check (band in (1, 2)) -- 1 보통 · 2 흔함
);
alter table public.sat_keywords enable row level security;
