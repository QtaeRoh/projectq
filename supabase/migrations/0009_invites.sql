-- 초대받은 사람만 가입
-- 기존 회원이 가입할 사람의 이메일 주소로 초대 번호를 만들고, 그 주소와 번호가 맞아야 새 계정이 만들어집니다.
-- 검사는 auth.users에 행이 들어가기 직전(트리거)에 하므로 화면을 거치지 않은 가입 요청도 막습니다.
-- 이미 가입한 회원의 로그인에는 영향을 주지 않습니다.

create table public.invites (
  id bigint generated always as identity primary key,
  code text not null unique, -- 영문 대문자·숫자 10자
  email text not null, -- 초대받는 사람의 주소(소문자)
  inviter uuid references auth.users (id) on delete set null, -- 운영자가 SQL로 직접 넣은 초대는 null
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid
);
create index invites_inviter_idx on public.invites (inviter, created_at desc);
create index invites_email_open_idx on public.invites (email) where used_at is null;

alter table public.invites enable row level security;
-- 초대한 본인만 읽고, 아직 쓰이지 않은 초대만 취소합니다. 만들기는 아래 함수로만 합니다.
create policy "본인 초대 읽기" on public.invites for select using (auth.uid() = inviter);
create policy "본인 초대 취소" on public.invites for delete using (auth.uid() = inviter and used_at is null);

-- 초대 번호 만들기(로그인한 회원). 같은 주소로 이미 만든 번호가 남아 있으면 그 번호를 돌려줍니다.
create function public.create_invite(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_code text;
begin
  if v_uid is null then raise exception 'INVITE_LOGIN'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'INVITE_EMAIL';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'INVITE_MEMBER';
  end if;
  select code into v_code from public.invites
    where inviter = v_uid and email = v_email and used_at is null limit 1;
  if v_code is not null then return v_code; end if;
  -- 쓰이지 않은 초대는 한 회원당 20건까지
  if (select count(*) from public.invites where inviter = v_uid and used_at is null) >= 20 then
    raise exception 'INVITE_LIMIT';
  end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.invites (code, email, inviter) values (v_code, v_email, v_uid);
  return v_code;
end $$;
revoke execute on function public.create_invite(text) from public, anon;
grant execute on function public.create_invite(text) to authenticated;

-- 가입 직전 검사: 가입 요청에 실려 온 초대 번호가 이 주소로 만든, 아직 쓰이지 않은 번호여야 합니다.
create function public.require_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'invite_code', ''), '[^A-Za-z0-9]', '', 'g'));
  v_id bigint;
begin
  if new.email is not null and v_code <> '' then
    update public.invites set used_at = now(), used_by = new.id
      where id = (
        select id from public.invites
        where used_at is null and email = lower(new.email) and code = v_code
        order by id limit 1 for update
      )
      returning id into v_id;
  end if;
  if v_id is null then
    raise exception 'INVITE_REQUIRED';
  end if;
  -- 번호는 회원 정보에 남기지 않습니다.
  new.raw_user_meta_data := new.raw_user_meta_data - 'invite_code';
  return new;
end $$;
revoke execute on function public.require_invite() from public, anon, authenticated;

create trigger require_invite_before_signup
  before insert on auth.users
  for each row execute function public.require_invite();
