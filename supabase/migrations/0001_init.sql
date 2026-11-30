-- 선택과목 진로 탐색기 — 초기 스키마
-- 원칙: 회원 개인 정보는 본인만 읽고, 선택 비율은 집계 함수로만 공개합니다.

-- 1) 회원 프로필 ---------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  grade smallint not null default 2 check (grade in (2, 3)),
  track text not null default '',
  dept text not null default '',
  keywords text not null default '',
  subjects text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
create policy "본인 프로필 읽기" on public.profiles for select using (auth.uid() = id);
create policy "본인 프로필 수정" on public.profiles for update using (auth.uid() = id);
create policy "본인 프로필 생성" on public.profiles for insert with check (auth.uid() = id);

-- 가입 시 프로필 자동 생성
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- 2) 구독 ------------------------------------------------------------------
-- 결제(토스페이먼츠 빌링) 처리는 서버(service role)만 씁니다.
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'basic', 'premium')),
  price_tier text not null default 'list' check (price_tier in ('list', 'coupon')),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  coupon_code text,
  coupon_until date, -- 쿠폰가 적용 종료일(이후 정가로 전환)
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
create policy "본인 구독 읽기" on public.subscriptions for select using (auth.uid() = user_id);

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3) 쿠폰 ------------------------------------------------------------------
create table public.coupons (
  code text primary key,
  plan text not null check (plan in ('basic', 'premium', 'any')),
  duration_months smallint not null default 3, -- 쿠폰가 유지 기간
  valid_until date,
  max_uses integer,
  used_count integer not null default 0,
  memo text,
  created_at timestamptz not null default now()
);
alter table public.coupons enable row level security; -- 정책 없음: 서버만 접근

-- 4) 주제 선택 ------------------------------------------------------------
create table public.picks (
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_key text not null, -- 주제명 해시(lib/types.ts topicKey)
  title text not null,
  subject text not null,
  track text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_key)
);
create index picks_topic_key_idx on public.picks (topic_key);

alter table public.picks enable row level security;
create policy "본인 선택 읽기" on public.picks for select using (auth.uid() = user_id);
create policy "본인 선택 추가" on public.picks for insert with check (auth.uid() = user_id);
create policy "본인 선택 삭제" on public.picks for delete using (auth.uid() = user_id);

-- 한 사람당 10개 제한
create function public.limit_picks() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.picks where user_id = new.user_id) >= 10 then
    raise exception '주제는 10개까지 고를 수 있습니다.';
  end if;
  return new;
end $$;
create trigger picks_limit before insert on public.picks
  for each row execute function public.limit_picks();

-- 선택 비율 집계: 누가 골랐는지는 내보내지 않고 숫자만 돌려줍니다.
create function public.topic_pick_rates(keys text[], my_track text default '')
returns table (topic_key text, picked bigint, members bigint, same_track_picked bigint, same_track_members bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select count(*) as members,
           count(*) filter (where track = my_track and my_track <> '') as same_members
    from profiles
  )
  select k as topic_key,
         (select count(*) from picks p where p.topic_key = k) as picked,
         m.members,
         (select count(*) from picks p join profiles pr on pr.id = p.user_id
           where p.topic_key = k and pr.track = my_track and my_track <> '') as same_track_picked,
         m.same_members as same_track_members
  from unnest(keys) as k, m;
$$;
grant execute on function public.topic_pick_rates(text[], text) to authenticated;

-- 5) AI 사용량 ------------------------------------------------------------
-- 월 한도 확인과 원가 추적용. 기록은 서버(service role)만 합니다.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  feature text not null check (feature in ('recommend', 'feedback', 'report')),
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index ai_usage_user_month_idx on public.ai_usage (user_id, feature, created_at);

alter table public.ai_usage enable row level security;
create policy "본인 사용량 읽기" on public.ai_usage for select using (auth.uid() = user_id);
